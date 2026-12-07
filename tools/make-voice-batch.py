#!/usr/bin/env python3
"""
Batched Google Gemini 3.8 Flash TTS generator + precision silence splitter for SunnyBook.

Key design (optimized for the 10 RPM rate limit):
- Groups sentences/words/questions of the same language & tone into long batched transcripts
  separated by explicit `<long pause>` markers.
- Calls `gemini-3.8-flash-tts` via the Interactions API only ONCE per batch (~13 calls total
  for ~75 studio clips!).
- Splits each returned 24 kHz WAV locally in Python by finding the exact (N - 1) longest
  inter-utterance silence valleys, validates segment durations, trims padding, and encodes
  each clip with ffmpeg to compact 24kHz 64kbps mono MP3s in `audio/<key>.mp3`.
- Writes `audio/manifest.js` so the static web app knows all available studio clips offline.

Voices:
- English: `Leda` (warm, bright, clear native American English children's storybook narrator)
- Chinese: `voice_z9z7f74wfxnd` (风格 C · 温柔治愈绘本姐姐, user's preferred custom voice)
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

# Curated batches matching src/books.js exactly.
# Each batch has: (batch_id, lang, voice, style, [(clip_key, text), ...])
BATCHES = [
    (
        "en_book1_momo",
        "en",
        VOICE_EN,
        "Warm, gentle, cheerful children's picture-book storyteller speaking clearly at an easy pace for a 5-year-old learning English. Read each sentence cleanly with a clear, long silent pause between sentences.",
        [
            ("en_momo_in_box", "The cat is in the box."),
            ("en_momo_on_table", "The cat is on the table."),
            ("en_momo_under_chair", "The cat is under the chair."),
            ("en_momo_behind_tree", "The cat is behind the tree."),
            ("en_momo_next_ball", "The cat is next to the ball."),
            ("en_momo_on_bed", "The cat is on the bed."),
        ],
    ),
    (
        "en_book2_day",
        "en",
        VOICE_EN,
        "Warm, gentle, cheerful children's picture-book storyteller speaking clearly at an easy pace for a 5-year-old learning English. Read each sentence cleanly with a clear, long silent pause between sentences.",
        [
            ("en_day_wake_up", "I wake up in the morning."),
            ("en_day_brush", "I brush my teeth."),
            ("en_day_eat", "I eat my breakfast."),
            ("en_day_ride", "I ride my bike."),
            ("en_day_paint", "I paint a picture."),
            ("en_day_read", "I read a book."),
        ],
    ),
    (
        "en_book3_size",
        "en",
        VOICE_EN,
        "Warm, gentle, cheerful children's picture-book storyteller speaking clearly at an easy pace for a 5-year-old learning English. Read each sentence cleanly with a clear, long silent pause between sentences.",
        [
            ("en_size_elephant_big", "The elephant is big."),
            ("en_size_mouse_little", "The mouse is little."),
            ("en_size_whale_big", "The whale is big."),
            ("en_size_ant_little", "The ant is little."),
            ("en_size_giraffe_tall", "The giraffe is tall."),
            ("en_size_turtle_slow", "The turtle is slow."),
        ],
    ),
    (
        "en_keywords_1",
        "en",
        VOICE_EN,
        "Clear, friendly early-reading English teacher pronouncing single vocabulary words slowly and clearly for a young child, leaving a long silent pause after each word.",
        [
            ("kw_in", "in."),
            ("kw_on", "on."),
            ("kw_under", "under."),
            ("kw_behind", "behind."),
            ("kw_next_to", "next to."),
            ("kw_wake_up", "wake up."),
            ("kw_brush", "brush."),
            ("kw_eat", "eat."),
        ],
    ),
    (
        "en_keywords_2",
        "en",
        VOICE_EN,
        "Clear, friendly early-reading English teacher pronouncing single vocabulary words slowly and clearly for a young child, leaving a long silent pause after each word.",
        [
            ("kw_ride", "ride."),
            ("kw_paint", "paint."),
            ("kw_read", "read."),
            ("kw_big", "big."),
            ("kw_little", "little."),
            ("kw_tall", "tall."),
            ("kw_slow", "slow."),
        ],
    ),
    (
        "en_quiz_momo",
        "en",
        VOICE_EN,
        "Warm, curious, encouraging children's storyteller asking fun picture-book quiz questions clearly to a 5-year-old, with a long silent pause after each question.",
        [
            ("en_q_momo_1", "Where is the cat hiding in the garden?"),
            ("en_q_momo_2", "Where is the cat resting in the bedroom?"),
            ("en_q_momo_3", "Which picture shows the cat next to a ball?"),
            ("en_q_momo_4", "Which picture shows the cat inside a box?"),
            ("en_q_momo_5", "Which picture shows the cat under a chair?"),
        ],
    ),
    (
        "en_quiz_day",
        "en",
        VOICE_EN,
        "Warm, curious, encouraging children's storyteller asking fun picture-book quiz questions clearly to a 5-year-old, with a long silent pause after each question.",
        [
            ("en_q_day_1", "What do you do first when the sun comes up?"),
            ("en_q_day_2", "What do you do with a toothbrush?"),
            ("en_q_day_3", "What do you do when you are hungry in the morning?"),
            ("en_q_day_4", "What do you do with a paintbrush and colors?"),
            ("en_q_day_5", "What do you do outside with a helmet and two wheels?"),
        ],
    ),
    (
        "en_quiz_size",
        "en",
        VOICE_EN,
        "Warm, curious, encouraging children's storyteller asking fun picture-book quiz questions clearly to a 5-year-old, with a long silent pause after each question.",
        [
            ("en_q_size_1", "Which big animal swims in the ocean?"),
            ("en_q_size_2", "Which little animal sits next to a strawberry?"),
            ("en_q_size_3", "Which animal is very tall and eats high leaves?"),
            ("en_q_size_4", "Which big animal has a long trunk?"),
            ("en_q_size_5", "Which animal walks very slowly on the path?"),
        ],
    ),
    (
        "en_praise",
        "en",
        VOICE_EN,
        "Bright, delighted, cheerful and celebratory children's teacher cheering enthusiastically for a 5-year-old, with a long silent pause after each short praise.",
        [
            ("praise_en_0", "Amazing!"),
            ("praise_en_1", "Wonderful!"),
            ("praise_en_2", "Great job!"),
            ("praise_en_3", "Awesome!"),
            ("praise_en_4", "Super!"),
            ("praise_en_5", "Fantastic!"),
            ("praise_en_6", "Perfect!"),
            ("praise_en_7", "You did it!"),
        ],
    ),
    (
        "zh_book1_momo",
        "zh",
        VOICE_ZH,
        "温柔耐心、咬字舒缓圆润、像绘本姐姐一样亲切地给五岁小朋友朗读中文句子，每读完一句都停顿较长时间。",
        [
            ("zh_momo_in_box", "小猫在箱子里。"),
            ("zh_momo_on_table", "小猫在桌子上。"),
            ("zh_momo_under_chair", "小猫在椅子下面。"),
            ("zh_momo_behind_tree", "小猫在树后面。"),
            ("zh_momo_next_ball", "小猫在球旁边。"),
            ("zh_momo_on_bed", "小猫在床上。"),
        ],
    ),
    (
        "zh_book2_day",
        "zh",
        VOICE_ZH,
        "温柔耐心、咬字舒缓圆润、像绘本姐姐一样亲切地给五岁小朋友朗读中文句子，每读完一句都停顿较长时间。",
        [
            ("zh_day_wake_up", "我早上起床。"),
            ("zh_day_brush", "我刷牙。"),
            ("zh_day_eat", "我吃早饭。"),
            ("zh_day_ride", "我骑自行车。"),
            ("zh_day_paint", "我画一幅画。"),
            ("zh_day_read", "我读一本书。"),
        ],
    ),
    (
        "zh_book3_size",
        "zh",
        VOICE_ZH,
        "温柔耐心、咬字舒缓圆润、像绘本姐姐一样亲切地给五岁小朋友朗读中文句子，每读完一句都停顿较长时间。",
        [
            ("zh_size_elephant_big", "大象很大。"),
            ("zh_size_mouse_little", "老鼠很小。"),
            ("zh_size_whale_big", "鲸鱼很大。"),
            ("zh_size_ant_little", "蚂蚁很小。"),
            ("zh_size_giraffe_tall", "长颈鹿很高。"),
            ("zh_size_turtle_slow", "乌龟很慢。"),
        ],
    ),
    (
        "zh_praise",
        "zh",
        VOICE_ZH,
        "温柔开心、充满鼓励和笑意的绘本姐姐语气，欢快地夸奖小朋友，每句夸奖之间停顿较长时间。",
        [
            ("praise_zh_0", "太棒啦，你答对咯！"),
            ("praise_zh_1", "真聪明，继续加油哦！"),
            ("praise_zh_2", "哇，好厉害呀！"),
            ("praise_zh_3", "小耳朵听得真仔细！"),
            ("praise_zh_4", "全部完成啦，给你一颗大星星！"),
        ],
    ),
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
    # Separate items with two <long pause> inline tags to guarantee unmistakable silence valleys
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
    raise RuntimeError(f"No audio data in Gemini TTS response: {list(data.keys())}")


def split_wav_into_n_segments(wav_bytes: bytes, n_items: int, min_seg_s: float = 0.22):
    """
    Precision RMS energy valley splitter on raw PCM WAV.
    Finds the exact (n_items - 1) longest quiet gaps strictly inside the active speech span.
    Returns list of (start_sec, end_sec) tuples of length n_items.
    """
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
        return [(0.0, total_dur)], total_dur

    frame_ms = 10
    frame_len = int(sr * frame_ms / 1000)
    n_frames = total_samples // frame_len

    # Compute RMS per 10ms frame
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

    # Adaptive silence threshold (~2.5% of peak RMS, floored at 180)
    thresh = max(180.0, peak_rms * 0.025)
    is_silent = [r < thresh for r in rms]

    # Find overall speech start and end
    speech_frames = [i for i, sil in enumerate(is_silent) if not sil]
    if not speech_frames:
        raise RuntimeError("Audio is completely silent!")
    first_speech = speech_frames[0]
    last_speech = speech_frames[-1]

    # Find all silence runs strictly between first_speech and last_speech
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

    # Filter candidate gaps (>= 0.25s) and select the (n_items - 1) longest ones
    # that leave valid speech segments >= min_seg_s on both sides.
    gaps_sorted = sorted(gaps, key=lambda g: g[0], reverse=True)
    chosen = []
    for g in gaps_sorted:
        if len(chosen) == n_items - 1:
            break
        if g[0] < 0.22:
            break
        # Tentatively add and check all resulting speech spans are >= min_seg_s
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
        raise RuntimeError(
            f"Expected {n_items - 1} silence gaps, found {len(chosen)}. "
            f"Top gaps (dur_s, at_s): {top_info}"
        )

    chosen.sort(key=lambda g: g[1])
    pad_s = 0.08
    segments = []
    seg_start_f = first_speech
    for _, gs, ge in chosen:
        s0 = max(0.0, seg_start_f * frame_ms / 1000.0 - pad_s)
        s1 = min(total_dur, gs * frame_ms / 1000.0 + pad_s)
        segments.append((s0, s1))
        seg_start_f = ge
    # Final segment
    s0 = max(0.0, seg_start_f * frame_ms / 1000.0 - pad_s)
    s1 = min(total_dur, (last_speech + 1) * frame_ms / 1000.0 + pad_s)
    segments.append((s0, s1))

    gap_durs = [round(g[0], 2) for g in chosen]
    return segments, total_dur, gap_durs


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
    keys = sorted(
        os.path.splitext(f)[0]
        for f in os.listdir(AUDIO_DIR)
        if f.endswith(".mp3")
    )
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
    ap.add_argument("--delay", type=float, default=6.8, help="Seconds between API calls (10 RPM safe)")
    ap.add_argument("--force", action="store_true", help="Re-call API even if cached batch WAV exists")
    ap.add_argument("--only", nargs="*", help="Only process specific batch IDs")
    args = ap.parse_args()

    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(BATCH_CACHE_DIR, exist_ok=True)
    api_key = load_api_key(args.key_file)

    api_calls = 0
    total_clips = 0
    failed_batches = []

    for batch_id, lang, voice, style, items in BATCHES:
        if args.only and batch_id not in args.only:
            continue

        all_exist = all(os.path.exists(os.path.join(AUDIO_DIR, f"{k}.mp3")) for k, _ in items)
        if all_exist and not args.force:
            print(f"[skip] {batch_id}: all {len(items)} clips already exist", flush=True)
            total_clips += len(items)
            continue

        wav_path = os.path.join(BATCH_CACHE_DIR, f"{batch_id}.wav")
        wav_bytes = None

        if os.path.exists(wav_path) and not args.force:
            with open(wav_path, "rb") as f:
                wav_bytes = f.read()
            print(f"[cache] {batch_id}: loaded cached WAV ({len(wav_bytes)} B)", flush=True)
        else:
            if api_calls > 0:
                print(f"  ...waiting {args.delay:.1f}s to stay well within 10 RPM limit...", flush=True)
                time.sleep(args.delay)

            for attempt in range(1, 5):
                try:
                    print(f"[api #{api_calls + 1}] {batch_id} ({lang}, voice={voice}, {len(items)} items)...", flush=True)
                    wav_bytes = synthesize_batch_wav(api_key, args.model, voice, items, style)
                    api_calls += 1
                    with open(wav_path, "wb") as f:
                        f.write(wav_bytes)
                    break
                except urllib.error.HTTPError as e:
                    body = e.read().decode("utf-8", errors="replace")[:300]
                    if e.code == 429:
                        wait_s = min(65, 15 * attempt)
                        print(f"  [429] rate limit on {batch_id}, waiting {wait_s}s: {body}", flush=True)
                        time.sleep(wait_s)
                        continue
                    print(f"  [http {e.code}] {batch_id}: {body}", flush=True)
                    break
                except Exception as e:
                    print(f"  [err] {batch_id} attempt {attempt}: {e}", flush=True)
                    time.sleep(5 * attempt)

        if not wav_bytes:
            failed_batches.append(batch_id)
            continue

        try:
            segments, total_dur, gap_durs = split_wav_into_n_segments(wav_bytes, len(items))
            print(f"  [split] {batch_id}: total={total_dur:.2f}s, {len(items)} clips, gaps={gap_durs}", flush=True)
            for (clip_key, text), (s0, s1) in zip(items, segments):
                out_mp3 = os.path.join(AUDIO_DIR, f"{clip_key}.mp3")
                extract_segment_mp3(wav_path, s0, s1, out_mp3)
                print(f"    -> {clip_key}.mp3  [{s0:.2f}s - {s1:.2f}s = {s1-s0:.2f}s]  \"{text}\"", flush=True)
                total_clips += 1
        except Exception as e:
            print(f"  [split-err] {batch_id}: {e}", flush=True)
            failed_batches.append(batch_id)

    n_manifest = write_manifest()
    print(f"\nDone! API calls={api_calls}, clips written={total_clips}, manifest={n_manifest}, failed={failed_batches}", flush=True)
    return 0 if not failed_batches else 1


if __name__ == "__main__":
    sys.exit(main())
