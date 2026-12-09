#!/usr/bin/env python3
"""
Generates 60 cohesive children's picture-book illustrations for SunnyBook Batch 3 (10 new RAZ Level A books)
using Google's Gemini Nano Banana 3 (gemini-nano-banana-3) with style & character reference images,
converting every output to crisp 768x768 WebP in images/.

Usage:
  python tools/make-images-batch3.py --only body_eyes,shp_circle   # Quick style consistency test
  python tools/make-images-batch3.py                               # Full batch (skips existing)
  python tools/make-images-batch3.py --force --only key1,key2      # Regenerate specific images
"""
import argparse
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
DEFAULT_MODEL = "gemini-nano-banana-3"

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
    "image. Square 1:1 composition, ZERO text, ZERO letters, ZERO numbers, ZERO watermarks: "
)

LULU_LEO_BASE = (
    "Using BOTH EXACT same cheerful 5-year-old East Asian children from the two reference images "
    "(1: Lulu, little girl with twin hair buns tied with red ribbons and rosy cheeks; "
    "2: Leo, little boy with soft fluffy dark hair and rosy cheeks) dressed in cute sunny beachwear "
    "(Lulu in a sunny yellow swim top and blue shorts, Leo in a green-and-white striped swim shirt "
    "and beige swim shorts), in the EXACT same warm gouache/watercolor picture-book illustration "
    "style. Square 1:1 composition, ZERO text, ZERO letters, ZERO numbers, ZERO watermarks: "
)

