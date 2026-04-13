#!/usr/bin/env python3
from __future__ import annotations

import argparse
import base64
import csv
import json
import mimetypes
import os
import shutil
import sys
import time
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DEFAULT_MODEL = "gpt-5.4-mini"
DEFAULT_PROMPT_PATH = Path("prompts") / "photo_filter.md"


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


class PromptError(RuntimeError):
    pass


class ModelOutputError(RuntimeError):
    pass


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Score a folder of running club photos and copy promising ones to a target folder."
    )
    parser.add_argument("--source", default="images/all", help="Folder containing all candidate photos.")
    parser.add_argument("--target", default="images/raw", help="Folder that will receive selected photos.")
    parser.add_argument(
        "--report",
        default="reports/photo_selection_report.csv",
        help="CSV file where selection results will be saved.",
    )
    parser.add_argument(
        "--prompt-file",
        default=str(DEFAULT_PROMPT_PATH),
        help="Markdown prompt file under the prompts folder.",
    )
    parser.add_argument("--model", default=DEFAULT_MODEL, help="OpenAI model to use.")
    parser.add_argument(
        "--min-score",
        type=int,
        default=70,
        help="Minimum promising score required to copy the image when keep=true is not enough for your workflow.",
    )
    parser.add_argument(
        "--copy-mode",
        choices=["copy", "move"],
        default="copy",
        help="Whether to copy or move selected images to the target folder.",
    )
    parser.add_argument(
        "--max-images",
        type=int,
        default=0,
        help="Optional cap for testing. 0 means process all images.",
    )
    parser.add_argument(
        "--sleep-seconds",
        type=float,
        default=0.0,
        help="Optional delay between API calls.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Analyze photos and write the report without copying or moving files.",
    )
    return parser.parse_args()


def validate_environment() -> None:
    load_dotenv()
    if not os.getenv("OPENAI_API_KEY"):
        raise EnvironmentError("Missing OPENAI_API_KEY. Put it in your environment or .env file.")



def read_prompt(prompt_path: Path) -> str:
    if not prompt_path.exists():
        raise PromptError(f"Prompt file not found: {prompt_path}")
    content = prompt_path.read_text(encoding="utf-8").strip()
    if not content:
        raise PromptError(f"Prompt file is empty: {prompt_path}")
    return content



def ensure_parent_dir(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)



def list_images(source_dir: Path, max_images: int) -> list[Path]:
    if not source_dir.exists():
        raise FileNotFoundError(f"Source folder not found: {source_dir}")
    if not source_dir.is_dir():
        raise NotADirectoryError(f"Source path is not a folder: {source_dir}")

    images = [
        path for path in sorted(source_dir.iterdir()) if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS
    ]
    if max_images > 0:
        images = images[:max_images]
    return images



def image_to_data_url(image_path: Path) -> str:
    mime_type, _ = mimetypes.guess_type(str(image_path))
    if not mime_type:
        mime_type = "image/jpeg"
    encoded = base64.b64encode(image_path.read_bytes()).decode("utf-8")
    return f"data:{mime_type};base64,{encoded}"



def extract_text_output(response: Any) -> str:
    if hasattr(response, "output_text") and response.output_text:
        return response.output_text.strip()

    output = getattr(response, "output", None)
    if not output:
        raise ModelOutputError("The model response did not include text output.")

    chunks: list[str] = []
    for item in output:
        content = getattr(item, "content", None) or []
        for part in content:
            text = getattr(part, "text", None)
            if text:
                chunks.append(text)
    text = "\n".join(chunks).strip()
    if not text:
        raise ModelOutputError("The model response text was empty.")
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
        "keep",
        "promising_score",
        "has_faces",
        "has_cropped_people",
        "eyes_open",
        "composition_quality",
        "instagram_potential",
        "confidence",
        "primary_reason",
        "secondary_notes",
    ]
    missing = [field for field in required_fields if field not in payload]
    if missing:
        raise ModelOutputError(f"Missing required JSON fields: {', '.join(missing)}")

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



