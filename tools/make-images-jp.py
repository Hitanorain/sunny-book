#!/usr/bin/env python3
"""
Generates 30 cohesive children's picture-book illustrations for SunnyBook Japanese Starter (5 lessons x 6 pages)
using Google's Gemini Nano Banana 3 (gemini-nano-banana-3) with SunnyBook's style & character reference images,
converting every output to crisp 768x768 WebP in images/.

Usage:
  python tools/make-images-jp.py --only jp_grt_ohayou,jp_ani_inu
  python tools/make-images-jp.py
  python tools/make-images-jp.py --force --only key1,key2
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, "images")
RAW_DIR = os.path.join(ROOT, "tools", "_img_raw")
API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
DEFAULT_MODEL = "gemini-nano-banana-3"

STYLE_BASE = (
    "In the EXACT same warm, sunlit modern children's picture-book gouache and soft watercolor "
    "illustration style as the reference image (charming hand-painted brushstrokes, gentle rounded "
    "shapes, uncluttered joyful composition, bright warm daylight). Square 1:1 composition, "
    "ZERO text, ZERO letters, ZERO hiragana, ZERO Japanese characters, ZERO numbers, ZERO speech bubbles, ZERO watermarks: "
)

LULU_BASE = (
    "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with twin "
    "hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) "
    "and the exact same warm gouache/watercolor picture-book illustration style from the reference "
    "image. Square 1:1 composition, ZERO text, ZERO letters, ZERO hiragana, ZERO numbers, ZERO watermarks: "
)

LULU_LEO_BASE = (
    "Using BOTH EXACT same cheerful 5-year-old East Asian children from the two reference images "
    "(1: Lulu, little girl with twin hair buns tied with red ribbons, rosy cheeks, yellow t-shirt and blue denim overalls; "
    "2: Leo, little boy with soft fluffy dark hair, rosy cheeks, green-and-white striped t-shirt and beige shorts) "
    "in the EXACT same warm gouache/watercolor picture-book illustration style. Square 1:1 composition, "
    "ZERO text, ZERO letters, ZERO hiragana, ZERO numbers, ZERO watermarks: "
)

SPECS = [
    # ---------- JP-1: あいさつ (Everyday Greetings - Lulu & Leo) ----------
    ("jp_grt_ohayou", ["day_eat"], LULU_BASE + "Draw Lulu in a cozy sunlit bedroom standing by an open wooden window in the early morning, stretching her arms happily and smiling wide as a bright golden morning sun rises over green hills and a tiny blue bird chirps on the windowsill. Unmistakably conveys 'Good morning!' (ohayou)."),
    ("jp_grt_konnichiwa", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo meeting face-to-face on a bright sunlit park path beneath blooming pink cherry-blossom trees at midday, both smiling warmly and waving cheerful hello to each other with open hands. Unmistakably conveys 'Hello!' (konnichiwa)."),
    ("jp_grt_konbanwa", ["day_eat"], LULU_BASE + "Draw Lulu standing warmly outside a cozy wooden porch at early evening twilight, smiling brightly and waving hello under a deep indigo-blue evening sky with a glowing golden crescent moon, twinkling stars, and warm soft paper lanterns glowing gently behind her. Unmistakably conveys 'Good evening!' (konbanwa)."),
    ("jp_grt_arigatou", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Leo smiling kindly as he hands a lovely wrapped bouquet of pink cherry blossoms to Lulu, and Lulu holding the bouquet close with a big grateful happy smile and rosy cheeks in a sunlit spring garden. Unmistakably conveys 'Thank you!' (arigatou)."),
    ("jp_grt_sayounara", ["day_eat"], LULU_BASE + "Draw Lulu standing by a charming wooden garden gate in warm golden late-afternoon sunlight, looking back with a sweet happy smile and waving goodbye with one raised hand as petals drift gently in the breeze. Unmistakably conveys 'Goodbye!' (sayounara)."),
    ("jp_grt_oyasumi", ["day_eat"], LULU_BASE + "Draw Lulu tucked snugly under a soft pastel patchwork quilt in her cozy bed wearing cute starry yellow pajamas, hugging a little plush bunny with her eyes peacefully closed in a sweet sleepy smile, beside a warm glowing crescent-moon bedside nightlight and starry night window. Unmistakably conveys 'Good night!' (oyasumi)."),

    # ---------- JP-2: いち・に・さん (Numbers 1-6, STRICTLY COUNTABLE!) ----------
    ("jp_num_ichi", ["size_elephant_big"], STYLE_BASE + "EXACTLY ONE (1) big, cheerful, smiling golden-yellow sun with warm painted sunbeams shining center-stage in a clear soft sky-blue sky above gentle rolling green meadow hills. No other suns or distracting objects. Unmistakably countable as EXACTLY 1 sun."),
    ("jp_num_ni", ["size_elephant_big"], STYLE_BASE + "EXACTLY TWO (2) plump, glossy bright-red ripe strawberries with leafy green caps resting clearly side by side with clean space between them on a simple cream ceramic plate on a sunlit wooden picnic table. Count carefully: ONLY 2 strawberries total, zero extra berries."),
    ("jp_num_san", ["size_elephant_big"], STYLE_BASE + "EXACTLY THREE (3) cute plump little sky-blue songbirds perched neatly in a row with clear space between each bird along a single sunlit cherry-blossom tree branch against a clean pale blue sky. Count carefully: ONLY 3 birds total."),
    ("jp_num_yon", ["size_elephant_big"], STYLE_BASE + "EXACTLY FOUR (4) big, cheerful blooming yellow-and-white daisy flowers standing clearly separated in a neat horizontal row across a soft sunlit green grassy meadow with clean open sky behind. Count carefully: ONLY 4 flowers total, zero background flowers."),
    ("jp_num_go", ["size_elephant_big"], STYLE_BASE + "EXACTLY FIVE (5) large, glowing golden five-pointed stars floating clearly spaced apart in a gentle arc across a calm dreamy twilight-blue night sky above a soft silhouette hill. Count carefully: ONLY 5 stars total, zero tiny background stars or dots."),
    ("jp_num_roku", ["size_elephant_big"], STYLE_BASE + "EXACTLY SIX (6) bright, cheerful colorful round balloons (red, orange, yellow, green, blue, pink) floating neatly separated in a clear fan cluster on white strings against a clean sunny pale-blue sky. Count carefully: ONLY 6 balloons total, clearly separated so a 5-year-old can count 1-2-3-4-5-6 easily."),

    # ---------- JP-3: かわいい どうぶつ (Cute Animals) ----------
    ("jp_ani_neko", ["momo_in_box"], STYLE_BASE + "Using the cute orange tabby kitten Momo style from the reference, draw an adorable smiling orange-and-cream kitten sitting happily on a sunlit Japanese wooden veranda (engawa) beside a soft round red cushion looking out at a sunny garden. Unmistakably conveys 'cat' (neko)."),
    ("jp_ani_inu", ["size_elephant_big"], STYLE_BASE + "An adorable, fluffy golden-tan Shiba Inu puppy with perky pointed ears, a curled fluffy tail, rosy cheeks, and a big happy smile sitting cheerfully on sunlit green park grass beside a little yellow flower. Unmistakably conveys 'dog' (inu)."),
    ("jp_ani_usagi", ["size_elephant_big"], STYLE_BASE + "A super cute, fluffy snow-white little bunny rabbit with long soft pink-lined ears and a round cotton tail sitting happily in a sunlit green clover meadow with a few tiny white daisies. Unmistakably conveys 'rabbit' (usagi)."),
    ("jp_ani_kuma", ["size_elephant_big"], STYLE_BASE + "A warm, friendly, cuddly round brown bear cub with soft fuzzy fur, round ears, and a gentle happy smile sitting in a sunlit forest clearing with soft ferns and wildflowers. Unmistakably conveys 'bear' (kuma)."),
    ("jp_ani_tori", ["size_elephant_big"], STYLE_BASE + "A single charming plump sky-blue little songbird with bright round eyes and soft painted feathers perched cheerfully on a sunlit blooming pink cherry-blossom branch against a warm spring sky. Unmistakably conveys 'bird' (tori)."),
    ("jp_ani_sakana", ["size_whale_big"], STYLE_BASE + "A single bright, cheerful plump orange-and-white Japanese goldfish with flowing delicate fins and a happy little smile swimming gracefully in crystal-clear sunlit turquoise garden pond water with floating bubbles and two green lily pads above. Unmistakably conveys 'fish' (sakana)."),

    # ---------- JP-4: きれいな いろ (Pretty Colors) ----------
    ("jp_col_aka", ["size_elephant_big"], STYLE_BASE + "A single big, glossy, vibrant RED Japanese apple with a crisp little green leaf on its stem resting center-stage on a warm pale cream linen cloth in soft sunlight. Unmistakably conveys bright RED (aka)."),
    ("jp_col_kiiro", ["size_elephant_big"], STYLE_BASE + "A single big, radiant bright YELLOW sunflower in full bloom with lush golden-yellow petals and a warm brown center standing tall against a soft pale cream sunlit garden wall. Unmistakably conveys bright YELLOW (kiiro)."),
    ("jp_col_ao", ["size_elephant_big"], STYLE_BASE + "A breathtaking, wide expansive view of a vivid, pure, crystal-clear deep BLUE daytime sky filling almost the entire square frame, with just a tiny gentle sunlit green hillside at the very bottom edge (ZERO white clouds so the pure BLUE sky is unmistakable). Unmistakably conveys BLUE sky (sora wa ao)."),
    ("jp_col_midori", ["size_elephant_big"], STYLE_BASE + "A single large, fresh, lush bright GREEN maple-and-garden leaf sparkling with two tiny clear morning dewdrops, resting prominently center-stage against a soft warm sunlit cream bokeh background. Unmistakably conveys lush GREEN leaf (midori)."),
    ("jp_col_shiro", ["size_elephant_big"], STYLE_BASE + "A single huge, fluffy, soft marshmallow-WHITE cumulus cloud floating prominently right in the center of a gentle pale lavender-pastel dawn sky (soft warm peach-violet tint so the pure glowing WHITE cloud stands out unmistakably). Unmistakably conveys WHITE cloud (shiro)."),
    ("jp_col_momoiro", ["size_elephant_big"], STYLE_BASE + "A close-up lush cluster of delicate, soft pastel PINK Japanese cherry blossoms (sakura) in full spring bloom on a graceful dark-wood branch, with a few soft pink petals drifting in warm sunshine against a creamy sunlit background. Unmistakably conveys PINK sakura (momoiro)."),

    # ---------- JP-5: おいしい たべもの (Yummy Japanese Treats) ----------
    ("jp_fod_ringo", ["size_elephant_big"], STYLE_BASE + "A cute pastel ceramic snack plate on a sunny wooden table holding freshly cut crisp red-skinned Japanese apple wedges shaped like adorable little bunny-ear apple slices (usagi ringo) beside one shiny whole red apple. Unmistakably conveys delicious apples (ringo)."),
    ("jp_fod_ichigo", ["size_elephant_big"], STYLE_BASE + "A charming cozy hand-painted pale cream ceramic bowl brimming with plump, juicy bright-red sweet strawberries with fresh green leaves, resting on a sunny gingham picnic cloth. Unmistakably conveys strawberries (ichigo)."),
    ("jp_fod_mikan", ["size_elephant_big"], STYLE_BASE + "A cozy woven bamboo basket on a warm sunlit wooden table filled with bright, cheerful round orange Japanese mikan tangerines with green leaves, with one neatly peeled in front showing juicy sweet orange segments. Unmistakably conveys mikan tangerines (mikan)."),
    ("jp_fod_onigiri", ["size_elephant_big"], STYLE_BASE + "Two plump, adorable classic triangular white Japanese rice balls (onigiri) neatly wrapped at the bottom with crisp dark-green nori seaweed sheets, served on a warm wooden tray with a cheerful checkered bento cloth in morning sunlight. Unmistakably conveys onigiri rice balls (onigiri)."),
    ("jp_fod_sushi", ["size_elephant_big"], STYLE_BASE + "A colorful, appetizing kid-friendly assortment of cute Japanese sushi neatly arranged on a warm light-wood sushi board (sweet yellow tamago egg nigiri with a tiny nori belt, bright salmon nigiri, and cute cucumber maki rolls) on a sunlit table. Unmistakably conveys sushi (osushi)."),
    ("jp_fod_dango", ["size_elephant_big"], STYLE_BASE + "Two charming wooden skewers of classic Japanese three-color hanami dango (each skewer holding three plump round mochi balls in soft sakura pink, creamy white, and gentle matcha green) resting neatly on a cozy pale-blue ceramic dish beside two fallen pink sakura petals in warm sunlight. Unmistakably conveys dango (odango)."),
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


_ref_cache = {}
_ref_lock = threading.Lock()


def get_ref_jpeg_b64(ref_key: str) -> str:
    with _ref_lock:
        if ref_key in _ref_cache:
            return _ref_cache[ref_key]
    webp_path = os.path.join(IMG_DIR, f"{ref_key}.webp")
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-i", webp_path,
            "-f", "image2", "-vcodec", "mjpeg", "-q:v", "4", "pipe:1",
        ],
        capture_output=True,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise RuntimeError(f"Failed converting ref {webp_path} to JPEG")
    b64 = base64.b64encode(proc.stdout).decode("utf-8")
    with _ref_lock:
        _ref_cache[ref_key] = b64
    return b64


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


def generate_one(api_key: str, model: str, key: str, ref_keys: list, prompt: str, force: bool = False) -> bool:
    dst = os.path.join(IMG_DIR, f"{key}.webp")
    if os.path.exists(dst) and not force:
        print(f"[skip] {key}.webp", flush=True)
        return True

    inputs = [{"type": "text", "text": prompt}]
    for rk in ref_keys:
        inputs.append({"type": "image", "mime_type": "image/jpeg", "data": get_ref_jpeg_b64(rk)})

    payload = {
        "model": model,
        "input": inputs,
        "response_format": {
            "type": "image",
            "aspect_ratio": "1:1",
            "image_size": "1K",
        },
    }
    body_bytes = json.dumps(payload).encode("utf-8")

    for attempt in range(1, 6):
        try:
            req = urllib.request.Request(
                API_URL,
                data=body_bytes,
                headers={
                    "x-goog-api-key": api_key,
                    "Content-Type": "application/json",
                    "Api-Revision": "2026-05-20",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=150) as resp:
                data = json.loads(resp.read().decode("utf-8"))

            img_b64 = None
            if data.get("output_image", {}).get("data"):
                img_b64 = data["output_image"]["data"]
            else:
                for step in data.get("steps", []):
                    for part in step.get("content", []):
                        if part.get("type") == "image" and part.get("data"):
                            img_b64 = part["data"]
                            break
                if not img_b64:
                    for out in data.get("outputs", []):
                        if out.get("type") == "image" and out.get("data"):
                            img_b64 = out["data"]
                            break
            if not img_b64:
                raise RuntimeError(f"No image in response: {list(data.keys())}")

            raw_path = os.path.join(RAW_DIR, f"{key}.png")
            with open(raw_path, "wb") as f:
                f.write(base64.b64decode(img_b64))
            to_webp(raw_path, dst)
            print(f"[ok] {key}.webp ({os.path.getsize(dst)} B)", flush=True)
            return True
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="replace")[:260]
            wait_s = min(60, 10 * attempt) if e.code in (429, 500, 503) else 4 * attempt
            print(f"[http {e.code}] {key} attempt {attempt}, wait {wait_s}s: {body}", flush=True)
            time.sleep(wait_s)
        except Exception as e:
            print(f"[err] {key} attempt {attempt}: {e}", flush=True)
            time.sleep(5 * attempt)
    print(f"[FAIL] {key}", flush=True)
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--only", default="", help="Comma-separated subset of keys")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    os.makedirs(IMG_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)
    api_key = load_api_key()

    targets = SPECS
    if args.only:
        wanted = {k.strip() for k in args.only.split(",") if k.strip()}
        targets = [s for s in SPECS if s[0] in wanted]

    print(f"Generating {len(targets)} Japanese SunnyBook images with {args.model} (workers={args.workers})...", flush=True)
    failed = []
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(generate_one, api_key, args.model, k, refs, p, args.force): k for k, refs, p in targets}
        for fut in as_completed(futs):
            k = futs[fut]
            try:
                if not fut.result():
                    failed.append(k)
            except Exception as e:
                print(f"[exc] {k}: {e}", flush=True)
                failed.append(k)

    print(f"\nDone! total={len(targets)}, failed={failed}", flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
