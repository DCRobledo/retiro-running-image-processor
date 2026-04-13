#!/usr/bin/env python3

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path
from typing import List, Sequence

import cv2
import numpy as np
from PIL import Image, ImageEnhance
from ultralytics import YOLO


SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
OUTPUT_SIZE = 1080


@dataclass
class Box:
    x1: float
    y1: float
    x2: float
    y2: float

    @property
    def w(self) -> float:
        return max(0.0, self.x2 - self.x1)

    @property
    def h(self) -> float:
        return max(0.0, self.y2 - self.y1)

    @property
    def cx(self) -> float:
        return (self.x1 + self.x2) / 2.0

    @property
    def cy(self) -> float:
        return (self.y1 + self.y2) / 2.0

    def clip(self, width: int, height: int) -> "Box":
        return Box(
            x1=max(0.0, min(self.x1, width)),
            y1=max(0.0, min(self.y1, height)),
            x2=max(0.0, min(self.x2, width)),
            y2=max(0.0, min(self.y2, height)),
        )


def union_boxes(boxes: Sequence[Box]) -> Box:
    return Box(
        x1=min(b.x1 for b in boxes),
        y1=min(b.y1 for b in boxes),
        x2=max(b.x2 for b in boxes),
        y2=max(b.y2 for b in boxes),
    )


def list_images(folder: Path) -> List[Path]:
    return sorted([p for p in folder.iterdir() if p.suffix.lower() in SUPPORTED_EXTENSIONS])