# Each entry: (key, [ref_keys...], prompt)
SPECS = [
    # ---------- A1-4: Look at Me! (body - Lulu) ----------
    ("body_eyes", ["day_eat"], LULU_BASE + "Close-up cheerful portrait of Lulu in a sunlit garden room, smiling warmly with big bright sparkling eyes as she playfully points near her eyes with both index fingers. Unmistakably conveys 'Look at my eyes.'"),
    ("body_ears", ["day_eat"], LULU_BASE + "Cheerful portrait of Lulu in a sunlit garden, cupping both hands playfully behind her ears and tilting her head with a delighted smile as she listens to a tiny blue songbird singing on a nearby branch. Unmistakably conveys 'Look at my ears.'"),
    ("body_nose", ["day_eat"], LULU_BASE + "Cheerful close-up of Lulu in a sunny blooming garden, giggling warmly while gently touching the tip of her cute little nose with one finger as a tiny yellow butterfly hovers right near a pink flower in front of her. Unmistakably conveys 'Look at my nose.'"),
    ("body_mouth", ["day_eat"], LULU_BASE + "Cheerful close-up of Lulu in bright sunlight, opening her mouth in a joyful big happy laugh and pointing playfully toward her cheerful smiling mouth. Unmistakably conveys 'Look at my mouth.'"),
    ("body_hands", ["day_eat"], LULU_BASE + "Cheerful portrait of Lulu standing in a sunlit meadow, happily holding both of her clean little hands up in front of her with open palms waving joyfully toward the viewer, surrounded by soft floating soap bubbles. Unmistakably conveys 'Look at my hands.'"),
    ("body_feet", ["day_eat"], LULU_BASE + "Cheerful full-body scene of Lulu sitting barefoot on a cozy cream picnic blanket on sunny green grass with daisies, laughing happily as she stretches out and wiggles both of her cute bare feet and points down at them. Unmistakably conveys 'Look at my feet.'"),

    # ---------- A1-5: My Toys ----------
    ("toy_ball", ["size_elephant_big"], STYLE_BASE + "A single big, bright, colorful beach-and-play rubber ball with joyful red, yellow, and blue curved panels resting center-stage on sunlit green park grass with a few tiny white daisies. Unmistakably conveys 'ball'."),
    ("toy_kite", ["size_elephant_big"], STYLE_BASE + "A charming classic diamond-shaped colorful children's kite in bright red, yellow, and sky-blue with a long fluttering tail of cute ribbon bows soaring joyfully in a sunlit breezy sky above green hills. Unmistakably conveys 'kite'."),
    ("toy_doll", ["size_elephant_big"], STYLE_BASE + "An adorable, warm hand-stitched plush cloth doll with rosy cheeks, yarn braids tied with pink bows, and a cozy floral dress sitting sweetly on a sunny nursery rug. Unmistakably conveys 'doll'."),
    ("toy_drum", ["size_elephant_big"], STYLE_BASE + "A cheerful classic children's toy marching drum painted bright red and sunny yellow with decorative zigzag trim, resting center-stage on a warm wooden playroom floor with two wooden drumsticks resting on top. Unmistakably conveys 'drum'."),
    ("toy_robot", ["size_elephant_big"], STYLE_BASE + "A cute, friendly rounded vintage-style toy robot in sky-blue and silver with big smiling eyes, colorful round chest buttons, and little spring arms standing cheerfully on a sunlit playroom rug. Unmistakably conveys 'robot'."),
    ("toy_teddy", ["size_elephant_big"], STYLE_BASE + "A super cuddly, fluffy warm brown plush teddy bear wearing a cozy red gingham bow tie, sitting happily with a gentle smile on a sunlit wooden nursery shelf beside a soft cream pillow. Unmistakably conveys 'teddy bear'."),

    # ---------- A1-6: My Classroom ----------
    ("cls_book", ["size_elephant_big"], STYLE_BASE + "A lovely colorful hardcover children's picture book lying open on a warm sunlit wooden classroom desk, showing cheerful painted nature illustrations inside with ZERO text and ZERO letters anywhere on the pages or cover. Unmistakably conveys 'book'."),
    ("cls_ruler", ["size_elephant_big"], STYLE_BASE + "A classic warm honey-wood school ruler lying neatly diagonally on a bright sunlit wooden desk beside a blank sketchpad; draw clean simple dark tick marks along the edge with ZERO numbers and ZERO letters. Unmistakably conveys 'ruler'."),
    ("cls_pencil", ["size_elephant_big"], STYLE_BASE + "A crisp, newly sharpened classic bright yellow wooden pencil with a pink eraser tip and shiny silver ferrule resting center-stage on a sunlit wooden desk beside a clean sheet of white drawing paper. Unmistakably conveys 'pencil'."),
    ("cls_crayon", ["size_elephant_big"], STYLE_BASE + "A plump bright red wax crayon (plain paper wrapper with wavy stripes, ZERO text and ZERO letters) resting prominently on white drawing paper beside joyful hand-drawn rainbow crayon strokes, with a few colorful crayons softly nearby. Unmistakably conveys 'crayon'."),
    ("cls_eraser", ["size_elephant_big"], STYLE_BASE + "A classic cute two-tone pink-and-blue rectangular rubber school eraser resting center-stage on a sunny wooden desk on top of a drawing sheet with soft little rubber crumbs beside a light pencil doodle. Unmistakably conveys 'eraser'."),
    ("cls_backpack", ["size_elephant_big"], STYLE_BASE + "A cute, rounded bright sky-blue and sunny-yellow children's school backpack with neat pockets and soft straps resting upright beside a little wooden classroom chair in warm morning sunlight. Unmistakably conveys 'backpack'."),

    # ---------- A1-8: Hot and Cold ----------
    ("hc_soup_hot", ["size_elephant_big"], STYLE_BASE + "A cozy cream ceramic bowl filled with rich warm tomato and vegetable soup on a sunlit wooden table, with generous, unmistakable wispy curls of white steam rising gracefully into the air and a wooden spoon beside it. Unmistakably conveys 'The soup is hot.'"),
    ("hc_ice_cold", ["size_elephant_big"], STYLE_BASE + "Several large, sparkling crystal-clear frozen ice cubes piled neatly on a pale frosty blue ceramic dish with chilly icy mist and tiny shimmering frost sparkles around them. Unmistakably conveys 'The ice is cold.'"),
    ("hc_tea_hot", ["size_elephant_big"], STYLE_BASE + "A charming pastel ceramic teacup filled with warm amber tea sitting on a matching saucer next to a cozy teapot on a sunlit wooden table, with clear curling ribbons of white steam rising from the cup. Unmistakably conveys 'The tea is hot.'"),
    ("hc_snow_cold", ["size_elephant_big"], STYLE_BASE + "A crisp, frosty winter morning scene showing fresh thick fluffy white snow piled on a pine tree branch and a wooden garden railing with gentle white snowflakes drifting down under a cool pale-blue sky. Unmistakably conveys 'The snow is cold.'"),
    ("hc_blanket_warm", ["size_elephant_big"], STYLE_BASE + "A thick, super soft chunky-knit warm terracotta-and-cream wool blanket draped invitingly over a cozy sunlit armchair beside a glowing golden sunbeam from the window. Unmistakably conveys 'The blanket is warm.'"),
    ("hc_juice_cool", ["size_elephant_big"], STYLE_BASE + "A tall clear glass of refreshing chilled bright orange juice with tiny cool condensation water droplets on the outside of the glass and a striped paper straw, resting on a sunny summer porch table (NO ice cubes at all, just cool glistening condensation). Unmistakably conveys 'The juice is cool.'"),

    # ---------- A2-6: Shapes Around Me ----------
    ("shp_circle", ["size_elephant_big"], STYLE_BASE + "A charming perfectly ROUND circular wooden wall clock hanging center-stage on a warm pastel cream wall, with twelve simple round painted dots around the face and two neat clock hands, ZERO numbers and ZERO letters. Unmistakably conveys 'The clock is a circle.'"),
    ("shp_square", ["size_elephant_big"], STYLE_BASE + "A perfectly SQUARE wooden-framed cottage window with four equal sides and a neat crosspane centered on a cozy pastel wall, looking out onto a bright blue sky and fluffy white clouds. Unmistakably conveys 'The window is a square.'"),
    ("shp_star", ["size_elephant_big"], STYLE_BASE + "A single big, golden-baked five-pointed STAR-shaped sugar cookie decorated with tiny colorful sprinkles resting center-stage on a cozy sky-blue ceramic plate on a sunlit wooden table. Unmistakably conveys 'The cookie is a star.'"),
    ("shp_heart", ["size_elephant_big"], STYLE_BASE + "A single big, glossy bright red HEART-shaped balloon floating cheerfully center-stage on a white string against a soft sunlit blue sky with fluffy clouds. Unmistakably conveys 'The balloon is a heart.'"),
    ("shp_triangle", ["size_elephant_big"], STYLE_BASE + "A cute, colorful striped A-frame camping tent viewed straight-on from the front so its outline forms a crisp, unmistakable TRIANGLE on a sunlit green grassy clearing with pine trees softly behind. Unmistakably conveys 'The tent is a triangle.'"),
    ("shp_rectangle", ["size_elephant_big"], STYLE_BASE + "A charming tall vertical RECTANGLE wooden front door painted soft sky-blue with a round brass doorknob and a welcome mat below, set neatly in a cozy sunlit cottage wall. Unmistakably conveys 'The door is a rectangle.'"),

    # ---------- A2-7: In My House (Lulu) ----------
    ("hs_kitchen", ["day_eat"], LULU_BASE + "Draw Lulu standing happily on a little wooden step-stool in a bright, warm sunlit home kitchen with a cozy stove, hanging pans, and shelves, cheerfully stirring a mixing bowl with a wooden spoon. Unmistakably conveys 'I am in the kitchen.'"),
    ("hs_bedroom", ["day_eat"], LULU_BASE + "Draw Lulu sitting happily cross-legged on her cozy sunlit bedroom bed with a soft patchwork quilt, fluffy pillows, a bedside lamp, and a cute plush toy as she smiles warmly. Unmistakably conveys 'I am in the bedroom.'"),
    ("hs_bathroom", ["day_eat"], LULU_BASE + "Draw Lulu smiling brightly inside a clean, sunlit pastel-tiled home bathroom with a cute white bathtub and rubber duck behind her, happily washing her hands with bubbly soap foam at the sink. Unmistakably conveys 'I am in the bathroom.'"),
    ("hs_garden", ["day_eat"], LULU_BASE + "Draw Lulu smiling joyfully outside in her sunny backyard garden beside her cozy house, holding a bright green watering can to water colorful blooming flowers along a stepping-stone path. Unmistakably conveys 'I am in the garden.'"),
    ("hs_living_room", ["day_eat"], LULU_BASE + "Draw Lulu relaxing happily on a big comfy soft sage-green sofa with colorful cushions in a warm sunlit living room with a cozy patterned rug, wooden bookshelf, and floor lamp. Unmistakably conveys 'I am in the living room.'"),
    ("hs_dining_room", ["day_eat"], LULU_BASE + "Draw Lulu sitting happily in a wooden chair at a warm sunlit dining room table neatly set with ceramic plates, cups, and a vase of fresh daisies in the center under a cozy pendant lamp. Unmistakably conveys 'I am in the dining room.'"),

    # ---------- A2-8: Breakfast Time ----------
    ("brk_milk", ["size_elephant_big"], STYLE_BASE + "A tall clear glass filled with fresh creamy white milk standing center-stage on a warm sunlit wooden breakfast table beside a small vintage glass milk pitcher and a cheerful checkered napkin. Unmistakably conveys 'milk'."),
    ("brk_bread", ["size_elephant_big"], STYLE_BASE + "Two warm golden-brown toasted slices of crusty breakfast bread arranged appetizingly on a cream ceramic plate with a little pat of butter and a cozy loaf basket softly behind on a sunny morning table. Unmistakably conveys 'bread'."),
    ("brk_eggs", ["size_elephant_big"], STYLE_BASE + "Two cheerful, freshly cooked sunny-side-up fried eggs with bright golden-orange yolks and crisp white edges served neatly on a sky-blue ceramic breakfast plate on a sunlit wooden table. Unmistakably conveys 'eggs'."),
    ("brk_juice", ["size_elephant_big"], STYLE_BASE + "A sparkling clear glass filled with vibrant freshly squeezed orange juice sitting on a sunny breakfast table beside two juicy halved oranges and fresh green leaves. Unmistakably conveys 'juice'."),
    ("brk_cereal", ["size_elephant_big"], STYLE_BASE + "A cozy pastel ceramic breakfast bowl brimming with crunchy golden round cereal O's splashed with fresh milk, topped with a few sweet blueberries and a shiny silver spoon resting inside. Unmistakably conveys 'cereal'."),
    ("brk_pancakes", ["size_elephant_big"], STYLE_BASE + "A delicious warm stack of four fluffy golden round pancakes on a white plate, drizzled with glossy amber maple syrup, topped with a melting pat of butter and fresh red strawberries. Unmistakably conveys 'pancakes'."),

    # ---------- A3-3: Little Bugs ----------
    ("bug_bee", ["size_elephant_big"], STYLE_BASE + "A cute, fuzzy yellow-and-black striped honeybee with translucent fluttering wings and a happy little smile hovering right beside a bright blooming sunflower in a sunlit garden. Unmistakably conveys 'The bee is in the garden.'"),
    ("bug_ant", ["size_elephant_big"], STYLE_BASE + "A cheerful, friendly little warm-brown ant with expressive eyes marching proudly along a sunny mossy garden pebble path while carrying a bright green leaf over its back. Unmistakably conveys 'The ant is in the garden.'"),
    ("bug_snail", ["size_elephant_big"], STYLE_BASE + "An adorable friendly little garden snail with a warm spiral swirly amber shell on its back and cute smiling eyes gliding peacefully along a sunlit stone beside clovers and daisies. Unmistakably conveys 'The snail is in the garden.'"),
    ("bug_spider", ["size_elephant_big"], STYLE_BASE + "A super cute, friendly tiny smiling dark-brown garden spider hanging gently in the center of a delicate sparkling dewdropped spiderweb spun between two sunlit leafy garden twigs. Unmistakably conveys 'The spider is in the garden.'"),
    ("bug_ladybug", ["size_elephant_big"], STYLE_BASE + "A charming glossy bright red ladybug dotted with crisp round black spots and a sweet smiling face resting prominently on a lush sunlit green garden leaf. Unmistakably conveys 'The ladybug is in the garden.'"),
    ("bug_butterfly", ["size_elephant_big"], STYLE_BASE + "A gorgeous colorful butterfly with big bright orange, golden, and sky-blue patterned wings fluttering gracefully above blooming pink and white garden daisies in warm sunshine. Unmistakably conveys 'The butterfly is in the garden.'"),

    # ---------- A3-4: In the Sea ----------
    ("sea_whale", ["size_whale_big"], STYLE_BASE + "A friendly, majestic smiling blue whale gliding joyfully through sparkling sunlit turquoise ocean water while spraying a cheerful fountain of water droplets from its blowhole. Unmistakably conveys 'The whale lives in the sea.'"),
    ("sea_shark", ["size_whale_big"], STYLE_BASE + "A cute, friendly smiling children's-book gray-blue shark with a prominent dorsal fin swimming gracefully through clear sunlit ocean water above colorful coral reefs (friendly, never scary). Unmistakably conveys 'The shark lives in the sea.'"),
    ("sea_crab", ["size_whale_big"], STYLE_BASE + "A cheerful bright red sea crab with two big rounded claws and cute smiling eyes scuttling sideways across a sunlit sandy ocean floor surrounded by swaying green sea plants and bubbles. Unmistakably conveys 'The crab lives in the sea.'"),
    ("sea_dolphin", ["size_whale_big"], STYLE_BASE + "A joyful, sleek silver-blue dolphin with a bright smile leaping gracefully in a sparkling arc out of sunlit turquoise ocean waves with shimmering splashes. Unmistakably conveys 'The dolphin lives in the sea.'"),
    ("sea_starfish", ["size_whale_big"], STYLE_BASE + "A vivid bright coral-orange five-armed starfish with tiny textured dots and a sweet gentle face resting prominently on a sunlit sandy seabed beside colorful coral and floating water bubbles. Unmistakably conveys 'The starfish lives in the sea.'"),
    ("sea_octopus", ["size_whale_big"], STYLE_BASE + "An adorable, friendly smiling plum-purple octopus gracefully curling and waving all eight spotted tentacles as it swims cheerfully through clear sunlit blue sea water with bubbles. Unmistakably conveys 'The octopus lives in the sea.'"),

    # ---------- A3-6: At the Beach (Lulu & Leo together!) ----------
    ("bch_dig", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo kneeling side by side on bright golden beach sand near gentle turquoise waves, smiling excitedly as they use colorful little plastic shovels to dig a fun hole in the sand beside a bucket. Unmistakably conveys 'We dig in the sand.'"),
    ("bch_swim", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo laughing joyfully as they swim and splash together in gentle, clear shallow blue ocean waves near the sunny beach, wearing cute colorful inflatable swim rings. Unmistakably conveys 'We swim in the sea.'"),
    ("bch_find", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo bending down with delighted smiles along the wet sandy shoreline where soft white foam rolls in, happily picking up pretty pink and cream spiral seashells into a little pail. Unmistakably conveys 'We find pretty shells.'"),
    ("bch_fly", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo running joyfully along a breezy sunlit sandy beach looking up with huge smiles as they hold strings flying a big bright colorful kite soaring high in the blue sky. Unmistakably conveys 'We fly a big kite.'"),
    ("bch_build", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo sitting proudly together on golden beach sand, happily patting the turrets of a charming detailed sandcastle they built with sand buckets, topped with a cute little red paper flag. Unmistakably conveys 'We build a sandcastle.'"),
    ("bch_play", ["day_eat", "feel_happy"], LULU_LEO_BASE + "Draw Lulu and Leo laughing joyfully on a sunny sandy beach with sparkling blue water behind them, tossing a big bright colorful striped inflatable beach ball back and forth through the air. Unmistakably conveys 'We play with a beach ball.'"),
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
            err_body = e.read().decode("utf-8", errors="replace")[:300]
            wait_s = min(60, 12 * attempt) if e.code in (429, 503) else 6 * attempt
            print(f"[http {e.code}] {key} attempt {attempt}, waiting {wait_s}s: {err_body}", flush=True)
            time.sleep(wait_s)
        except Exception as e:
            print(f"[err] {key} attempt {attempt}: {e}", flush=True)
            time.sleep(6 * attempt)

    print(f"[FAIL] {key}", flush=True)
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--only", default="", help="Comma-separated image keys to generate")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    os.makedirs(IMG_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)
    api_key = load_api_key()

    targets = SPECS
    if args.only:
        wanted = {s.strip() for s in args.only.split(",") if s.strip()}
        targets = [sp for sp in SPECS if sp[0] in wanted]
        if not targets:
            print(f"No specs matched --only={args.only}", flush=True)
            return 1

    print(f"Running {len(targets)} image specs with model={args.model}, workers={args.workers}", flush=True)
    failed = []
    lock = threading.Lock()

    def worker(spec):
        key, ref_keys, prompt = spec
        ok = generate_one(api_key, args.model, key, ref_keys, prompt, force=args.force)
        if not ok:
            with lock:
                failed.append(key)
        time.sleep(0.8)
        return ok

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(worker, sp) for sp in targets]
        for fut in as_completed(futs):
            fut.result()

    total_webp = len(glob.glob(os.path.join(IMG_DIR, "*.webp")))
    print(f"\nDone! Total webp in images/: {total_webp}, failed={failed}", flush=True)
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
