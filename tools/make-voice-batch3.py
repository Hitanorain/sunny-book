#!/usr/bin/env python3
"""
Batched Google Gemini 3.8 Flash TTS generator for SunnyBook Batch 3 (10 NEW RAZ Level A units).
- Never re-synthesizes any existing MP3 clips (including kw_swim / kw_fly).
- Uses natural, lively, upbeat kid-friendly pace (Leda for EN, voice_z9z7f74wfxnd for ZH).
- Keeps strict anti-drift guardrails: verbatim prompt + PCM RMS valley detection + anomaly check
  + automatic half-split fallback.
- Respects 10 RPM strictly (--delay 6.6s between API calls).
"""
import argparse
import array
import base64
import io
import json
import math
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "audio")
BATCH_CACHE_DIR = os.path.join(ROOT, "tools", "_tts_batches")

API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
DEFAULT_MODEL = "gemini-3.8-flash-tts"

VOICE_EN = "Leda"
VOICE_ZH = "voice_z9z7f74wfxnd"

STYLE_EN_STORY = (
    "Warm, lively, cheerful native American children's picture-book storyteller speaking at a "
    "natural, upbeat kid-friendly pace (clear and crisp, slightly gentler than adult speed, "
    "brisk and natural rather than slow). Read ONLY the exact sentences verbatim with a long "
    "silent pause between sentences; do NOT add any extra sighs, yawns, hums, gasps, or filler sounds."
)
STYLE_EN_KW = (
    "Bright, clear, friendly native American children's reading teacher pronouncing single "
    "vocabulary words crisply at a natural pace, leaving a long silent pause after each word. "
    "Read ONLY the exact words verbatim; do NOT add any extra sighs, hums, or filler sounds."
)
STYLE_EN_QUIZ = (
    "Warm, playful, curious native American children's storyteller asking fun picture-book quiz "
    "questions at a natural, lively kid-friendly pace, leaving a long silent pause after each question. "
    "Read ONLY the exact questions verbatim; do NOT add any extra sighs, hums, or filler sounds."
)
STYLE_ZH_STORY = (
    "温柔亲切、自然轻快、咬字清晰的绘本姐姐语气，用小朋友平时习惯的自然正常语速朗读中文句子，"
    "不要刻意拖慢，只逐字朗读给定句子，不要添加任何多余叹气、语气词或拟声，每读完一句都停顿较长时间。"
)

