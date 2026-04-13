"""
FastAPI backend for RR Image Processing Tool.
Handles image filtering and editing using Python scripts.
"""
from __future__ import annotations

import base64
import io
import json
import mimetypes
import os
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, List

import cv2
import fastapi
import fastapi.middleware.cors
import numpy as np
from dotenv import load_dotenv
from openai import OpenAI
from PIL import Image, ImageEnhance
from pydantic import BaseModel
from ultralytics import YOLO

load_dotenv()

app = fastapi.FastAPI()

app.add_middleware(
    fastapi.middleware.cors.CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============== Models ==============

class FilterRequest(BaseModel):
    images: List[dict]  # [{url, filename}]
    prompt: str
    min_score: int = 70


class FilterResult(BaseModel):
    filename: str
    keep: bool
    promising_score: int
    has_faces: bool
    has_cropped_people: bool
    eyes_open: bool
    composition_quality: int
    instagram_potential: int
    confidence: int
    primary_reason: str
    secondary_notes: str
    error: str = ""


class FilterResponse(BaseModel):
    decisions: List[FilterResult]
    selected: int
    rejected: int
    errors: int
    logs: List[str]


class EditRequest(BaseModel):
    images: List[dict]  # [{url, filename}]
    create_debug: bool = True


class EditedImage(BaseModel):
    filename: str
    data: str  # base64 encoded


class EditResponse(BaseModel):
    edited: List[EditedImage]
    debug: List[EditedImage]
    errors: int
    logs: List[str]


# ============== Filter Logic (from filter_photos.py) ==============

DEFAULT_MODEL = "gpt-5.4-mini"


@dataclass
class PhotoDecision:
    filename: str
    keep: bool
    promising_score: int
    has_faces: bool
    has_cropped_people: bool
    eyes_open: bool
    composition_quality: int
    instagram_potential: int
    confidence: int
    primary_reason: str
    secondary_notes: str
    raw_response: str
    error: str = ""


def image_bytes_to_data_url(image_bytes: bytes, filename: str) -> str:
    mime_type, _ = mimetypes.guess_type(filename)
    if not mime_type:
        mime_type = "image/jpeg"
    encoded = base64.b64encode(image_bytes).decode("utf-8")
    return f"data:{mime_type};base64,{encoded}"


def extract_text_output(response: Any) -> str:
    if hasattr(response, "output_text") and response.output_text:
        return response.output_text.strip()

    output = getattr(response, "output", None)
    if not output:
        raise RuntimeError("The model response did not include text output.")

    chunks: list[str] = []
    for item in output:
        content = getattr(item, "content", None) or []
        for part in content:
            text = getattr(part, "text", None)
            if text:
                chunks.append(text)
    text = "\n".join(chunks).strip()
    if not text:
        raise RuntimeError("The model response text was empty.")
    return text


def strip_code_fences(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if len(lines) >= 3 and lines[-1].strip() == "```":
            return "\n".join(lines[1:-1]).strip()
    return stripped


def normalize_decision(filename: str, payload: dict[str, Any], raw_response: str, min_score: int) -> PhotoDecision:
    required_fields = [
        "keep", "promising_score", "has_faces", "has_cropped_people",
        "eyes_open", "composition_quality", "instagram_potential",
        "confidence", "primary_reason", "secondary_notes",
    ]
    missing = [field for field in required_fields if field not in payload]
    if missing:
        raise RuntimeError(f"Missing required JSON fields: {', '.join(missing)}")

    keep_value = bool(payload["keep"]) and int(payload["promising_score"]) >= min_score

    return PhotoDecision(
        filename=filename,
        keep=keep_value,
        promising_score=int(payload["promising_score"]),
        has_faces=bool(payload["has_faces"]),
        has_cropped_people=bool(payload["has_cropped_people"]),
        eyes_open=bool(payload["eyes_open"]),
        composition_quality=int(payload["composition_quality"]),
        instagram_potential=int(payload["instagram_potential"]),
        confidence=int(payload["confidence"]),
        primary_reason=str(payload["primary_reason"]).strip(),
        secondary_notes=str(payload["secondary_notes"]).strip(),
        raw_response=raw_response,
    )


def analyze_image(client: OpenAI, image_bytes: bytes, filename: str, prompt_text: str, model: str, min_score: int) -> PhotoDecision:
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "keep": {"type": "boolean"},
            "promising_score": {"type": "integer", "minimum": 0, "maximum": 100},
            "has_faces": {"type": "boolean"},
            "has_cropped_people": {"type": "boolean"},
            "eyes_open": {"type": "boolean"},
            "composition_quality": {"type": "integer", "minimum": 0, "maximum": 100},
            "instagram_potential": {"type": "integer", "minimum": 0, "maximum": 100},
            "confidence": {"type": "integer", "minimum": 0, "maximum": 100},
            "primary_reason": {"type": "string"},
            "secondary_notes": {"type": "string"},
        },
        "required": [
            "keep", "promising_score", "has_faces", "has_cropped_people",
            "eyes_open", "composition_quality", "instagram_potential",
            "confidence", "primary_reason", "secondary_notes",
        ],
    }

    response = client.responses.create(
        model=model,
        temperature=0,
        instructions=prompt_text,
        input=[
            {
                "role": "user",
                "content": [
                    {"type": "input_text", "text": f"Analyze this image file: {filename}"},
                    {"type": "input_image", "image_url": image_bytes_to_data_url(image_bytes, filename)},
                ],
            }
        ],
        text={
            "format": {
                "type": "json_schema",
                "name": "photo_filter_result",
                "schema": schema,
                "strict": True,
            }
        },
        max_output_tokens=500,
    )

    raw_text = strip_code_fences(extract_text_output(response))
    try:
        payload = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Failed to parse model JSON output: {exc}\nRaw output: {raw_text}") from exc

    return normalize_decision(filename, payload, raw_text, min_score)


