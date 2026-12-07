#!/usr/bin/env python3
"""
Generates 60 cohesive children's picture-book illustrations for the 10 new RAZ Level A books
using Google's Gemini Nano Banana 2.1 (gemini-nano-banana-2.1) with style & character
reference images, converting every output to crisp 768x768 WebP in images/.
"""
import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
import glob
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
MODEL = "gemini-nano-banana-2.1"

STYLE_BASE = (
    "In the EXACT same warm, sunlit modern children's picture-book gouache and soft watercolor "
    "illustration style as the reference image (charming hand-painted brushstrokes, gentle rounded "
    "shapes, uncluttered joyful composition, bright warm daylight). Square 1:1 composition, "
    "ZERO text, ZERO letters, ZERO numbers, ZERO speech bubbles, ZERO watermarks: "
)

LULU_BASE = (
    "Using the EXACT same cheerful 5-year-old East Asian little girl character (Lulu, with twin "
    "hair buns tied with red ribbons, rosy cheeks, sunny yellow t-shirt and blue denim overalls) "
    "and the exact same warm gouache/watercolor picture-book illustration style from the reference "
    "image. Square 1:1 composition, ZERO text, ZERO letters, ZERO watermarks: "
)

LEO_BASE = (
    "Using the EXACT same cheerful 5-year-old East Asian little boy character (Leo, with soft fluffy "
    "dark hair, rosy cheeks, green striped t-shirt and beige shorts) and the exact same warm "
    "gouache/watercolor picture-book illustration style from the reference image. Square 1:1 "
    "composition, ZERO text, ZERO letters, ZERO watermarks: "
)

# Phase 1: Anchor image for Leo so all 6 feeling illustrations share the exact same boy character!
ANCHOR_SPEC = (
    "feel_happy",
    "day_eat",
    STYLE_BASE
    + "Draw a cheerful 5-year-old East Asian little boy named Leo (soft fluffy dark hair, rosy cheeks, "
    "wearing a green-and-white striped t-shirt and beige shorts) jumping joyfully with both arms "
    "raised and a huge beaming happy smile, holding colorful floating balloons in a sunlit park. "
    "Unmistakably conveys 'happy'.",
)

