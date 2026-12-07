#!/usr/bin/env python3
"""
Batched Google Gemini 3.8 Flash TTS generator for the 10 NEW SunnyBook RAZ Level A units.
- Never re-synthesizes any existing MP3 clips from the first 3 demo books.
- Uses natural, lively, upbeat kid-friendly pace (faster and more natural than initial demo,
  while leaving slow playback to the UI's turtle button).
- Batches 5-8 items per API call separated by `<long pause> <long pause>` and splits via
  precision PCM RMS valley detection + ffmpeg 64kbps mono MP3 encoding.
- Automatically falls back to splitting a batch in half if silence detection ever sees an anomaly.
- Respects 10 RPM strictly (--delay 6.8s between API calls).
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
    "vocabulary words crisply at a natural pace, leaving a long silent pause after each word."
)
STYLE_EN_QUIZ = (
    "Warm, playful, curious native American children's storyteller asking fun picture-book quiz "
    "questions at a natural, lively kid-friendly pace, leaving a long silent pause after each question."
)
STYLE_ZH_STORY = (
    "温柔亲切、自然轻快、咬字清晰的绘本姐姐语气，用小朋友平时习惯的自然正常语速朗读中文句子，"
    "不要刻意拖慢，每读完一句都停顿较长时间。"
)

BATCHES = [
    # ---------- 10 EN Book Sentence Batches ----------
    ("en_u01_colors", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_col_apple_red", "The apple is red."),
        ("en_col_sun_yellow", "The sun is yellow."),
        ("en_col_frog_green", "The frog is green."),
        ("en_col_sea_blue", "The sea is blue."),
        ("en_col_flower_pink", "The flower is pink."),
        ("en_col_bear_brown", "The bear is brown."),
    ]),
    ("en_u02_count", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_cnt_one_sun", "I see one sun."),
        ("en_cnt_two_cats", "I see two cats."),
        ("en_cnt_three_dogs", "I see three dogs."),
        ("en_cnt_four_birds", "I see four birds."),
        ("en_cnt_five_apples", "I see five apples."),
        ("en_cnt_six_stars", "I see six stars."),
    ]),
    ("en_u03_family", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_fam_mom", "This is my mom."),
        ("en_fam_dad", "This is my dad."),
        ("en_fam_sister", "This is my sister."),
        ("en_fam_brother", "This is my brother."),
        ("en_fam_grandma", "This is my grandma."),
        ("en_fam_baby", "This is my baby sister."),
    ]),
    ("en_u05_fruit", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_frt_apples", "I like apples."),
        ("en_frt_bananas", "I like bananas."),
        ("en_frt_grapes", "I like grapes."),
        ("en_frt_oranges", "I like oranges."),
        ("en_frt_strawberries", "I like strawberries."),
        ("en_frt_watermelon", "I like watermelon."),
    ]),
    ("en_u06_feelings", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_feel_happy", "I am happy."),
        ("en_feel_sad", "I am sad."),
        ("en_feel_angry", "I am angry."),
        ("en_feel_scared", "I am scared."),
        ("en_feel_sleepy", "I am sleepy."),
        ("en_feel_surprised", "I am surprised."),
    ]),
    ("en_u07_animals", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_ani_bird_fly", "A bird can fly."),
        ("en_ani_fish_swim", "A fish can swim."),
        ("en_ani_frog_jump", "A frog can jump."),
        ("en_ani_horse_run", "A horse can run."),
        ("en_ani_monkey_climb", "A monkey can climb."),
        ("en_ani_rabbit_hop", "A rabbit can hop."),
    ]),
    ("en_u08_farm", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_frm_cow_moo", "The cow says moo."),
        ("en_frm_pig_oink", "The pig says oink."),
        ("en_frm_duck_quack", "The duck says quack."),
        ("en_frm_sheep_baa", "The sheep says baa."),
        ("en_frm_dog_woof", "The dog says woof."),
        ("en_frm_hen_cluck", "The hen says cluck."),
    ]),
    ("en_u09_weather", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_wth_sunny", "It is sunny today."),
        ("en_wth_rainy", "It is rainy today."),
        ("en_wth_windy", "It is windy today."),
        ("en_wth_snowy", "It is snowy today."),
        ("en_wth_cloudy", "It is cloudy today."),
        ("en_wth_rainbow", "Look at the rainbow!"),
    ]),
    ("en_u10_vehicles", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_veh_car", "Here comes the car."),
        ("en_veh_bus", "Here comes the bus."),
        ("en_veh_train", "Here comes the train."),
        ("en_veh_plane", "Here comes the plane."),
        ("en_veh_boat", "Here comes the boat."),
        ("en_veh_firetruck", "Here comes the fire truck."),
    ]),
    ("en_u12_clothes", "en", VOICE_EN, STYLE_EN_STORY, [
        ("en_clo_socks", "I put on my socks."),
        ("en_clo_shoes", "I put on my shoes."),
        ("en_clo_hat", "I put on my hat."),
        ("en_clo_coat", "I put on my coat."),
        ("en_clo_boots", "I put on my boots."),
        ("en_clo_scarf", "I put on my scarf."),
    ]),

    # ---------- 8 EN Keyword Batches (60 new single words) ----------
    ("en_kw_b1", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_red", "red."),
        ("kw_yellow", "yellow."),
        ("kw_green", "green."),
        ("kw_blue", "blue."),
        ("kw_pink", "pink."),
        ("kw_brown", "brown."),
        ("kw_one", "one."),
        ("kw_two", "two."),
    ]),
    ("en_kw_b2", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_three", "three."),
        ("kw_four", "four."),
        ("kw_five", "five."),
        ("kw_six", "six."),
        ("kw_mom", "mom."),
        ("kw_dad", "dad."),
        ("kw_sister", "sister."),
        ("kw_brother", "brother."),
    ]),
    ("en_kw_b3", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_grandma", "grandma."),
        ("kw_baby_sister", "baby sister."),
        ("kw_apples", "apples."),
        ("kw_bananas", "bananas."),
        ("kw_grapes", "grapes."),
        ("kw_oranges", "oranges."),
        ("kw_strawberries", "strawberries."),
        ("kw_watermelon", "watermelon."),
    ]),
    ("en_kw_b4", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_happy", "happy."),
        ("kw_sad", "sad."),
        ("kw_angry", "angry."),
        ("kw_scared", "scared."),
        ("kw_sleepy", "sleepy."),
        ("kw_surprised", "surprised."),
        ("kw_fly", "fly."),
        ("kw_swim", "swim."),
    ]),
    ("en_kw_b5", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_jump", "jump."),
        ("kw_run", "run."),
        ("kw_climb", "climb."),
        ("kw_hop", "hop."),
        ("kw_moo", "moo."),
        ("kw_oink", "oink."),
        ("kw_quack", "quack."),
        ("kw_baa", "baa."),
    ]),
    ("en_kw_b6", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_woof", "woof."),
        ("kw_cluck", "cluck."),
        ("kw_sunny", "sunny."),
        ("kw_rainy", "rainy."),
        ("kw_windy", "windy."),
        ("kw_snowy", "snowy."),
        ("kw_cloudy", "cloudy."),
        ("kw_rainbow", "rainbow."),
    ]),
    ("en_kw_b7", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_car", "car."),
        ("kw_bus", "bus."),
        ("kw_train", "train."),
        ("kw_plane", "plane."),
        ("kw_boat", "boat."),
        ("kw_fire_truck", "fire truck."),
    ]),
    ("en_kw_b8", "en", VOICE_EN, STYLE_EN_KW, [
        ("kw_socks", "socks."),
        ("kw_shoes", "shoes."),
        ("kw_hat", "hat."),
        ("kw_coat", "coat."),
        ("kw_boots", "boots."),
        ("kw_scarf", "scarf."),
    ]),

    # ---------- 10 EN Quiz Batches ----------
    ("en_q_u01_colors", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_col_1", "Which picture shows something red you can eat?"),
        ("en_q_col_2", "What is yellow and shines in the sky?"),
        ("en_q_col_3", "Which green animal sits on a leaf in the pond?"),
        ("en_q_col_4", "Which picture shows the blue sea?"),
        ("en_q_col_5", "Which picture shows a brown animal in the forest?"),
    ]),
    ("en_q_u02_count", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_cnt_1", "Which picture has three happy dogs?"),
        ("en_q_cnt_2", "Which picture has five red apples?"),
        ("en_q_cnt_3", "Count the birds! Which picture shows four birds?"),
        ("en_q_cnt_4", "Which picture shows six stars at night?"),
        ("en_q_cnt_5", "Which picture shows two little cats playing?"),
    ]),
    ("en_q_u03_family", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_fam_1", "Who is baking yummy cookies in the kitchen?"),
        ("en_q_fam_2", "Who is the youngest and playing with blocks?"),
        ("en_q_fam_3", "Who is knitting a warm scarf in the chair?"),
        ("en_q_fam_4", "Who is holding a soccer ball outside?"),
        ("en_q_fam_5", "Who is watering the pretty flowers by the window?"),
    ]),
    ("en_q_u05_fruit", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_frt_1", "Which fruit is long and yellow?"),
        ("en_q_frt_2", "Which fruit is green outside and red inside?"),
        ("en_q_frt_3", "Which purple fruit grows in a little bunch?"),
        ("en_q_frt_4", "Which fruit is small, red, and sweet in a basket?"),
        ("en_q_frt_5", "Which round fruit makes sweet orange juice?"),
    ]),
    ("en_q_u06_feelings", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_feel_1", "How does Leo feel when he drops his ice cream?"),
        ("en_q_feel_2", "How does Leo feel at bedtime when he yawns?"),
        ("en_q_feel_3", "How does Leo feel when a cute puppy pops out of a gift box?"),
        ("en_q_feel_4", "How does Leo feel when he sees a big shadow on the wall?"),
        ("en_q_feel_5", "How does Leo feel jumping with bright balloons?"),
    ]),
    ("en_q_u07_animals", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_ani_1", "Which animal can fly high in the sky?"),
        ("en_q_ani_2", "Which animal can swim under the water?"),
        ("en_q_ani_3", "Which animal can climb up a tall tree?"),
        ("en_q_ani_4", "Which animal has long ears and can hop in the grass?"),
        ("en_q_ani_5", "Which green animal can jump from leaf to leaf?"),
    ]),
    ("en_q_u08_farm", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_frm_1", "Which farm animal says moo and gives us milk?"),
        ("en_q_frm_2", "Which animal swims on the pond and says quack?"),
        ("en_q_frm_3", "Which fluffy white animal says baa?"),
        ("en_q_frm_4", "Which farm animal lays eggs and says cluck?"),
        ("en_q_frm_5", "Which pink farm animal says oink?"),
    ]),
    ("en_q_u09_weather", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_wth_1", "Which picture shows a day when you need an umbrella?"),
        ("en_q_wth_2", "Which picture shows a good day to fly a kite?"),
        ("en_q_wth_3", "Which picture shows a cold day with a snowman?"),
        ("en_q_wth_4", "What has many bright colors in the sky after the rain?"),
        ("en_q_wth_5", "Which picture shows a sky full of puffy clouds?"),
    ]),
    ("en_q_u10_vehicles", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_veh_1", "Which one flies high above the clouds?"),
        ("en_q_veh_2", "Which one sails on the blue water?"),
        ("en_q_veh_3", "Which big red truck helps put out fires?"),
        ("en_q_veh_4", "Which one rides on tracks over a bridge?"),
        ("en_q_veh_5", "Which big yellow one takes kids to school?"),
    ]),
    ("en_q_u12_clothes", "en", VOICE_EN, STYLE_EN_QUIZ, [
        ("en_q_clo_1", "What do you put on your head on a sunny day?"),
        ("en_q_clo_2", "What do you wear on your feet when it is rainy?"),
        ("en_q_clo_3", "What keeps your neck warm on a snowy day?"),
        ("en_q_clo_4", "What do you put on your feet before your shoes?"),
        ("en_q_clo_5", "What warm thing do you zip up when it is cold?"),
    ]),

    # ---------- 10 ZH Book Sentence Batches (温柔治愈绘本姐姐 voice_z9z7f74wfxnd) ----------
    ("zh_u01_colors", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_col_apple_red", "苹果是红色的。"),
        ("zh_col_sun_yellow", "太阳是黄色的。"),
        ("zh_col_frog_green", "青蛙是绿色的。"),
        ("zh_col_sea_blue", "大海是蓝色的。"),
        ("zh_col_flower_pink", "花儿是粉色的。"),
        ("zh_col_bear_brown", "小熊是棕色的。"),
    ]),
    ("zh_u02_count", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_cnt_one_sun", "我看见一个太阳。"),
        ("zh_cnt_two_cats", "我看见两只猫。"),
        ("zh_cnt_three_dogs", "我看见三只狗。"),
        ("zh_cnt_four_birds", "我看见四只鸟。"),
        ("zh_cnt_five_apples", "我看见五个苹果。"),
        ("zh_cnt_six_stars", "我看见六颗星星。"),
    ]),
    ("zh_u03_family", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_fam_mom", "这是我的妈妈。"),
        ("zh_fam_dad", "这是我的爸爸。"),
        ("zh_fam_sister", "这是我的姐姐。"),
        ("zh_fam_brother", "这是我的哥哥。"),
        ("zh_fam_grandma", "这是我的奶奶。"),
        ("zh_fam_baby", "这是我的小妹妹。"),
    ]),
    ("zh_u05_fruit", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_frt_apples", "我喜欢苹果。"),
        ("zh_frt_bananas", "我喜欢香蕉。"),
        ("zh_frt_grapes", "我喜欢葡萄。"),
        ("zh_frt_oranges", "我喜欢橙子。"),
        ("zh_frt_strawberries", "我喜欢草莓。"),
        ("zh_frt_watermelon", "我喜欢西瓜。"),
    ]),
    ("zh_u06_feelings", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_feel_happy", "我很开心。"),
        ("zh_feel_sad", "我很难过。"),
        ("zh_feel_angry", "我很生气。"),
        ("zh_feel_scared", "我很害怕。"),
        ("zh_feel_sleepy", "我很困。"),
        ("zh_feel_surprised", "我很惊讶。"),
    ]),
    ("zh_u07_animals", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_ani_bird_fly", "小鸟会飞。"),
        ("zh_ani_fish_swim", "小鱼会游泳。"),
        ("zh_ani_frog_jump", "青蛙会跳。"),
        ("zh_ani_horse_run", "小马会跑。"),
        ("zh_ani_monkey_climb", "猴子会爬树。"),
        ("zh_ani_rabbit_hop", "兔子会蹦。"),
    ]),
    ("zh_u08_farm", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_frm_cow_moo", "奶牛哞哞叫。"),
        ("zh_frm_pig_oink", "小猪哼哼叫。"),
        ("zh_frm_duck_quack", "鸭子嘎嘎叫。"),
        ("zh_frm_sheep_baa", "绵羊咩咩叫。"),
        ("zh_frm_dog_woof", "小狗汪汪叫。"),
        ("zh_frm_hen_cluck", "母鸡咯咯叫。"),
    ]),
    ("zh_u09_weather", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_wth_sunny", "今天是晴天。"),
        ("zh_wth_rainy", "今天下雨。"),
        ("zh_wth_windy", "今天刮风。"),
        ("zh_wth_snowy", "今天下雪。"),
        ("zh_wth_cloudy", "今天多云。"),
        ("zh_wth_rainbow", "看那道彩虹！"),
    ]),
    ("zh_u10_vehicles", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_veh_car", "小汽车来了。"),
        ("zh_veh_bus", "公交车来了。"),
        ("zh_veh_train", "火车来了。"),
        ("zh_veh_plane", "飞机来了。"),
        ("zh_veh_boat", "小船来了。"),
        ("zh_veh_firetruck", "消防车来了。"),
    ]),
    ("zh_u12_clothes", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_clo_socks", "我穿上袜子。"),
        ("zh_clo_shoes", "我穿上鞋子。"),
        ("zh_clo_hat", "我戴上帽子。"),
        ("zh_clo_coat", "我穿上外套。"),
        ("zh_clo_boots", "我穿上雨靴。"),
        ("zh_clo_scarf", "我戴上围巾。"),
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
    with urllib.request.urlopen(req, timeout=90) as resp:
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
            print(f"  [split] {batch_id}: {total_dur:.2f}s -> {len(items)} clips, gaps={gap_durs}", flush=True)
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
    print(f"\nTTS Batch 2 Done! API calls={api_calls}, clips={total_clips}, manifest={n_manifest}, failed={failed_batches}", flush=True)
    return 0 if not failed_batches else 1


if __name__ == "__main__":
    sys.exit(main())