# ============== Edit Logic (from edit_photos.py) ==============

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


def union_boxes(boxes: list[Box]) -> Box:
    return Box(
        x1=min(b.x1 for b in boxes),
        y1=min(b.y1 for b in boxes),
        x2=max(b.x2 for b in boxes),
        y2=max(b.y2 for b in boxes),
    )


class AutoEditor:
    def __init__(self, yolo_model: str = "yolov8n.pt", person_conf: float = 0.25) -> None:
        # Use the model in the same directory as this file
        model_path = Path(__file__).parent / yolo_model
        if model_path.exists():
            self.person_detector = YOLO(str(model_path))
        else:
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
        results = self.person_detector.predict(source=bgr, conf=self.person_conf, verbose=False)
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
        detections = self.face_detector.detectMultiScale(gray, scaleFactor=1.08, minNeighbors=5, minSize=(30, 30))

        faces: List[Box] = []
        h, w = bgr.shape[:2]

        for (x, y, fw, fh) in detections:
            faces.append(Box(float(x), float(y), float(x + fw), float(y + fh)).clip(w, h))

        return faces

    def face_supported_by_person(self, face: Box, people: list[Box]) -> bool:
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

    def filter_faces(self, faces: List[Box], people: list[Box], width: int, height: int) -> List[Box]:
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

    def detect_faces(self, bgr: np.ndarray, people: list[Box]) -> List[Box]:
        raw_faces = self.raw_detect_faces(bgr)
        h, w = bgr.shape[:2]
        return self.filter_faces(raw_faces, people, w, h)

    def compute_square_crop(self, width: int, height: int, people: list[Box], faces: list[Box]) -> Box:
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

        arr[..., 0] *= 1.03
        arr[..., 2] *= 0.99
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
    def draw_debug(bgr: np.ndarray, people: list[Box], faces: list[Box], crop: Box) -> np.ndarray:
        debug = bgr.copy()

        for box in people:
            cv2.rectangle(debug, (int(box.x1), int(box.y1)), (int(box.x2), int(box.y2)), (0, 255, 0), 2)

        for box in faces:
            cv2.rectangle(debug, (int(box.x1), int(box.y1)), (int(box.x2), int(box.y2)), (255, 0, 0), 2)

        cv2.rectangle(debug, (int(crop.x1), int(crop.y1)), (int(crop.x2), int(crop.y2)), (0, 0, 255), 3)

        return debug

    def process_image_bytes(self, image_bytes: bytes, filename: str, create_debug: bool = True) -> tuple[bytes, bytes | None]:
        nparr = np.frombuffer(image_bytes, np.uint8)
        bgr = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if bgr is None:
            raise ValueError(f"Could not decode image: {filename}")

        h, w = bgr.shape[:2]

        people = self.detect_people(bgr)
        faces = self.detect_faces(bgr, people)
        crop = self.compute_square_crop(w, h, people, faces)

        cropped = self.crop_image(bgr, crop)
        edited = self.apply_realistic_preset(cropped)

        _, edited_bytes = cv2.imencode('.jpg', edited, [cv2.IMWRITE_JPEG_QUALITY, 95])
        
        debug_bytes = None
        if create_debug:
            debug = self.draw_debug(bgr, people, faces, crop)
            _, debug_bytes = cv2.imencode('.jpg', debug, [cv2.IMWRITE_JPEG_QUALITY, 92])

        return edited_bytes.tobytes(), debug_bytes.tobytes() if debug_bytes is not None else None


# ============== API Endpoints ==============

# Lazy-loaded editor to avoid slow startup
_editor: AutoEditor | None = None