# Phase 2: All remaining 59 illustrations
SPECS = [
    # ---------- Unit 1: Colors ----------
    ("col_apple_red", "size_elephant_big", STYLE_BASE + "A single big, glossy bright RED apple with a crisp green leaf resting center-stage on a warm cream picnic cloth in gentle sunlight. Unmistakably conveys 'The apple is red.'"),
    ("col_sun_yellow", "size_elephant_big", STYLE_BASE + "A bright, glowing warm YELLOW sun with gentle smiling eyes radiating golden rays in a soft morning sky above rolling hills. Unmistakably conveys 'The sun is yellow.'"),
    ("col_frog_green", "size_elephant_big", STYLE_BASE + "A cute, friendly bright GREEN frog smiling happily while sitting on a round lily pad floating on a peaceful pond. Unmistakably conveys 'The frog is green.'"),
    ("col_sea_blue", "size_whale_big", STYLE_BASE + "A sparkling, vivid BLUE ocean with gentle curling white-tipped waves under a bright sunlit sky and tiny seashells along the foreground edge. Unmistakably conveys 'The sea is blue.'"),
    ("col_flower_pink", "size_elephant_big", STYLE_BASE + "A large, lovely blooming soft PINK garden flower with delicate petals on a green stem in a sunlit garden with a tiny butterfly hovering nearby. Unmistakably conveys 'The flower is pink.'"),
    ("col_bear_brown", "size_elephant_big", STYLE_BASE + "A friendly, fluffy warm BROWN teddy-like bear cub sitting happily with a gentle smile in a sunlit meadow clearing. Unmistakably conveys 'The bear is brown.'"),

    # ---------- Unit 2: Count 1-6 (EXACT countable objects!) ----------
    ("cnt_one_sun", "size_elephant_big", STYLE_BASE + "Exactly ONE big radiant golden sun rising clearly in the center of a bright peaceful sky over a gentle green meadow. Clearly countable as ONE."),
    ("cnt_two_cats", "momo_in_box", STYLE_BASE + "Exactly TWO cute fluffy kittens (one orange tabby and one soft gray kitten) sitting side by side clearly separated on a cozy living room rug, smiling warmly. Clearly countable as TWO."),
    ("cnt_three_dogs", "momo_next_ball", STYLE_BASE + "Exactly THREE cheerful little puppies (brown, cream, and spotted) sitting neatly in a horizontal row on sunlit green grass, each clearly separated so a child can easily count 1, 2, 3. Clearly countable as THREE."),
    ("cnt_four_birds", "size_elephant_big", STYLE_BASE + "Exactly FOUR cute colorful little songbirds perched neatly spaced out along a single horizontal tree branch against a bright sky, each bird clearly separate so a child can easily count 1, 2, 3, 4. Clearly countable as FOUR."),
    ("cnt_five_apples", "size_elephant_big", STYLE_BASE + "Exactly FIVE shiny bright red apples neatly spaced out in a clear row/arc on a light wooden picnic table so a child can easily point and count 1, 2, 3, 4, 5. No extra apples anywhere. Clearly countable as FIVE."),
    ("cnt_six_stars", "size_elephant_big", STYLE_BASE + "Exactly SIX big glowing bright golden five-pointed stars clearly spaced out in a cozy deep-blue twilight sky above gentle hills (no tiny extra background stars, ONLY 6 clear golden stars so a child can count 1, 2, 3, 4, 5, 6)."),

    # ---------- Unit 3: Meet My Family ----------
    ("fam_mom", "day_eat", STYLE_BASE + "A warm, kind smiling young East Asian mother wearing a soft sage-green cardigan and apron, lovingly watering potted blooming flowers beside a sunlit window at home. Unmistakably 'mom'."),
    ("fam_dad", "day_eat", STYLE_BASE + "A warm, cheerful young East Asian father wearing a cozy plaid shirt and kitchen apron, smiling happily as he holds a tray of freshly baked golden cookies in a sunny kitchen. Unmistakably 'dad'."),
    ("fam_sister", "day_eat", STYLE_BASE + "A friendly 8-year-old East Asian older sister with a neat ponytail, wearing a coral sweater and skirt, smiling warmly while holding a colorful sketchbook and colored pencils in a sunlit room. Unmistakably 'sister'."),
    ("fam_brother", "day_eat", STYLE_BASE + "A cheerful 8-year-old East Asian older brother wearing a sporty sky-blue t-shirt and shorts, smiling brightly while holding a classic black-and-white soccer ball on a sunny backyard lawn. Unmistakably 'brother'."),
    ("fam_grandma", "day_eat", STYLE_BASE + "A sweet, gentle smiling East Asian grandmother with silver hair in a neat bun and round glasses, sitting in a cozy armchair knitting a colorful striped wool scarf. Unmistakably 'grandma'."),
    ("fam_baby", "day_eat", STYLE_BASE + "An adorable chubby smiling toddler baby wearing a soft pastel yellow onesie, sitting happily on a cozy play mat stacking colorful wooden blocks. Unmistakably 'baby'."),

    # ---------- Unit 5: Yummy Fruit ----------
    ("frt_apples", "size_elephant_big", STYLE_BASE + "A cozy woven basket overflowing with glossy crisp red apples with green leaves on a sunlit wooden table, with one fresh apple halved in front. Unmistakably 'apples'."),
    ("frt_bananas", "size_elephant_big", STYLE_BASE + "A cheerful bright yellow bunch of ripe bananas resting on a sunny wooden kitchen table with one banana playfully half-peeled beside it. Unmistakably 'bananas'."),
    ("frt_grapes", "size_elephant_big", STYLE_BASE + "Plump, shiny clusters of juicy purple grapes with curled green vine leaves nestled in a warm cream ceramic bowl on a sunlit table. Unmistakably 'grapes'."),
    ("frt_oranges", "size_elephant_big", STYLE_BASE + "Bright, vibrant round oranges with fresh green leaves on a sunny kitchen counter, with one juicy orange sliced open showing glowing citrus wedges. Unmistakably 'oranges'."),
    ("frt_strawberries", "size_elephant_big", STYLE_BASE + "A charming small woven basket brimming with sweet bright red strawberries dotted with golden seeds and green leafy caps, with tiny white blossoms nearby. Unmistakably 'strawberries'."),
    ("frt_watermelon", "size_elephant_big", STYLE_BASE + "A big round green-striped watermelon on a sunny picnic blanket with a large juicy red triangular slice showing black seeds right in front. Unmistakably 'watermelon'."),

    # ---------- Unit 6: Feelings (consistent Leo character from feel_happy!) ----------
    ("feel_sad", "feel_happy", LEO_BASE + "Draw Leo sitting on a park bench looking down with teary watery eyes and a sad downturned mouth, pointing sadly at his dropped pink ice cream cone lying on the ground beside his feet. Unmistakably 'sad'."),
    ("feel_angry", "feel_happy", LEO_BASE + "Draw Leo standing with crossed arms, puffed rosy cheeks, furrowed eyebrows, and a grumpy frown beside a tumbled-over tower of wooden toy blocks on the living room rug. Unmistakably 'angry'."),
    ("feel_scared", "feel_happy", LEO_BASE + "Draw Leo peeking timidly with wide worried eyes and hands near his mouth from behind a cozy living room armchair, looking at a big silly funny monster-shaped shadow cast by a toy lamp on the wall. Unmistakably 'scared'."),
    ("feel_sleepy", "feel_happy", LEO_BASE + "Draw Leo wearing cozy soft blue star pajamas in a warm twilight bedroom, rubbing one eye while giving a big cute sleepy yawn and hugging a soft brown teddy bear. Unmistakably 'sleepy'."),
    ("feel_surprised", "feel_happy", LEO_BASE + "Draw Leo with huge wide sparkly eyes, raised eyebrows, and a delighted open 'O' mouth as he lifts the lid of a bright wrapped gift box and a cute little puppy pops its head out! Unmistakably 'surprised'."),

    # ---------- Unit 7: Animals Can Move! ----------
    ("ani_bird_fly", "size_elephant_big", STYLE_BASE + "A cheerful bright blue songbird with wings spread wide soaring gracefully high in the bright sunny sky above lush green treetops and soft clouds. Unmistakably 'fly'."),
    ("ani_fish_swim", "size_whale_big", STYLE_BASE + "A bright, smiling orange-and-white striped fish swimming gracefully through clear turquoise water surrounded by floating air bubbles and swaying sea plants. Unmistakably 'swim'."),
    ("ani_frog_jump", "size_elephant_big", STYLE_BASE + "A happy bright green frog caught mid-air in a big energetic leap from one lily pad toward another across a sparkling sunlit pond with tiny water splashes. Unmistakably 'jump'."),
    ("ani_horse_run", "size_elephant_big", STYLE_BASE + "A lively, friendly chestnut-brown horse with a flowing mane galloping swiftly across a wide sunlit green meadow with wildflowers flying behind its hooves. Unmistakably 'run'."),
    ("ani_monkey_climb", "size_elephant_big", STYLE_BASE + "A playful smiling brown monkey using its hands, feet, and curly tail to climb happily up the trunk and branches of a tall leafy green tree. Unmistakably 'climb'."),
    ("ani_rabbit_hop", "size_elephant_big", STYLE_BASE + "An adorable fluffy white bunny with long ears caught mid-hop springing joyfully over a patch of clovers and daisies on a sunny meadow. Unmistakably 'hop'."),

    # ---------- Unit 8: On the Farm ----------
    ("frm_cow_moo", "size_elephant_big", STYLE_BASE + "A friendly black-and-white spotted dairy cow leaning happily over a rustic wooden farm fence on a sunny green pasture, head lifted gently mooing with a cheerful expression. Unmistakably 'cow'."),
    ("frm_pig_oink", "size_elephant_big", STYLE_BASE + "A chubby, adorable smiling pink piglet with a curly tail trotting playfully in a sunny farmyard beside a cozy red barn and wooden fence. Unmistakably 'pig'."),
    ("frm_duck_quack", "size_elephant_big", STYLE_BASE + "A cheerful white-and-yellow farm duck paddling happily on a sparkling blue farm pond, flapping its wings with beak happily open quacking. Unmistakably 'duck'."),
    ("frm_sheep_baa", "size_elephant_big", STYLE_BASE + "A super fluffy white woolly sheep with a cute smiling face standing on a sunny rolling green farm hillside dotted with little daisies. Unmistakably 'sheep'."),
    ("frm_dog_woof", "momo_next_ball", STYLE_BASE + "A friendly golden farm dog sitting excitedly outside a red wooden barn door, wagging its tail happily with mouth open giving a cheerful bark. Unmistakably 'dog'."),
    ("frm_hen_cluck", "size_elephant_big", STYLE_BASE + "A plump, cheerful warm reddish-brown mother hen with a bright red comb strutting proudly beside a cozy golden straw nest holding three speckled eggs. Unmistakably 'hen'."),

    # ---------- Unit 9: Look at the Weather ----------
    ("wth_sunny", "size_elephant_big", STYLE_BASE + "A radiant bright sunny park scene with a big cheerful golden sun shining in a clear blue sky over lush green grass, colorful flowers, and a little picnic blanket. Unmistakably 'sunny'."),
    ("wth_rainy", "day_eat", STYLE_BASE + "A cozy rainy day scene with shimmering silver raindrops falling from soft gray clouds, splashing into sidewalk puddles while a happy child in a bright yellow raincoat holds a red umbrella. Unmistakably 'rainy'."),
    ("wth_windy", "size_elephant_big", STYLE_BASE + "A breezy windy meadow scene with tall trees bending gently in the breeze, colorful swirling autumn leaves sweeping across the air, and a bright kite soaring high in the wind. Unmistakably 'windy'."),
    ("wth_snowy", "size_elephant_big", STYLE_BASE + "A magical winter snowy yard with gentle white snowflakes drifting down onto snow-covered pine trees and a cute smiling snowman wearing a red knitted scarf and carrot nose. Unmistakably 'snowy'."),
    ("wth_cloudy", "size_elephant_big", STYLE_BASE + "A soft breezy afternoon sky filled with big puffy gray-and-white layered clouds drifting gently over a peaceful green hill and cozy little cottage. Unmistakably 'cloudy'."),
    ("wth_rainbow", "size_elephant_big", STYLE_BASE + "A big, radiant seven-color rainbow arching majestically across a fresh rain-washed sky with fluffy white clouds above bright sparkling green hills. Unmistakably 'rainbow'."),

    # ---------- Unit 10: Things That Go ----------
    ("veh_car", "size_elephant_big", STYLE_BASE + "A cute rounded sky-blue family car driving cheerfully down a sunny tree-lined neighborhood road with blooming gardens on the side. Unmistakably 'car'."),
    ("veh_bus", "size_elephant_big", STYLE_BASE + "A cheerful bright yellow school bus rolling smoothly along a sunlit town street lined with leafy green trees and a park bench. Unmistakably 'bus'."),
    ("veh_train", "size_elephant_big", STYLE_BASE + "A colorful classic children's storybook steam train puffing fluffy white steam clouds as it chugs across a stone countryside bridge over a river. Unmistakably 'train'."),
    ("veh_plane", "size_elephant_big", STYLE_BASE + "A friendly white-and-blue passenger airplane soaring smoothly through a bright sunlit blue sky surrounded by fluffy white clouds. Unmistakably 'plane'."),
    ("veh_boat", "size_whale_big", STYLE_BASE + "A charming cozy wooden sailboat with a bright red-and-white striped sail gliding happily across sparkling turquoise ocean waves. Unmistakably 'boat'."),
    ("veh_firetruck", "size_elephant_big", STYLE_BASE + "A shiny bright red fire truck with a silver ladder on top and glowing beacon light rolling cheerfully along a sunlit town street. Unmistakably 'fire truck'."),

    # ---------- Unit 12: Getting Dressed (consistent Lulu character from day_eat!) ----------
    ("clo_socks", "day_eat", LULU_BASE + "Draw Lulu sitting happily on the edge of her cozy sunlit bed pulling bright colorful striped socks onto her feet, with a warm smile. Unmistakably 'put on my socks'."),
    ("clo_shoes", "day_eat", LULU_BASE + "Draw Lulu sitting on a little wooden bench by the sunny front entryway, happily putting on and fastening her bright red sneakers. Unmistakably 'put on my shoes'."),
    ("clo_hat", "day_eat", LULU_BASE + "Draw Lulu smiling brightly in a sunlit garden as she reaches up with both hands to place a cute woven yellow sun hat with a red ribbon onto her head. Unmistakably 'put on my hat'."),
    ("clo_coat", "day_eat", LULU_BASE + "Draw Lulu standing happily by a cozy front door zipping up a warm, puffy red winter coat with wooden toggle buttons. Unmistakably 'put on my coat'."),
    ("clo_boots", "day_eat", LULU_BASE + "Draw Lulu smiling joyfully on a rainy wooden porch as she pulls on bright shiny yellow rain boots, with a polka-dot umbrella leaning beside her. Unmistakably 'put on my boots'."),
    ("clo_scarf", "day_eat", LULU_BASE + "Draw Lulu smiling cozily near a frosty window with snow outside as she wraps a thick soft colorful knitted striped wool scarf around her neck. Unmistakably 'put on my scarf'."),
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


def get_ref_jpeg_bytes(ref_key: str) -> bytes:
    """Convert existing images/<ref_key>.webp to in-memory JPEG for API reference."""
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
    return proc.stdout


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


def generate_one(api_key: str, key: str, ref_key: str, prompt: str) -> bool:
    dst = os.path.join(IMG_DIR, f"{key}.webp")
    if os.path.exists(dst):
        print(f"[skip] {key}.webp", flush=True)
        return True

    ref_jpg = get_ref_jpeg_bytes(ref_key)
    b64_ref = base64.b64encode(ref_jpg).decode("utf-8")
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
            with urllib.request.urlopen(req, timeout=120) as resp:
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
            err_body = e.read().decode("utf-8", errors="replace")[:260]
            wait_s = min(60, 12 * attempt) if e.code in (429, 503) else 6 * attempt
            print(f"[http {e.code}] {key} attempt {attempt}, waiting {wait_s}s: {err_body}", flush=True)
            time.sleep(wait_s)
        except Exception as e:
            print(f"[err] {key} attempt {attempt}: {e}", flush=True)
            time.sleep(6 * attempt)

    print(f"[FAIL] {key}", flush=True)
    return False


def main() -> int:
    os.makedirs(IMG_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)
    api_key = load_api_key()

    # Step 1: Generate Leo anchor first so all 5 other feel_* pages match him identically
    ak, ar, ap = ANCHOR_SPEC
    if not generate_one(api_key, ak, ar, ap):
        print("Failed to generate anchor feel_happy!", flush=True)
        return 1

    # Step 2: Generate remaining 59 images with 2 gentle parallel workers
    failed = []
    done_count = 1
    lock = threading.Lock()

    def worker(spec):
        nonlocal done_count
        key, ref_key, prompt = spec
        ok = generate_one(api_key, key, ref_key, prompt)
        with lock:
            if ok:
                done_count += 1
            else:
                failed.append(key)
        time.sleep(1.2)
        return ok

    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = [pool.submit(worker, sp) for sp in SPECS]
        for fut in as_completed(futs):
            fut.result()

    total_webp = len(glob.glob(os.path.join(IMG_DIR, "*.webp")))
    print(f"\nImage batch complete! Total webp in images/: {total_webp}, failed={failed}", flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