BATCHES = [
    # ---------- 10 EN Book Sentence Batches (60 clips) ----------
    ("en_b3_body", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_body_eyes", "Look at my eyes."),
        ("en_body_ears", "Look at my ears."),
        ("en_body_nose", "Look at my nose."),
        ("en_body_mouth", "Look at my mouth."),
        ("en_body_hands", "Look at my hands."),
        ("en_body_feet", "Look at my feet."),
    ]),
    ("en_b3_toys", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_toy_ball", "I have a ball."),
        ("en_toy_kite", "I have a kite."),
        ("en_toy_doll", "I have a doll."),
        ("en_toy_drum", "I have a drum."),
        ("en_toy_robot", "I have a robot."),
        ("en_toy_teddy", "I have a teddy bear."),
    ]),
    ("en_b3_classroom", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_cls_book", "Here is my book."),
        ("en_cls_ruler", "Here is my ruler."),
        ("en_cls_pencil", "Here is my pencil."),
        ("en_cls_crayon", "Here is my crayon."),
        ("en_cls_eraser", "Here is my eraser."),
        ("en_cls_backpack", "Here is my backpack."),
    ]),
    ("en_b3_hot_cold", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_hc_soup_hot", "The soup is hot."),
        ("en_hc_ice_cold", "The ice is cold."),
        ("en_hc_tea_hot", "The tea is hot."),
        ("en_hc_snow_cold", "The snow is cold."),
        ("en_hc_blanket_warm", "The blanket is warm."),
        ("en_hc_juice_cool", "The juice is cool."),
    ]),
    ("en_b3_shapes", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_shp_circle", "The clock is a circle."),
        ("en_shp_square", "The window is a square."),
        ("en_shp_star", "The cookie is a star."),
        ("en_shp_heart", "The balloon is a heart."),
        ("en_shp_triangle", "The tent is a triangle."),
        ("en_shp_rectangle", "The door is a rectangle."),
    ]),
    ("en_b3_house", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_hs_kitchen", "I am in the kitchen."),
        ("en_hs_bedroom", "I am in the bedroom."),
        ("en_hs_bathroom", "I am in the bathroom."),
        ("en_hs_garden", "I am in the garden."),
        ("en_hs_living_room", "I am in the living room."),
        ("en_hs_dining_room", "I am in the dining room."),
    ]),
    ("en_b3_breakfast", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_brk_milk", "I want some milk, please."),
        ("en_brk_bread", "I want some bread, please."),
        ("en_brk_eggs", "I want some eggs, please."),
        ("en_brk_juice", "I want some juice, please."),
        ("en_brk_cereal", "I want some cereal, please."),
        ("en_brk_pancakes", "I want some pancakes, please."),
    ]),
    ("en_b3_bugs", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_bug_bee", "The bee is in the garden."),
        ("en_bug_ant", "The ant is in the garden."),
        ("en_bug_snail", "The snail is in the garden."),
        ("en_bug_spider", "The spider is in the garden."),
        ("en_bug_ladybug", "The ladybug is in the garden."),
        ("en_bug_butterfly", "The butterfly is in the garden."),
    ]),
    ("en_b3_sea", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_sea_whale", "The whale lives in the sea."),
        ("en_sea_shark", "The shark lives in the sea."),
        ("en_sea_crab", "The crab lives in the sea."),
        ("en_sea_dolphin", "The dolphin lives in the sea."),
        ("en_sea_starfish", "The starfish lives in the sea."),
        ("en_sea_octopus", "The octopus lives in the sea."),
    ]),
    ("en_b3_beach", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_bch_dig", "We dig in the sand."),
        ("en_bch_swim", "We swim in the sea."),
        ("en_bch_find", "We find pretty shells."),
        ("en_bch_fly", "We fly a big kite."),
        ("en_bch_build", "We build a sandcastle."),
        ("en_bch_play", "We play with a beach ball."),
    ]),

    # ---------- 8 EN Keyword Batches (56 new keywords; kw_swim & kw_fly already exist) ----------
    ("en_b3_kw1", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_eyes", "eyes."),
        ("kw_ears", "ears."),
        ("kw_nose", "nose."),
        ("kw_mouth", "mouth."),
        ("kw_hands", "hands."),
        ("kw_feet", "feet."),
        ("kw_ball", "ball."),
    ]),
    ("en_b3_kw2", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_kite", "kite."),
        ("kw_doll", "doll."),
        ("kw_drum", "drum."),
        ("kw_robot", "robot."),
        ("kw_teddy_bear", "teddy bear."),
        ("kw_book", "book."),
        ("kw_ruler", "ruler."),
    ]),
    ("en_b3_kw3", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_pencil", "pencil."),
        ("kw_crayon", "crayon."),
        ("kw_eraser", "eraser."),
        ("kw_backpack", "backpack."),
        ("kw_hot", "hot."),
        ("kw_cold", "cold."),
        ("kw_warm", "warm."),
    ]),
    ("en_b3_kw4", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_cool", "cool."),
        ("kw_circle", "circle."),
        ("kw_square", "square."),
        ("kw_star", "star."),
        ("kw_heart", "heart."),
        ("kw_triangle", "triangle."),
        ("kw_rectangle", "rectangle."),
    ]),
    ("en_b3_kw5", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_kitchen", "kitchen."),
        ("kw_bedroom", "bedroom."),
        ("kw_bathroom", "bathroom."),
        ("kw_garden", "garden."),
        ("kw_living_room", "living room."),
        ("kw_dining_room", "dining room."),
        ("kw_milk", "milk."),
    ]),
    ("en_b3_kw6", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_bread", "bread."),
        ("kw_eggs", "eggs."),
        ("kw_juice", "juice."),
        ("kw_cereal", "cereal."),
        ("kw_pancakes", "pancakes."),
        ("kw_bee", "bee."),
        ("kw_ant", "ant."),
    ]),
    ("en_b3_kw7", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_snail", "snail."),
        ("kw_spider", "spider."),
        ("kw_ladybug", "ladybug."),
        ("kw_butterfly", "butterfly."),
        ("kw_whale", "whale."),
        ("kw_shark", "shark."),
        ("kw_crab", "crab."),
    ]),
    ("en_b3_kw8", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_dolphin", "dolphin."),
        ("kw_starfish", "starfish."),
        ("kw_octopus", "octopus."),
        ("kw_dig", "dig."),
        ("kw_find", "find."),
        ("kw_build", "build."),
        ("kw_play", "play."),
    ]),

    # ---------- 10 EN Quiz Batches (50 clips) ----------
    ("en_b3_q_body", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_body_1", "What do you use to see a rainbow?"),
        ("en_q_body_2", "What do you use to hear a bird sing?"),
        ("en_q_body_3", "What do you use to smell a sweet flower?"),
        ("en_q_body_4", "What do you use to clap and wave hello?"),
        ("en_q_body_5", "What do you use to jump and run in the grass?"),
    ]),
    ("en_b3_q_toys", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_toy_1", "Which toy can fly high in the windy sky?"),
        ("en_q_toy_2", "Which toy makes a loud boom-boom sound when you tap it?"),
        ("en_q_toy_3", "Which fluffy brown toy bear is great to hug at bedtime?"),
        ("en_q_toy_4", "Which round toy can you bounce and kick outside?"),
        ("en_q_toy_5", "Which shiny toy has buttons and walks like a machine?"),
    ]),
    ("en_b3_q_classroom", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_cls_1", "What do you use to write your name on paper?"),
        ("en_q_cls_2", "What do you use to color a bright rainbow picture?"),
        ("en_q_cls_3", "What do you use to rub away a pencil mistake?"),
        ("en_q_cls_4", "What do you use to measure how long a line is?"),
        ("en_q_cls_5", "What do you wear on your back to carry your school things?"),
    ]),
    ("en_b3_q_hot_cold", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_hc_1", "Which hot food do you eat from a bowl with a spoon?"),
        ("en_q_hc_2", "Which cold white thing falls from the sky in winter?"),
        ("en_q_hc_3", "Which hot drink is steaming in a cozy teacup?"),
        ("en_q_hc_4", "Which frozen cubes are very cold?"),
        ("en_q_hc_5", "Which soft thing keeps you warm on the sofa?"),
    ]),
    ("en_b3_q_shapes", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_shp_1", "Which shape is round like a clock with no corners?"),
        ("en_q_shp_2", "Which shape has four equal sides like a window?"),
        ("en_q_shp_3", "Which shape has three sides like a camping tent?"),
        ("en_q_shp_4", "Which shape has two long sides and two short sides like a door?"),
        ("en_q_shp_5", "Which picture shows a yummy cookie shaped like a star?"),
    ]),
    ("en_b3_q_house", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_hs_1", "Which room has a cozy bed where you sleep at night?"),
        ("en_q_hs_2", "Which room has a stove where we cook yummy meals?"),
        ("en_q_hs_3", "Which room has a sink and a bathtub to wash up?"),
        ("en_q_hs_4", "Which room has a big comfy sofa where the family relaxes together?"),
        ("en_q_hs_5", "Where outside the house do pretty flowers grow in the sun?"),
    ]),
    ("en_b3_q_breakfast", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_brk_1", "Which white drink comes from cows and makes you strong?"),
        ("en_q_brk_2", "Which sweet drink is squeezed from fresh oranges?"),
        ("en_q_brk_3", "Which warm, fluffy round breakfast comes in a stack with syrup?"),
        ("en_q_brk_4", "Which crunchy breakfast do you eat in a bowl with a spoon?"),
        ("en_q_brk_5", "Which breakfast food is toasted into golden slices?"),
    ]),
    ("en_b3_q_bugs", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_bug_1", "Which yellow-and-black bug buzzes around flowers and makes honey?"),
        ("en_q_bug_2", "Which red bug has little black spots on its back?"),
        ("en_q_bug_3", "Which slow little bug carries a swirly shell on its back?"),
        ("en_q_bug_4", "Which bug has big colorful wings and flutters over flowers?"),
        ("en_q_bug_5", "Which little bug weaves a shiny web between the twigs?"),
    ]),
    ("en_b3_q_sea", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_sea_1", "Which sea animal has eight long arms?"),
        ("en_q_sea_2", "Which red sea animal has two claws and walks sideways?"),
        ("en_q_sea_3", "Which friendly sea animal loves to leap out of the waves?"),
        ("en_q_sea_4", "Which sea animal has five arms and looks like a star?"),
        ("en_q_sea_5", "Which huge sea animal sprays water from its back?"),
    ]),
    ("en_b3_q_beach", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_bch_1", "What do Lulu and Leo build out of wet sand with buckets?"),
        ("en_q_bch_2", "What do Lulu and Leo do with little shovels in the sand?"),
        ("en_q_bch_3", "What do Lulu and Leo find along the sandy shore?"),
        ("en_q_bch_4", "What do Lulu and Leo fly high in the beach breeze?"),
        ("en_q_bch_5", "What do Lulu and Leo do in the cool blue waves?"),
    ]),

    # ---------- 10 ZH Book Sentence Batches (60 clips) ----------
    ("zh_b3_body", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_body_eyes", "看我的眼睛。"),
        ("zh_body_ears", "看我的耳朵。"),
        ("zh_body_nose", "看我的鼻子。"),
        ("zh_body_mouth", "看我的嘴巴。"),
        ("zh_body_hands", "看我的双手。"),
        ("zh_body_feet", "看我的双脚。"),
    ]),
    ("zh_b3_toys", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_toy_ball", "我有一个球。"),
        ("zh_toy_kite", "我有一个风筝。"),
        ("zh_toy_doll", "我有一个布娃娃。"),
        ("zh_toy_drum", "我有一面鼓。"),
        ("zh_toy_robot", "我有一个机器人。"),
        ("zh_toy_teddy", "我有一只泰迪熊。"),
    ]),
    ("zh_b3_classroom", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_cls_book", "这是我的书。"),
        ("zh_cls_ruler", "这是我的尺子。"),
        ("zh_cls_pencil", "这是我的铅笔。"),
        ("zh_cls_crayon", "这是我的蜡笔。"),
        ("zh_cls_eraser", "这是我的橡皮。"),
        ("zh_cls_backpack", "这是我的书包。"),
    ]),
    ("zh_b3_hot_cold", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_hc_soup_hot", "汤很烫。"),
        ("zh_hc_ice_cold", "冰块很冷。"),
        ("zh_hc_tea_hot", "茶很烫。"),
        ("zh_hc_snow_cold", "雪很冷。"),
        ("zh_hc_blanket_warm", "毯子暖暖的。"),
        ("zh_hc_juice_cool", "果汁凉凉的。"),
    ]),
    ("zh_b3_shapes", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_shp_circle", "时钟是圆形的。"),
        ("zh_shp_square", "窗户是正方形的。"),
        ("zh_shp_star", "饼干是星形的。"),
        ("zh_shp_heart", "气球是心形的。"),
        ("zh_shp_triangle", "帐篷是三角形的。"),
        ("zh_shp_rectangle", "门是长方形的。"),
    ]),
    ("zh_b3_house", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_hs_kitchen", "我在厨房里。"),
        ("zh_hs_bedroom", "我在卧室里。"),
        ("zh_hs_bathroom", "我在浴室里。"),
        ("zh_hs_garden", "我在花园里。"),
        ("zh_hs_living_room", "我在客厅里。"),
        ("zh_hs_dining_room", "我在餐厅里。"),
    ]),
    ("zh_b3_breakfast", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_brk_milk", "请给我一些牛奶。"),
        ("zh_brk_bread", "请给我一些面包。"),
        ("zh_brk_eggs", "请给我一些鸡蛋。"),
        ("zh_brk_juice", "请给我一些果汁。"),
        ("zh_brk_cereal", "请给我一些麦片。"),
        ("zh_brk_pancakes", "请给我一些松饼。"),
    ]),
    ("zh_b3_bugs", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_bug_bee", "小蜜蜂在花园里。"),
        ("zh_bug_ant", "小蚂蚁在花园里。"),
        ("zh_bug_snail", "蜗牛在花园里。"),
        ("zh_bug_spider", "蜘蛛在花园里。"),
        ("zh_bug_ladybug", "瓢虫在花园里。"),
        ("zh_bug_butterfly", "蝴蝶在花园里。"),
    ]),
    ("zh_b3_sea", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_sea_whale", "鲸鱼住在海里。"),
        ("zh_sea_shark", "鲨鱼住在海里。"),
        ("zh_sea_crab", "螃蟹住在海里。"),
        ("zh_sea_dolphin", "海豚住在海里。"),
        ("zh_sea_starfish", "海星住在海里。"),
        ("zh_sea_octopus", "章鱼住在海里。"),
    ]),
    ("zh_b3_beach", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_bch_dig", "我们在沙子里挖洞。"),
        ("zh_bch_swim", "我们在海里游泳。"),
        ("zh_bch_find", "我们捡漂亮的贝壳。"),
        ("zh_bch_fly", "我们放一个大风筝。"),
        ("zh_bch_build", "我们堆沙堡。"),
        ("zh_bch_play", "我们玩沙滩球。"),
    ]),
]


