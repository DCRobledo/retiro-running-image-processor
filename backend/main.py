from __future__ import annotations

import base64
import io
from dataclasses import dataclass
from typing import List, Sequence

import cv2
import numpy as np
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageEnhance
from pydantic import BaseModel
from ultralytics import YOLO

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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


class AutoEditor:
    _instance = None
    
    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._initialized = False
        return cls._instance
    
    def __init__(
        self,
        yolo_model: str = "yolov8n.pt",
        person_conf: float = 0.25,
    ) -> None:
        if self._initialized:
            return
            
        self.person_detector = YOLO(yolo_model)
        self.person_conf = person_conf

        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        self.face_detector = cv2.CascadeClassifier(cascade_path)
        if self.face_detector.empty():
            raise RuntimeError(f"Could not load OpenCV face cascade: {cascade_path}")
        
        self._initialized = True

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
                continue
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

            if is_tiny and (near_top_edge or near_side_edge):
                continue

            unsupported_faces.append(face)

        if supported_faces:
            return supported_faces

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

    def process_image(self, bgr: np.ndarray, create_debug: bool = True) -> tuple[np.ndarray, np.ndarray | None]:
        h, w = bgr.shape[:2]

        people = self.detect_people(bgr)
        faces = self.detect_faces(bgr, people)
        crop = self.compute_square_crop(w, h, people, faces)

        cropped = self.crop_image(bgr, crop)
        edited = self.apply_realistic_preset(cropped)

        debug = None
        if create_debug:
            debug = self.draw_debug(bgr, people, faces, crop)

        return edited, debug


# Global editor instance (singleton)
editor: AutoEditor | None = None


def get_editor() -> AutoEditor:
    global editor
    if editor is None:
        editor = AutoEditor()
    return editor


class ImageRequest(BaseModel):
    filename: str
    image_base64: str
    create_debug: bool = True


class ImageResponse(BaseModel):
    filename: str
    edited_base64: str
    debug_base64: str | None = None
    success: bool = True
    error: str | None = None


class EditRequest(BaseModel):
    images: List[ImageRequest]


class EditResponse(BaseModel):
    results: List[ImageResponse]
    success: bool = True
    error: str | None = None


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/edit", response_model=EditResponse)
def edit_images(request: EditRequest):
    try:
        ed = get_editor()
        results: List[ImageResponse] = []

        for img_req in request.images:
            try:
                # Decode base64 image
                image_bytes = base64.b64decode(img_req.image_base64)
                nparr = np.frombuffer(image_bytes, np.uint8)
                bgr = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

                if bgr is None:
                    results.append(ImageResponse(
                        filename=img_req.filename,
                        edited_base64="",
                        success=False,
                        error="Failed to decode image"
                    ))
                    continue

                # Process the image
                edited, debug = ed.process_image(bgr, img_req.create_debug)

                # Encode edited image to base64
                _, edited_buffer = cv2.imencode('.jpg', edited, [cv2.IMWRITE_JPEG_QUALITY, 95])
                edited_base64 = base64.b64encode(edited_buffer).decode('utf-8')

                # Encode debug image if present
                debug_base64 = None
                if debug is not None:
                    _, debug_buffer = cv2.imencode('.jpg', debug, [cv2.IMWRITE_JPEG_QUALITY, 92])
                    debug_base64 = base64.b64encode(debug_buffer).decode('utf-8')

                results.append(ImageResponse(
                    filename=img_req.filename,
                    edited_base64=edited_base64,
                    debug_base64=debug_base64,
                    success=True
                ))

            except Exception as e:
                results.append(ImageResponse(
                    filename=img_req.filename,
                    edited_base64="",
                    success=False,
                    error=str(e)
                ))

        return EditResponse(results=results, success=True)

    except Exception as e:
        return EditResponse(results=[], success=False, error=str(e))
