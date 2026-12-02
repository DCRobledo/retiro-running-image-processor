# Retiro Running Photo Pipeline

An AI pipeline that turns the raw photos from each running-club meetup into a deduplicated, curated set of Instagram-ready edits, in about 5 minutes instead of days.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-gpt--4o--mini-412991?logo=openai&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

## The problem

Retiro Running holds group runs several times a week, and each meetup produces around 50 photos. The club organizer had to go through them one by one: drop the burst duplicates, pick the shots worth posting, then crop and color-grade each one for Instagram. That took **several days per meetup**.

## What it does

- **Removes burst duplicates:** a vision model groups near-identical frames and keeps the best one.
- **Picks the keepers:** each photo is scored against an editable curation prompt (faces visible, eyes open, sharp, not awkwardly cropped, works as a 1:1 crop).
- **Edits automatically:** detects people and faces, crops to a 1080×1080 square around the group, and applies a consistent warm color grade with a vignette.
- **Leaves the final call to a person:** any photo can be pinned to skip the AI filter, the prompt can be edited in the UI, and a debug view shows what the detectors saw.
- **Delivers ready to post:** one ZIP, sorted into a folder per meetup from the photo's EXIF date (e.g. `10k_Tuesday_14-04-2026`).
- **Handles phone photos:** iPhone HEIC files are converted on upload.

## How it works

```mermaid
flowchart LR
    A[Upload photos<br/>JPG / PNG / HEIC] --> B[Read EXIF date<br/>convert HEIC]
    B --> C{Pinned by user?}
    C -- yes --> F
    C -- no --> D[AI dedup<br/>gpt-4o-mini, batches of 25]
    D --> E[AI filter<br/>gpt-4o-mini + curation prompt<br/>keep = true AND score ≥ 70]
    E --> F[Auto-edit<br/>COCO-SSD people + BlazeFace faces<br/>smart 1:1 crop + color grade]
    F --> G[ZIP download<br/>one folder per meetup]
```

Everything runs locally in a Next.js app. The OpenAI API is the only external service, and photos are stored on disk under `.data/` (git-ignored).

**Key decisions**

- **AI only where judgement is needed.** Spotting duplicates and judging a photo are fuzzy calls, so they go to a vision LLM. Cropping and color grading are deterministic (local detectors plus a fixed preset). That keeps the look consistent from week to week, costs nothing per photo, and makes results reproducible.
- **Dedup before filter.** Deduplication sends up to 25 photos in a single call, while filtering costs one call per photo. Removing bursts first means fewer filter calls. A ~50-photo meetup takes about 2 dedup calls plus at most one filter call per remaining photo, all on `gpt-4o-mini`. <!-- TODO: real OpenAI cost per meetup, if you have it -->
- **The criteria live in a prompt, not in code.** [`prompts/photo_filter.md`](prompts/photo_filter.md) tells the model to prefer authentic, social moments over technically perfect ones. The club organizer tuned it directly, and the model must return a strict JSON schema with a score, flags and a one-line reason, so every decision can be audited.
- **A person can always override.** Pinning sends a photo past the filter, and the debug tab draws the person, face and crop boxes, so a bad result is easy to understand rather than a black box.

## Built in a week

- **MVP (days 1–2):** started as a Python CLI prototype (OpenAI Responses API for filtering, YOLOv8 + OpenCV for editing; still in [`scripts/`](scripts/)). It was then ported to a TypeScript/Next.js app so a non-technical user could run it. The UI was scaffolded with [v0](https://v0.app), and the pipeline logic was written and tuned by hand.
- **In use within a week:** double-click launchers (`start-app.bat` / `start-app.command`) install dependencies, ask for the API key, and open the browser. No terminal needed.
- **Iterated from real use over the next weeks:** HEIC support (photos taken on iPhones), automatic per-meetup folders, and AI deduplication (which replaced an earlier perceptual-hash approach).
- **Left out on purpose:**
  - **Cloud hosting and accounts:** one person runs it on one laptop, so local storage is simpler and the photos stay on that machine.
  - **Auto-posting to Instagram:** a person still picks the final set and writes the caption.
  - **Per-photo manual editing tools:** the goal was a consistent look, not a Lightroom replacement.

## Results

| | Before | After |
|---|---|---|
| Time per meetup (~50 photos) | Several days | ~5 minutes |
| Meetups processed | | ~50, and still in use today |

## Getting started

**Requirements:** Node.js 20.9+ and an [OpenAI API key](https://platform.openai.com/api-keys).

**Non-technical users:** download the repo and double-click `start-app.bat` (Windows) or `start-app.command` (macOS). The launcher installs everything, creates `.env.local` and opens it so you can paste your key.

**Developers:**

```bash
git clone https://github.com/DCRobledo/retiro-running-image-processor.git
cd retiro-running-image-processor
npm install
cp .env.example .env.local   # then set OPENAI_API_KEY
npm run dev                  # http://localhost:3000
```

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | Yes | Used for deduplication and filtering |
| `STORAGE_DIR` | No | Where photos are stored (default `./.data`) |

To change the selection criteria, edit [`prompts/photo_filter.md`](prompts/photo_filter.md) or the prompt in the app's sidebar.

## What's next

- Show the model's reason for each rejected photo in the UI, so the organizer can rescue false negatives faster.
- Run the filter calls in parallel to cut processing time on large meetups.
- Let the user pick between several color presets instead of one.
- Remove the legacy Python prototype and its AGPL-licensed YOLO weights from the repo.

## Credits & license

Designed and built by [Daniel Cano Robledo](https://github.com/DCRobledo) for Retiro Running. The curation prompt was refined with feedback from the club organizer.

MIT. Copyright 2026 Daniel Cano Robledo / Retiro Running. See [LICENSE](LICENSE).
