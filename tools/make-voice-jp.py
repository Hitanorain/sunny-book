#!/usr/bin/env python3
"""
Batched Google Gemini 3.8 Flash TTS generator for SunnyBook Japanese Starter (5 lessons, 125 clips).
- Japanese voice: ja-jp-assistant-7 (bright, breezy, youthful native Tokyo Japanese female)
- Chinese voice:  voice_z9z7f74wfxnd (风格 C · 温柔治愈绘本姐姐, matching all SunnyBook Chinese clips)
- Strict anti-drift guardrails: verbatim prompt + PCM RMS valley detection + anomaly check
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

VOICE_JP = "ja-jp-assistant-7"
VOICE_ZH = "voice_z9z7f74wfxnd"

STYLE_JP_STORY = (
    "明るく優しく、聞き取りやすい標準的な東京の日本語で、4〜7歳の子どもに絵本を読み聞かせるように、"
    "自然で元気なテンポ（遅すぎず、はっきり丁寧に）で朗読してください。"
    "与えられた文だけを一字一句そのまま読み、各文の間に長い無音の休止を入れてください。"
    "ため息、笑い声、ハミング、余計な相槌は一切入れないでください。"
)

STYLE_JP_KW = (
    "明るくはっきりした標準的な東京の日本語で、子ども向けのことばカードのように、"
    "単語を一つずつクリアに発音し、各単語のあとに長い無音の休止を入れてください。"
    "与えられた単語だけをそのまま読み、余計な音やため息は一切入れないでください。"
)

STYLE_JP_QUIZ = (
    "温かく楽しそうな絵本のお姉さんの声で、子どもにクイズを出すように自然なテンポの東京の日本語で読んでください。"
    "与えられた質問だけを一字一句そのまま読み、各質問の間に長い無音の休止を入れてください。"
    "余計なため息や相槌は一切入れないでください。"
)

STYLE_JP_PRAISE = (
    "とても嬉しそうで元気いっぱいの、優しい子ども向け日本語お姉さんの声で、明るく褒めるように読んでください。"
    "与えられたフレーズだけをそのまま読み、各フレーズの間に長い無音の休止を入れてください。"
)

STYLE_ZH_STORY = (
    "温柔亲切、自然轻快、咬字清晰的绘本姐姐语气，用小朋友平时习惯的自然正常语速朗读中文句子，"
    "不要刻意拖慢，只逐字朗读给定句子，不要添加任何多余叹气、语气词或拟声，每读完一句都停顿较长时间。"
)

BATCHES = [
    # ---------- 5 JP Story Sentence Batches (30 clips) ----------
    ("jp_l1_greet", "jp", VOICE_JP, STYLE_JP_STORY, [
        ("jp_grt_ohayou", "おはよう！"),
        ("jp_grt_konnichiwa", "こんにちは！"),
        ("jp_grt_konbanwa", "こんばんは！"),
        ("jp_grt_arigatou", "ありがとう！"),
        ("jp_grt_sayounara", "さようなら！"),
        ("jp_grt_oyasumi", "おやすみ！"),
    ]),
    ("jp_l2_numbers", "jp", VOICE_JP, STYLE_JP_STORY, [
        ("jp_num_ichi", "おひさま、いち！"),
        ("jp_num_ni", "いちご、に！"),
        ("jp_num_san", "ことり、さん！"),
        ("jp_num_yon", "おはな、よん！"),
        ("jp_num_go", "ほし、ご！"),
        ("jp_num_roku", "ふうせん、ろく！"),
    ]),
    ("jp_l3_animals", "jp", VOICE_JP, STYLE_JP_STORY, [
        ("jp_ani_neko", "これは ねこ です。"),
        ("jp_ani_inu", "これは いぬ です。"),
        ("jp_ani_usagi", "これは うさぎ です。"),
        ("jp_ani_kuma", "これは くま です。"),
        ("jp_ani_tori", "これは とり です。"),
        ("jp_ani_sakana", "これは さかな です。"),
    ]),
    ("jp_l4_colors", "jp", VOICE_JP, STYLE_JP_STORY, [
        ("jp_col_aka", "りんごは あか です。"),
        ("jp_col_kiiro", "ひまわりは きいろ です。"),
        ("jp_col_ao", "そらは あお です。"),
        ("jp_col_midori", "はっぱは みどり です。"),
        ("jp_col_shiro", "くもは しろ です。"),
        ("jp_col_momoiro", "さくらは ももいろ です。"),
    ]),
    ("jp_l5_yummy", "jp", VOICE_JP, STYLE_JP_STORY, [
        ("jp_fod_ringo", "りんご が すき です。"),
        ("jp_fod_ichigo", "いちご が すき です。"),
        ("jp_fod_mikan", "みかん が すき です。"),
        ("jp_fod_onigiri", "おにぎり が すき です。"),
        ("jp_fod_sushi", "おすし が すき です。"),
        ("jp_fod_dango", "おだんご が すき です。"),
    ]),

    # ---------- 5 JP Keyword Batches (30 clips) ----------
    ("jp_kw_b1", "jp", VOICE_JP, STYLE_JP_KW, [
        ("jp_kw_ohayou", "おはよう。"),
        ("jp_kw_konnichiwa", "こんにちは。"),
        ("jp_kw_konbanwa", "こんばんは。"),
        ("jp_kw_arigatou", "ありがとう。"),
        ("jp_kw_sayounara", "さようなら。"),
        ("jp_kw_oyasumi", "おやすみ。"),
    ]),
    ("jp_kw_b2", "jp", VOICE_JP, STYLE_JP_KW, [
        ("jp_kw_ichi", "いち。"),
        ("jp_kw_ni", "に。"),
        ("jp_kw_san", "さん。"),
        ("jp_kw_yon", "よん。"),
        ("jp_kw_go", "ご。"),
        ("jp_kw_roku", "ろく。"),
    ]),
    ("jp_kw_b3", "jp", VOICE_JP, STYLE_JP_KW, [
        ("jp_kw_neko", "ねこ。"),
        ("jp_kw_inu", "いぬ。"),
        ("jp_kw_usagi", "うさぎ。"),
        ("jp_kw_kuma", "くま。"),
        ("jp_kw_tori", "とり。"),
        ("jp_kw_sakana", "さかな。"),
    ]),
    ("jp_kw_b4", "jp", VOICE_JP, STYLE_JP_KW, [
        ("jp_kw_aka", "あか。"),
        ("jp_kw_kiiro", "きいろ。"),
        ("jp_kw_ao", "あお。"),
        ("jp_kw_midori", "みどり。"),
        ("jp_kw_shiro", "しろ。"),
        ("jp_kw_momoiro", "ももいろ。"),
    ]),
    ("jp_kw_b5", "jp", VOICE_JP, STYLE_JP_KW, [
        ("jp_kw_ringo", "りんご。"),
        ("jp_kw_ichigo", "いちご。"),
        ("jp_kw_mikan", "みかん。"),
        ("jp_kw_onigiri", "おにぎり。"),
        ("jp_kw_sushi", "おすし。"),
        ("jp_kw_dango", "おだんご。"),
    ]),

    # ---------- 5 JP Quiz Batches (25 clips) ----------
    ("jp_q_l1", "jp", VOICE_JP, STYLE_JP_QUIZ, [
        ("jp_q_grt_1", "あさ おきたら、なんて いう？"),
        ("jp_q_grt_2", "おはなを もらったら、なんて いう？"),
        ("jp_q_grt_3", "よる ねる まえに、なんて いう？"),
        ("jp_q_grt_4", "おひるに ともだちに あったら、なんて いう？"),
        ("jp_q_grt_5", "ばいばい するとき、なんて いう？"),
    ]),
    ("jp_q_l2", "jp", VOICE_JP, STYLE_JP_QUIZ, [
        ("jp_q_num_1", "「いち」は どれ？ おひさまを さがしてね！"),
        ("jp_q_num_2", "「に」は どれ？ いちごを かぞえてね！"),
        ("jp_q_num_3", "「さん」は どれ？ ことりを かぞえてね！"),
        ("jp_q_num_4", "「よん」は どれ？ おはなを かぞえてね！"),
        ("jp_q_num_5", "「ろく」は どれ？ ふうせんを かぞえてね！"),
    ]),
    ("jp_q_l3", "jp", VOICE_JP, STYLE_JP_QUIZ, [
        ("jp_q_ani_1", "にゃーと なく ねこは どれ？"),
        ("jp_q_ani_2", "わんわんと なく いぬは どれ？"),
        ("jp_q_ani_3", "ながい みみの うさぎは どれ？"),
        ("jp_q_ani_4", "みずの なかを およぐ さかなは どれ？"),
        ("jp_q_ani_5", "そらを とぶ とりは どれ？"),
    ]),
    ("jp_q_l4", "jp", VOICE_JP, STYLE_JP_QUIZ, [
        ("jp_q_col_1", "「あか」の りんごは どれ？"),
        ("jp_q_col_2", "「きいろ」の ひまわりは どれ？"),
        ("jp_q_col_3", "「みどり」の はっぱは どれ？"),
        ("jp_q_col_4", "「しろ」の ふわふわな くもは どれ？"),
        ("jp_q_col_5", "「ももいろ」の さくらは どれ？"),
    ]),
    ("jp_q_l5", "jp", VOICE_JP, STYLE_JP_QUIZ, [
        ("jp_q_fod_1", "さんかくの おにぎりは どれ？"),
        ("jp_q_fod_2", "あかくて あまい いちごは どれ？"),
        ("jp_q_fod_3", "まるくて あまい みかんは どれ？"),
        ("jp_q_fod_4", "おさらの うえの おすしは どれ？"),
        ("jp_q_fod_5", "みっつ ならんだ おだんごは どれ？"),
    ]),

    # ---------- JP Praises & Win Lines (10 clips) ----------
    ("jp_praise", "jp", VOICE_JP, STYLE_JP_PRAISE, [
        ("praise_jp_0", "すごい！"),
        ("praise_jp_1", "やったね！"),
        ("praise_jp_2", "じょうず！"),
        ("praise_jp_3", "すてき！"),
        ("praise_jp_4", "いいね！"),
        ("praise_jp_5", "ぴんぽーん！"),
    ]),
    ("jp_win", "jp", VOICE_JP, STYLE_JP_PRAISE, [
        ("win_jp_0", "やったー！ ぜんぶ できたね！"),
        ("win_jp_1", "すごいね！ つぎも がんばろう！"),
        ("win_jp_2", "よく できました！ だいせいこう！"),
        ("win_jp_3", "とっても じょうず！ きらきら ほしを あげるね！"),
    ]),

    # ---------- 5 ZH Story Translation Batches (30 clips) ----------
    ("zh_jp_l1_greet", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_jp_grt_ohayou", "早上好！"),
        ("zh_jp_grt_konnichiwa", "你好！"),
        ("zh_jp_grt_konbanwa", "晚上好！"),
        ("zh_jp_grt_arigatou", "谢谢！"),
        ("zh_jp_grt_sayounara", "再见！"),
        ("zh_jp_grt_oyasumi", "晚安！"),
    ]),
    ("zh_jp_l2_numbers", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_jp_num_ichi", "太阳，一个！"),
        ("zh_jp_num_ni", "草莓，两颗！"),
        ("zh_jp_num_san", "小鸟，三只！"),
        ("zh_jp_num_yon", "花朵，四朵！"),
        ("zh_jp_num_go", "星星，五颗！"),
        ("zh_jp_num_roku", "气球，六个！"),
    ]),
    ("zh_jp_l3_animals", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_jp_ani_neko", "这是一只小猫。"),
        ("zh_jp_ani_inu", "这是一只小狗。"),
        ("zh_jp_ani_usagi", "这是一只小兔子。"),
        ("zh_jp_ani_kuma", "这是一只小熊。"),
        ("zh_jp_ani_tori", "这是一只小鸟。"),
        ("zh_jp_ani_sakana", "这是一条小鱼。"),
    ]),
    ("zh_jp_l4_colors", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_jp_col_aka", "苹果是红色的。"),
        ("zh_jp_col_kiiro", "向日葵是黄色的。"),
        ("zh_jp_col_ao", "天空是蓝色的。"),
        ("zh_jp_col_midori", "叶子是绿色的。"),
        ("zh_jp_col_shiro", "云朵是白色的。"),
        ("zh_jp_col_momoiro", "樱花是粉色的。"),
    ]),
    ("zh_jp_l5_yummy", "zh", VOICE_ZH, STYLE_ZH_STORY, [
        ("zh_jp_fod_ringo", "我喜欢苹果。"),
        ("zh_jp_fod_ichigo", "我喜欢草莓。"),
        ("zh_jp_fod_mikan", "我喜欢橘子。"),
        ("zh_jp_fod_onigiri", "我喜欢饭团。"),
        ("zh_jp_fod_sushi", "我喜欢寿司。"),
        ("zh_jp_fod_dango", "我喜欢团子。"),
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


def split_wav_into_n_segments(wav_bytes: bytes, n_items: int, min_seg_s: float = 0.16):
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

    # Guard against expressive sighs/hums or internal commas causing an off-by-one merge/shift
    durs = [b - a for a, b in segments]
    med = sorted(durs)[len(durs) // 2]
    extra_gaps = [g for g in gaps if g[0] >= 0.45]
    if len(extra_gaps) > n_items - 1 and any(d > med * 1.95 or d < med * 0.40 for d in durs):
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
    ap.add_argument("--only", default="", help="Comma-separated batch_ids to run")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(BATCH_CACHE_DIR, exist_ok=True)
    api_key = load_api_key(args.key_file)

    wanted = {k.strip() for k in args.only.split(",") if k.strip()} if args.only else None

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
            if len(items) > 1:
                mid = len(items) // 2
                print(f"  [fallback] Splitting {batch_id} into two halves ({mid} + {len(items) - mid})...", flush=True)
                ok1 = process_batch(batch_id + "_a", lang, voice, style, items[:mid])
                ok2 = process_batch(batch_id + "_b", lang, voice, style, items[mid:])
                return ok1 and ok2
            return False

    for batch_id, lang, voice, style, items in BATCHES:
        if wanted and batch_id not in wanted:
            continue
        if not process_batch(batch_id, lang, voice, style, items):
            failed_batches.append(batch_id)

    n_manifest = write_manifest()
    print(f"\nTTS Japanese Starter Done! API calls={api_calls}, clips={total_clips}, manifest={n_manifest}, failed={failed_batches}", flush=True)
    return 0 if not failed_batches else 1


if __name__ == "__main__":
    sys.exit(main())