def analyze_image(client: OpenAI, image_path: Path, prompt_text: str, model: str, min_score: int) -> PhotoDecision:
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
            "keep",
            "promising_score",
            "has_faces",
            "has_cropped_people",
            "eyes_open",
            "composition_quality",
            "instagram_potential",
            "confidence",
            "primary_reason",
            "secondary_notes",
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
                    {"type": "input_text", "text": f"Analyze this image file: {image_path.name}"},
                    {"type": "input_image", "image_url": image_to_data_url(image_path)},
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
        raise ModelOutputError(f"Failed to parse model JSON output: {exc}\nRaw output: {raw_text}") from exc

    return normalize_decision(image_path.name, payload, raw_text, min_score)



def apply_file_action(image_path: Path, target_dir: Path, copy_mode: str) -> Path:
    target_dir.mkdir(parents=True, exist_ok=True)
    destination = target_dir / image_path.name
    if copy_mode == "copy":
        shutil.copy2(image_path, destination)
    else:
        shutil.move(str(image_path), str(destination))
    return destination



def write_report(report_path: Path, results: list[PhotoDecision]) -> None:
    ensure_parent_dir(report_path)
    fieldnames = list(asdict(results[0]).keys()) if results else list(PhotoDecision.__dataclass_fields__.keys())
    with report_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for result in results:
            writer.writerow(asdict(result))



def print_summary(results: list[PhotoDecision], target_dir: Path, dry_run: bool) -> None:
    kept = sum(1 for r in results if r.keep and not r.error)
    rejected = sum(1 for r in results if not r.keep and not r.error)
    errored = sum(1 for r in results if r.error)

    print("\nSummary")
    print("-------")
    print(f"Selected: {kept}")
    print(f"Rejected: {rejected}")
    print(f"Errored:  {errored}")
    if dry_run:
        print("Dry run enabled: no files were copied or moved.")
    else:
        print(f"Selected files written to: {target_dir}")



def main() -> int:
    args = parse_args()
    source_dir = Path(args.source)
    target_dir = Path(args.target)
    report_path = Path(args.report)
    prompt_path = Path(args.prompt_file)

    try:
        validate_environment()
        prompt_text = read_prompt(prompt_path)
        image_paths = list_images(source_dir, args.max_images)
        client = OpenAI()
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1

    if not image_paths:
        print(f"No supported images found in {source_dir}")
        return 0

    results: list[PhotoDecision] = []

    for index, image_path in enumerate(image_paths, start=1):
        print(f"[{index}/{len(image_paths)}] Analyzing {image_path.name} ...")
        try:
            decision = analyze_image(
                client=client,
                image_path=image_path,
                prompt_text=prompt_text,
                model=args.model,
                min_score=args.min_score,
            )

            if decision.keep and not args.dry_run:
                apply_file_action(image_path, target_dir, args.copy_mode)

            print(
                f"    keep={decision.keep} score={decision.promising_score} "
                f"reason={decision.primary_reason}"
            )
        except Exception as exc:
            decision = PhotoDecision(
                filename=image_path.name,
                keep=False,
                promising_score=0,
                has_faces=False,
                has_cropped_people=False,
                eyes_open=False,
                composition_quality=0,
                instagram_potential=0,
                confidence=0,
                primary_reason="Processing error",
                secondary_notes="",
                raw_response="",
                error=str(exc),
            )
            print(f"    [ERROR] {exc}")

        results.append(decision)

        if args.sleep_seconds > 0 and index < len(image_paths):
            time.sleep(args.sleep_seconds)

    try:
        write_report(report_path, results)
    except Exception as exc:
        print(f"[ERROR] Failed to write report: {exc}", file=sys.stderr)
        return 1

    print_summary(results, target_dir, args.dry_run)
    print(f"Report saved to: {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