def get_editor() -> AutoEditor:
    global _editor
    if _editor is None:
        _editor = AutoEditor()
    return _editor


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/filter", response_model=FilterResponse)
async def filter_images(request: FilterRequest) -> FilterResponse:
    logs: List[str] = []
    decisions: List[FilterResult] = []
    selected = 0
    rejected = 0
    errors = 0

    if not os.getenv("OPENAI_API_KEY"):
        logs.append("[ERROR] Missing OPENAI_API_KEY")
        return FilterResponse(decisions=[], selected=0, rejected=0, errors=1, logs=logs)

    client = OpenAI()
    
    logs.append(f"[INFO] Processing {len(request.images)} images...")
    logs.append(f"[INFO] Prompt: {request.prompt[:100]}...")

    for idx, img_data in enumerate(request.images, start=1):
        filename = img_data.get("filename", f"image_{idx}")
        url = img_data.get("url", "")
        
        logs.append(f"[{idx}/{len(request.images)}] Analyzing {filename}...")
        
        try:
            # Fetch image from URL
            import httpx
            async with httpx.AsyncClient() as http_client:
                response = await http_client.get(url)
                response.raise_for_status()
                image_bytes = response.content
            
            decision = analyze_image(
                client=client,
                image_bytes=image_bytes,
                filename=filename,
                prompt_text=request.prompt,
                model=DEFAULT_MODEL,
                min_score=request.min_score,
            )
            
            decisions.append(FilterResult(
                filename=decision.filename,
                keep=decision.keep,
                promising_score=decision.promising_score,
                has_faces=decision.has_faces,
                has_cropped_people=decision.has_cropped_people,
                eyes_open=decision.eyes_open,
                composition_quality=decision.composition_quality,
                instagram_potential=decision.instagram_potential,
                confidence=decision.confidence,
                primary_reason=decision.primary_reason,
                secondary_notes=decision.secondary_notes,
            ))
            
            if decision.keep:
                selected += 1
                logs.append(f"    [KEEP] score={decision.promising_score} reason={decision.primary_reason}")
            else:
                rejected += 1
                logs.append(f"    [REJECT] score={decision.promising_score} reason={decision.primary_reason}")
                
        except Exception as exc:
            errors += 1
            logs.append(f"    [ERROR] {exc}")
            decisions.append(FilterResult(
                filename=filename,
                keep=False,
                promising_score=0,
                has_faces=False,
                has_cropped_people=False,
                eyes_open=False,
                composition_quality=0,
                instagram_potential=0,
                confidence=0,
                primary_reason="Processing error",
                secondary_notes=str(exc),
                error=str(exc),
            ))

    logs.append(f"[INFO] Filter complete: {selected} selected, {rejected} rejected, {errors} errors")
    
    return FilterResponse(
        decisions=decisions,
        selected=selected,
        rejected=rejected,
        errors=errors,
        logs=logs,
    )


@app.post("/edit", response_model=EditResponse)
async def edit_images(request: EditRequest) -> EditResponse:
    logs: List[str] = []
    edited_images: List[EditedImage] = []
    debug_images: List[EditedImage] = []
    errors = 0

    logs.append(f"[INFO] Processing {len(request.images)} images for editing...")

    editor = get_editor()

    for idx, img_data in enumerate(request.images, start=1):
        filename = img_data.get("filename", f"image_{idx}")
        url = img_data.get("url", "")
        
        logs.append(f"[{idx}/{len(request.images)}] Editing {filename}...")
        
        try:
            # Fetch image from URL
            import httpx
            async with httpx.AsyncClient() as http_client:
                response = await http_client.get(url)
                response.raise_for_status()
                image_bytes = response.content
            
            edited_bytes, debug_bytes = editor.process_image_bytes(
                image_bytes, 
                filename, 
                create_debug=request.create_debug
            )
            
            edited_filename = f"{Path(filename).stem}_edited.jpg"
            edited_images.append(EditedImage(
                filename=edited_filename,
                data=base64.b64encode(edited_bytes).decode('utf-8'),
            ))
            
            if debug_bytes:
                debug_filename = f"{Path(filename).stem}_debug.jpg"
                debug_images.append(EditedImage(
                    filename=debug_filename,
                    data=base64.b64encode(debug_bytes).decode('utf-8'),
                ))
            
            logs.append(f"    [OK] {filename}")
            
        except Exception as exc:
            errors += 1
            logs.append(f"    [ERROR] {filename}: {exc}")

    logs.append(f"[INFO] Edit complete: {len(edited_images)} edited, {len(debug_images)} debug, {errors} errors")
    
    return EditResponse(
        edited=edited_images,
        debug=debug_images,
        errors=errors,
        logs=logs,
    )