def load_api_key(key_file: str) -> str:
    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    with open(key_file, "r", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if s:
                return s
    raise RuntimeError(f"Empty key file: {key_file}")


def synthesize_batch_wav(api_key: str, model: str, voice: str, items: list, style: str) -> bytes:
    transcript = "\n\n<long pause> <long pause>\n\n".join(text for _, text in items)
    payload = {
        "model": model,
        "input": [{
            "type": "user_input",
            "content": [{
                "type": "text",
                "text": transcript,
                "annotations": [{
                    "type": "speech_metadata",
                    "style": style,
                }],
            }],
        }],
        "response_format": {"type": "audio"},
        "generation_config": {
            "speech_config": [{"voice": voice}],
        },
    }
    req = urllib.request.Request(
        API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    for step in data.get("steps", []):
        for part in step.get("content", []):
            if part.get("type") == "audio" and part.get("data"):
                return base64.b64decode(part["data"])
    if data.get("output_audio", {}).get("data"):
        return base64.b64decode(data["output_audio"]["data"])
    raise RuntimeError(f"No audio data in response: {list(data.keys())}")


def split_wav_into_n_segments(wav_bytes: bytes, n_items: int, min_seg_s: float = 0.20):
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())

    if sw != 2:
        raise RuntimeError(f"Expected 16-bit PCM WAV, got sampwidth={sw}")

    samples = array.array("h")
    samples.frombytes(raw)
    if nch > 1:
        samples = samples[::nch]

    total_samples = len(samples)
    total_dur = total_samples / sr
    if n_items == 1:
        return [(0.0, total_dur)], total_dur, []

    frame_ms = 10
    frame_len = int(sr * frame_ms / 1000)
    n_frames = total_samples // frame_len

    rms = []
    peak_rms = 1.0
    for i in range(n_frames):
        chunk = samples[i * frame_len : (i + 1) * frame_len]
        s2 = 0.0
        for v in chunk:
            s2 += v * v
        val = math.sqrt(s2 / frame_len)
        rms.append(val)
        if val > peak_rms:
            peak_rms = val

    thresh = max(180.0, peak_rms * 0.025)
    is_silent = [r < thresh for r in rms]

    speech_frames = [i for i, sil in enumerate(is_silent) if not sil]
    if not speech_frames:
        raise RuntimeError("Audio is completely silent!")
    first_speech = speech_frames[0]
    last_speech = speech_frames[-1]

    gaps = []
    i = first_speech
    while i <= last_speech:
        if is_silent[i]:
            j = i
            while j <= last_speech and is_silent[j]:
                j += 1
            dur_s = (j - i) * frame_ms / 1000.0
            gaps.append((dur_s, i, j))
            i = j
        else:
            i += 1

    gaps_sorted = sorted(gaps, key=lambda g: g[0], reverse=True)
    chosen = []
    for g in gaps_sorted:
        if len(chosen) == n_items - 1:
            break
        if g[0] < 0.22:
            break
        trial = sorted(chosen + [g], key=lambda x: x[1])
        ok = True
        prev_start = first_speech
        for _, gs, ge in trial:
            if (gs - prev_start) * frame_ms / 1000.0 < min_seg_s:
                ok = False
                break
            prev_start = ge
        if ok and (last_speech - prev_start) * frame_ms / 1000.0 < min_seg_s:
            ok = False
        if ok:
            chosen.append(g)

    if len(chosen) != n_items - 1:
        top_info = [(round(g[0], 2), round(g[1] * 0.01, 2)) for g in gaps_sorted[:12]]
        raise RuntimeError(f"Expected {n_items - 1} gaps, found {len(chosen)}. Top: {top_info}")

    chosen.sort(key=lambda g: g[1])
    pad_s = 0.075
    segments = []
    seg_start_f = first_speech
    for _, gs, ge in chosen:
        s0 = max(0.0, seg_start_f * frame_ms / 1000.0 - pad_s)
        s1 = min(total_dur, gs * frame_ms / 1000.0 + pad_s)
        segments.append((s0, s1))
        seg_start_f = ge
    s0 = max(0.0, seg_start_f * frame_ms / 1000.0 - pad_s)
    s1 = min(total_dur, (last_speech + 1) * frame_ms / 1000.0 + pad_s)
    segments.append((s0, s1))

    # Guard against expressive sighs/hums causing an off-by-one merge/shift
    durs = [b - a for a, b in segments]
    med = sorted(durs)[len(durs) // 2]
    extra_gaps = [g for g in gaps if g[0] >= 0.45]
    if len(extra_gaps) > n_items - 1 and any(d > med * 1.85 or d < med * 0.45 for d in durs):
        raise RuntimeError(
            f"Split anomaly detected: {len(extra_gaps)} gaps>=0.45s for {n_items} items, "
            f"durations={[round(d, 2) for d in durs]} (median={med:.2f}s)"
        )

    return segments, total_dur, [round(g[0], 2) for g in chosen]


def extract_segment_mp3(wav_path: str, start_s: float, end_s: float, out_mp3: str) -> None:
    dur = max(0.15, end_s - start_s)
    fade_out_start = max(0.0, dur - 0.025)
    af = f"afade=t=in:st=0:d=0.015,afade=t=out:st={fade_out_start:.3f}:d=0.025"
    tmp_path = out_mp3 + ".tmp.mp3"
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-ss", f"{start_s:.3f}", "-t", f"{dur:.3f}",
            "-i", wav_path,
            "-af", af,
            "-codec:a", "libmp3lame", "-b:a", "64k", "-ar", "24000", "-ac", "1",
            tmp_path,
        ],
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg slice failed: {proc.stderr.decode('utf-8', errors='replace')}")
    os.replace(tmp_path, out_mp3)


def write_manifest() -> int:
    keys = sorted(os.path.splitext(f)[0] for f in os.listdir(AUDIO_DIR) if f.endswith(".mp3"))
    manifest_path = os.path.join(AUDIO_DIR, "manifest.js")
    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write("window.AUDIO_MANIFEST = new Set(")
        json.dump(keys, f, ensure_ascii=False)
        f.write(");\n")
    return len(keys)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--key-file", default=os.path.join(os.path.expanduser("~"), ".secrets", "gemini-key.txt"))
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--delay", type=float, default=6.6, help="Seconds between API calls (strictly < 10 RPM)")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(BATCH_CACHE_DIR, exist_ok=True)
    api_key = load_api_key(args.key_file)

    api_calls = 0
    total_clips = 0
    failed_batches = []
    last_api_ts = 0.0

    def process_batch(batch_id, lang, voice, style, items):
        nonlocal api_calls, total_clips, last_api_ts
        all_exist = all(os.path.exists(os.path.join(AUDIO_DIR, f"{k}.mp3")) for k, _ in items)
        if all_exist and not args.force:
            print(f"[skip] {batch_id} ({len(items)} clips exist)", flush=True)
            total_clips += len(items)
            return True

        wav_path = os.path.join(BATCH_CACHE_DIR, f"{batch_id}.wav")
        wav_bytes = None
        if os.path.exists(wav_path) and not args.force:
            with open(wav_path, "rb") as f:
                wav_bytes = f.read()
        else:
            now = time.time()
            if last_api_ts > 0 and now - last_api_ts < args.delay:
                time.sleep(args.delay - (now - last_api_ts))
            for attempt in range(1, 6):
                try:
                    print(f"[api #{api_calls + 1}] {batch_id} ({lang}, {len(items)} items)...", flush=True)
                    last_api_ts = time.time()
                    wav_bytes = synthesize_batch_wav(api_key, args.model, voice, items, style)
                    api_calls += 1
                    with open(wav_path, "wb") as f:
                        f.write(wav_bytes)
                    break
                except urllib.error.HTTPError as e:
                    body = e.read().decode("utf-8", errors="replace")[:260]
                    wait_s = min(65, 16 * attempt) if e.code == 429 else 6 * attempt
                    print(f"  [http {e.code}] {batch_id} attempt {attempt}, wait {wait_s}s: {body}", flush=True)
                    time.sleep(wait_s)
                except Exception as e:
                    print(f"  [err] {batch_id} attempt {attempt}: {e}", flush=True)
                    time.sleep(6 * attempt)

        if not wav_bytes:
            return False

        try:
            segments, total_dur, gap_durs = split_wav_into_n_segments(wav_bytes, len(items))
            durs = [round(b - a, 2) for a, b in segments]
            print(f"  [split] {batch_id}: {total_dur:.2f}s -> {len(items)} clips, durs={durs}, gaps={gap_durs}", flush=True)
            for (clip_key, _), (s0, s1) in zip(items, segments):
                extract_segment_mp3(wav_path, s0, s1, os.path.join(AUDIO_DIR, f"{clip_key}.mp3"))
                total_clips += 1
            return True
        except Exception as e:
            print(f"  [split-warn] {batch_id}: {e}", flush=True)
            if len(items) > 2:
                mid = len(items) // 2
                print(f"  [fallback] Splitting {batch_id} into two halves ({mid} + {len(items) - mid})...", flush=True)
                ok1 = process_batch(batch_id + "_a", lang, voice, style, items[:mid])
                ok2 = process_batch(batch_id + "_b", lang, voice, style, items[mid:])
                return ok1 and ok2
            return False

    for batch_id, lang, voice, style, items in BATCHES:
        if not process_batch(batch_id, lang, voice, style, items):
            failed_batches.append(batch_id)

    n_manifest = write_manifest()
    print(f"\nTTS Batch 3 Done! API calls={api_calls}, clips={total_clips}, manifest={n_manifest}, failed={failed_batches}", flush=True)
    return 0 if not failed_batches else 1


if __name__ == "__main__":
    sys.exit(main())