class AutoEditor:
    def __init__(
        self,
        yolo_model: str = "yolov8n.pt",
        person_conf: float = 0.25,
    ) -> None:
        self.person_detector = YOLO(yolo_model)
        self.person_conf = person_conf

        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        self.face_detector = cv2.CascadeClassifier(cascade_path)
        if self.face_detector.empty():
            raise RuntimeError(f"Could not load OpenCV face cascade: {cascade_path}")

    def filter_main_group_people(self, people: List[Box], width: int, height: int) -> List[Box]:
        if not people:
            return people

        areas = np.array([p.w * p.h for p in people], dtype=np.float32)
        centers = np.array([[p.cx, p.cy] for p in people], dtype=np.float32)

        median_area = float(np.median(areas))
        median_center = np.median(centers, axis=0)

        filtered: List[Box] = []
        max_center_dist = width * 0.28

        for person, area in zip(people, areas):
            dist = float(np.linalg.norm(np.array([person.cx, person.cy]) - median_center))

            touches_left = person.x1 < width * 0.03
            touches_right = person.x2 > width * 0.97
            is_edge_box = touches_left or touches_right

            too_small = area < median_area * 0.45
            too_far = dist > max_center_dist

            too_far_left_or_right = person.cx < width * 0.12 or person.cx > width * 0.88
            if too_far_left_or_right and area < median_area * 0.70:
                continue

            if is_edge_box and too_small:
                continue

            if too_small and too_far:
                continue

            filtered.append(person)

        if len(filtered) >= max(3, len(people) // 2):
            return filtered

        return people

    def detect_people(self, bgr: np.ndarray) -> List[Box]:
        results = self.person_detector.predict(
            source=bgr,
            conf=self.person_conf,
            verbose=False,
        )
        persons: List[Box] = []

        if not results:
            return persons

        result = results[0]
        if result.boxes is None:
            return persons

        h, w = bgr.shape[:2]

        for box, cls_id in zip(result.boxes.xyxy.cpu().numpy(), result.boxes.cls.cpu().numpy()):
            if int(cls_id) != 0:
                continue  # COCO class 0 = person
            x1, y1, x2, y2 = box.tolist()
            persons.append(Box(x1, y1, x2, y2))

        return self.filter_main_group_people(persons, w, h)

    def raw_detect_faces(self, bgr: np.ndarray) -> List[Box]:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        detections = self.face_detector.detectMultiScale(
            gray,
            scaleFactor=1.08,
            minNeighbors=5,
            minSize=(30, 30),
        )

        faces: List[Box] = []
        h, w = bgr.shape[:2]

        for (x, y, fw, fh) in detections:
            faces.append(Box(float(x), float(y), float(x + fw), float(y + fh)).clip(w, h))

        return faces

    def face_supported_by_person(self, face: Box, people: Sequence[Box]) -> bool:
        if not people:
            return False

        for p in people:
            expanded_x1 = p.x1 - p.w * 0.08
            expanded_x2 = p.x2 + p.w * 0.08
            expanded_y1 = p.y1 - p.h * 0.05
            expanded_y2 = p.y1 + p.h * 0.45

            inside_horizontal = expanded_x1 <= face.cx <= expanded_x2
            inside_vertical = expanded_y1 <= face.cy <= expanded_y2

            if inside_horizontal and inside_vertical:
                return True

        return False

    def filter_faces(self, faces: List[Box], people: Sequence[Box], width: int, height: int) -> List[Box]:
        if not faces:
            return faces

        face_areas = np.array([f.w * f.h for f in faces], dtype=np.float32)
        median_face_area = float(np.median(face_areas))

        supported_faces: List[Box] = []
        unsupported_faces: List[Box] = []

        for face, area in zip(faces, face_areas):
            is_tiny = area < median_face_area * 0.45 if median_face_area > 0 else False
            near_top_edge = face.y1 < height * 0.15
            near_side_edge = face.x1 < width * 0.05 or face.x2 > width * 0.95

            if self.face_supported_by_person(face, people):
                supported_faces.append(face)
                continue

            # Reject obvious false positives:
            # tiny face near top/edge with no person support
            if is_tiny and (near_top_edge or near_side_edge):
                continue

            unsupported_faces.append(face)

        if supported_faces:
            return supported_faces

        # Fallback if face detector did not align with person boxes:
        # keep only clustered, non-edge, reasonable-size faces
        centers = np.array([[f.cx, f.cy] for f in faces], dtype=np.float32)
        median_center = np.median(centers, axis=0)

        filtered: List[Box] = []
        max_center_dist = width * 0.22

        for face, area in zip(faces, face_areas):
            dist = float(np.linalg.norm(np.array([face.cx, face.cy]) - median_center))
            near_top_edge = face.y1 < height * 0.15
            near_side_edge = face.x1 < width * 0.05 or face.x2 > width * 0.95
            too_small = area < median_face_area * 0.50 if median_face_area > 0 else False
            too_far = dist > max_center_dist

            if near_top_edge and too_small:
                continue
            if near_side_edge and too_small:
                continue
            if too_small and too_far:
                continue

            filtered.append(face)

        if filtered:
            return filtered

        return unsupported_faces if unsupported_faces else faces

    def detect_faces(self, bgr: np.ndarray, people: Sequence[Box]) -> List[Box]:
        raw_faces = self.raw_detect_faces(bgr)
        h, w = bgr.shape[:2]
        return self.filter_faces(raw_faces, people, w, h)

    def compute_square_crop(
        self,
        width: int,
        height: int,
        people: Sequence[Box],
        faces: Sequence[Box],
    ) -> Box:
        if not people and not faces:
            side = min(width, height)
            x1 = (width - side) / 2
            y1 = (height - side) / 2
            return Box(x1, y1, x1 + side, y1 + side)

        if faces:
            face_union = union_boxes(faces)

            related_people: List[Box] = []
            for p in people:
                overlaps_group_horizontally = not (
                    p.x2 < face_union.x1 - width * 0.08 or
                    p.x1 > face_union.x2 + width * 0.08
                )
                overlaps_group_vertically = not (
                    p.y2 < face_union.y1 - height * 0.10 or
                    p.y1 > face_union.y2 + height * 0.35
                )
                if overlaps_group_horizontally and overlaps_group_vertically:
                    related_people.append(p)

            base_boxes: List[Box] = list(faces) + related_people
        else:
            base_boxes = list(people)

        group_box = union_boxes(base_boxes)

        if faces:
            face_union = union_boxes(faces)
            top_margin = max(20.0, face_union.h * 0.30)
            side_margin = max(20.0, face_union.w * 0.10)
        else:
            top_margin = max(20.0, group_box.h * 0.08)
            side_margin = max(20.0, group_box.w * 0.08)

        if people:
            person_union = union_boxes(people)
            bottom_margin = max(30.0, person_union.h * 0.06)
        else:
            bottom_margin = max(30.0, group_box.h * 0.10)

        padded = Box(
            x1=group_box.x1 - side_margin,
            y1=group_box.y1 - top_margin,
            x2=group_box.x2 + side_margin,
            y2=group_box.y2 + bottom_margin,
        ).clip(width, height)

        square_side = max(padded.w, padded.h)

        center_x = padded.cx
        center_y = padded.cy

        if people:
            person_union = union_boxes(people)
            desired_top = max(0.0, person_union.y1 - top_margin)
            desired_bottom = min(height, person_union.y2 + bottom_margin)
            center_y = ((desired_top + desired_bottom) / 2.0) - square_side * 0.04

        x1 = center_x - square_side / 2.0
        y1 = center_y - square_side / 2.0
        x2 = x1 + square_side
        y2 = y1 + square_side

        if x1 < 0:
            x2 -= x1
            x1 = 0
        if y1 < 0:
            y2 -= y1
            y1 = 0
        if x2 > width:
            shift = x2 - width
            x1 -= shift
            x2 = width
        if y2 > height:
            shift = y2 - height
            y1 -= shift
            y2 = height

        crop = Box(x1, y1, x2, y2).clip(width, height)

        final_side = min(crop.w, crop.h)
        crop = Box(crop.x1, crop.y1, crop.x1 + final_side, crop.y1 + final_side).clip(width, height)

        return crop

    @staticmethod
    def crop_image(bgr: np.ndarray, crop: Box) -> np.ndarray:
        x1 = int(round(crop.x1))
        y1 = int(round(crop.y1))
        x2 = int(round(crop.x2))
        y2 = int(round(crop.y2))
        return bgr[y1:y2, x1:x2].copy()

    @staticmethod
    def apply_realistic_preset(bgr: np.ndarray) -> np.ndarray:
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        img = Image.fromarray(rgb)

        img = ImageEnhance.Brightness(img).enhance(1.07)
        img = ImageEnhance.Contrast(img).enhance(1.08)
        img = ImageEnhance.Color(img).enhance(1.06)

        arr = np.array(img).astype(np.float32)

        arr[..., 0] *= 1.03  # red
        arr[..., 2] *= 0.99  # blue
        arr = np.clip(arr, 0, 255).astype(np.uint8)

        h, w = arr.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w]
        cx, cy = w / 2.0, h / 2.0
        dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        max_dist = np.sqrt(cx ** 2 + cy ** 2)

        vignette = 1.0 - 0.10 * (dist / max_dist) ** 1.8
        vignette = np.clip(vignette, 0.90, 1.0)
        arr = (arr.astype(np.float32) * vignette[..., None]).clip(0, 255).astype(np.uint8)

        pil_out = Image.fromarray(arr).resize((OUTPUT_SIZE, OUTPUT_SIZE), Image.Resampling.LANCZOS)
        out_rgb = np.array(pil_out)
        return cv2.cvtColor(out_rgb, cv2.COLOR_RGB2BGR)

    @staticmethod
    def draw_debug(
        bgr: np.ndarray,
        people: Sequence[Box],
        faces: Sequence[Box],
        crop: Box,
    ) -> np.ndarray:
        debug = bgr.copy()

        for box in people:
            cv2.rectangle(
                debug,
                (int(box.x1), int(box.y1)),
                (int(box.x2), int(box.y2)),
                (0, 255, 0),
                2,
            )

        for box in faces:
            cv2.rectangle(
                debug,
                (int(box.x1), int(box.y1)),
                (int(box.x2), int(box.y2)),
                (255, 0, 0),
                2,
            )

        cv2.rectangle(
            debug,
            (int(crop.x1), int(crop.y1)),
            (int(crop.x2), int(crop.y2)),
            (0, 0, 255),
            3,
        )

        return debug

    def process_image(self, image_path: Path, out_dir: Path, debug_dir: Path | None = None) -> None:
        bgr = cv2.imread(str(image_path))
        if bgr is None:
            raise ValueError(f"Could not read image: {image_path}")

        h, w = bgr.shape[:2]

        people = self.detect_people(bgr)
        faces = self.detect_faces(bgr, people)
        crop = self.compute_square_crop(w, h, people, faces)

        cropped = self.crop_image(bgr, crop)
        edited = self.apply_realistic_preset(cropped)

        out_path = out_dir / f"{image_path.stem}_edited.jpg"
        cv2.imwrite(str(out_path), edited, [cv2.IMWRITE_JPEG_QUALITY, 95])

        if debug_dir is not None:
            debug = self.draw_debug(bgr, people, faces, crop)
            debug_path = debug_dir / f"{image_path.stem}_debug.jpg"
            cv2.imwrite(str(debug_path), debug, [cv2.IMWRITE_JPEG_QUALITY, 92])


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Deterministic Instagram auto-editor for running club photos.")
    parser.add_argument("--input", required=True, help="Input folder with raw images")
    parser.add_argument("--output", required=True, help="Output folder for edited images")
    parser.add_argument("--debug-output", help="Optional folder for debug previews")
    parser.add_argument("--yolo-model", default="yolov8n.pt", help="YOLO model name or path")
    parser.add_argument("--person-conf", type=float, default=0.25, help="Person detection confidence")
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    input_dir = Path(args.input)
    output_dir = Path(args.output)
    debug_dir = Path(args.debug_output) if args.debug_output else None

    if not input_dir.exists() or not input_dir.is_dir():
        raise FileNotFoundError(f"Input folder not found: {input_dir}")

    output_dir.mkdir(parents=True, exist_ok=True)
    if debug_dir:
        debug_dir.mkdir(parents=True, exist_ok=True)

    images = list_images(input_dir)
    if not images:
        print("No supported images found.")
        return

    editor = AutoEditor(
        yolo_model=args.yolo_model,
        person_conf=args.person_conf,
    )

    total = len(images)
    for idx, image_path in enumerate(images, start=1):
        try:
            print(f"[{idx}/{total}] Processing {image_path.name}...")
            editor.process_image(image_path, output_dir, debug_dir)
            print(f"[OK] {image_path.name}")
        except Exception as exc:
            print(f"[ERROR] {image_path.name}: {exc}")

    print("Done.")


if __name__ == "__main__":
    main()