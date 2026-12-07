#!/usr/bin/env python3
"""
Converts existing generated illustrations to crisp 768x768 WebP and generates any remaining
illustrations using Google's Gemini Nano Banana 2.1 (gemini-nano-banana-2.1) with character
and style reference images for 100% storybook consistency.
"""
import base64
import glob
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, "images")
RAW_DIR = os.path.join(ROOT, "tools", "_img_raw")
ARTIFACT_DIR = r"C:\Users\GXY\.gemini\antigravity\brain\4456ea9e-f4d3-495b-ace9-b272324f36a4"
API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
MODEL = "gemini-nano-banana-2.1"

EXISTING_KEYS = [
    "momo_in_box",
    "momo_under_chair",
    "momo_behind_tree",
    "momo_next_ball",
    "momo_on_bed",
    "day_wake_up",
    "day_eat",
    "size_elephant_big",
    "size_mouse_little",
    "size_whale_big",
    "size_ant_little",
    "size_giraffe_tall",
]

MISSING_SPECS = [
    (
        "momo_on_table",
        "momo_in_box",
        "Using the EXACT same orange tabby kitten character (Momo, with the tiny red knitted neckerchief, white paws, striped tail) and the exact same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw Momo sitting proudly ON TOP of a light wooden kitchen table in a cozy sunlit room, with the full table legs clearly visible below so it is unmistakably 'on the table'. Clean uncluttered square 1:1 composition, bright warm daylight, ZERO text, ZERO letters, ZERO watermarks.",
    ),
    (
        "day_brush",
        "day_eat",
        "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with cute twin hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) and the exact same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw Lulu standing at a cozy bathroom sink in front of a round mirror, smiling happily while brushing her teeth with a blue toothbrush and cute white foamy toothpaste bubbles around her mouth. Unmistakably 'brush my teeth'. Square 1:1 composition, ZERO text, ZERO letters, ZERO watermarks.",
    ),
    (
        "day_ride",
        "day_eat",
        "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with cute twin hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) and the exact same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw Lulu wearing a cute sky-blue bicycle helmet, happily pedaling a bright red children's bicycle along a sunny park path with green trees and wildflowers. Unmistakably 'ride my bike'. Square 1:1 composition, ZERO text, ZERO letters, ZERO watermarks.",
    ),
    (
        "day_paint",
        "day_eat",
        "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with cute twin hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) and the exact same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw Lulu standing joyfully at a wooden painting easel holding a paintbrush and colorful palette, painting a bright rainbow on the canvas. Unmistakably 'paint a picture'. Square 1:1 composition, ZERO text, ZERO letters, ZERO watermarks.",
    ),
    (
        "day_read",
        "day_eat",
        "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with cute twin hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) and the exact same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw Lulu sitting cross-legged on a cozy woven rug surrounded by soft cushions, happily holding open and reading a colorful illustrated picture book. Unmistakably 'read a book'. Square 1:1 composition, ZERO text, ZERO letters, ZERO watermarks.",
    ),
    (
        "size_turtle_slow",
        "size_elephant_big",
        "Using the EXACT same warm children's picture-book gouache and soft watercolor illustration style from the reference image: Draw a cute smiling green turtle taking a slow, gentle step along a sunny pebble garden path with a tiny snail beside it, while a playful fluffy rabbit has already hopped far ahead down the winding path in the distance. Clearly conveys 'slow'. Square 1:1 composition, bright warm daylight, ZERO text, ZERO letters, ZERO watermarks.",
    ),
]


def load_api_key() -> str:
    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    key_file = os.path.join(os.path.expanduser("~"), ".secrets", "gemini-key.txt")
    with open(key_file, "r", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if s:
                return s
    raise RuntimeError("No Gemini API key found")


def to_webp(src_path: str, dst_webp: str) -> None:
    tmp = dst_webp + ".tmp.webp"
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", src_path,
            "-vf", "scale=768:768:force_original_aspect_ratio=increase,crop=768:768",
            "-c:v", "libwebp", "-quality", "86",
            tmp,
        ],
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg webp failed for {src_path}: {proc.stderr.decode('utf-8', errors='replace')}")
    os.replace(tmp, dst_webp)


def find_artifact(key: str) -> str:
    matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{key}_*.jpg")))
    if not matches:
        raise RuntimeError(f"Artifact image not found for {key}")
    return matches[-1]


def generate_with_ref(api_key: str, ref_jpg: str, prompt: str) -> bytes:
    with open(ref_jpg, "rb") as f:
        b64_ref = base64.b64encode(f.read()).decode("utf-8")

    payload = {
        "model": MODEL,
        "input": [
            {"type": "text", "text": prompt},
            {"type": "image", "mime_type": "image/jpeg", "data": b64_ref},
        ],
        "response_format": {
            "type": "image",
            "aspect_ratio": "1:1",
            "image_size": "1K",
        },
    }
    req = urllib.request.Request(
        API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
            "Api-Revision": "2026-05-20",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    if data.get("output_image", {}).get("data"):
        return base64.b64decode(data["output_image"]["data"])
    for step in data.get("steps", []):
        for part in step.get("content", []):
            if part.get("type") == "image" and part.get("data"):
                return base64.b64decode(part["data"])
    for out in data.get("outputs", []):
        if out.get("type") == "image" and out.get("data"):
            return base64.b64decode(out["data"])
    raise RuntimeError(f"No image in response: {json.dumps(data)[:400]}")


def main() -> int:
    os.makedirs(IMG_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)

    # 1. Convert the 12 existing illustrations to WebP
    for key in EXISTING_KEYS:
        dst = os.path.join(IMG_DIR, f"{key}.webp")
        if os.path.exists(dst):
            print(f"[skip] {key}.webp exists", flush=True)
            continue
        src = find_artifact(key)
        to_webp(src, dst)
        print(f"[conv] {key}.webp ({os.path.getsize(dst)} B)", flush=True)

    # 2. Generate the remaining 6 illustrations via Gemini Nano Banana 2.1
    api_key = load_api_key()
    failed = []
    for key, ref_key, prompt in MISSING_SPECS:
        dst = os.path.join(IMG_DIR, f"{key}.webp")
        if os.path.exists(dst):
            print(f"[skip] {key}.webp exists", flush=True)
            continue
        ref_jpg = find_artifact(ref_key)
        ok = False
        for attempt in range(1, 4):
            try:
                print(f"[gen] {key} (ref={ref_key}, attempt {attempt})...", flush=True)
                img_bytes = generate_with_ref(api_key, ref_jpg, prompt)
                raw_path = os.path.join(RAW_DIR, f"{key}.png")
                with open(raw_path, "wb") as f:
                    f.write(img_bytes)
                to_webp(raw_path, dst)
                print(f"  [ok] {key}.webp ({os.path.getsize(dst)} B)", flush=True)
                ok = True
                time.sleep(2.0)
                break
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", errors="replace")[:300]
                print(f"  [http {e.code}] {key}: {body}", flush=True)
                time.sleep(10 * attempt)
            except Exception as e:
                print(f"  [err] {key}: {e}", flush=True)
                time.sleep(5 * attempt)
        if not ok:
            failed.append(key)

    print(f"Done! Total webp in images/: {len(glob.glob(os.path.join(IMG_DIR, '*.webp')))}, failed={failed}", flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
