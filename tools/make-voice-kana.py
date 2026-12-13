#!/usr/bin/env python3
"""
Batched Google Gemini 3.8 Flash TTS generator for SunnyBook Japanese Gojuon (46 Hiragana + 46 Example Words = 92 clips).
- Voice: ja-jp-assistant-7 (bright, breezy, youthful native Tokyo Japanese)
- Strict anti-drift guardrails + automatic half-split fallback.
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

STYLE_KANA = (
    "明るくはっきりした標準的な東京の日本語で、子ども向けのひらがな五十音カードのように、"
    "一文字ずつクリアに丁寧に発音し、一文字ごとに長い無音の休止を入れてください。"
    "与えられた文字だけをそのまま読み、余計な音や説明は一切入れないでください。"
)

STYLE_WORD = (
    "明るく優しく、聞き取りやすい標準的な東京の日本語で、子ども向けのことばカードのように、"
    "単語を一つずつクリアに発音し、各単語のあとに長い無音の休止を入れてください。"
    "与えられたことばだけをそのまま読み、ため息や余計な音は一切入れないでください。"
)

BATCHES = [
    # ---------- 46 Single Kana Sounds (9 batches) ----------
    ("jp_kana_r1_a", STYLE_KANA, [
        ("jp_k_a", "あ。"), ("jp_k_i", "い。"), ("jp_k_u", "う。"), ("jp_k_e", "え。"), ("jp_k_o", "お。"),
    ]),
    ("jp_kana_r2_ka", STYLE_KANA, [
        ("jp_k_ka", "か。"), ("jp_k_ki", "き。"), ("jp_k_ku", "く。"), ("jp_k_ke", "け。"), ("jp_k_ko", "こ。"),
    ]),
    ("jp_kana_r3_sa", STYLE_KANA, [
        ("jp_k_sa", "さ。"), ("jp_k_shi", "し。"), ("jp_k_su", "す。"), ("jp_k_se", "せ。"), ("jp_k_so", "そ。"),
    ]),
    ("jp_kana_r4_ta", STYLE_KANA, [
        ("jp_k_ta", "た。"), ("jp_k_chi", "ち。"), ("jp_k_tsu", "つ。"), ("jp_k_te", "て。"), ("jp_k_to", "と。"),
    ]),
    ("jp_kana_r5_na", STYLE_KANA, [
        ("jp_k_na", "な。"), ("jp_k_ni", "に。"), ("jp_k_nu", "ぬ。"), ("jp_k_ne", "ね。"), ("jp_k_no", "の。"),
    ]),
    ("jp_kana_r6_ha", STYLE_KANA, [
        ("jp_k_ha", "は。"), ("jp_k_hi", "ひ。"), ("jp_k_fu", "ふ。"), ("jp_k_he", "へ。"), ("jp_k_ho", "ほ。"),
    ]),
    ("jp_kana_r7_ma", STYLE_KANA, [
        ("jp_k_ma", "ま。"), ("jp_k_mi", "み。"), ("jp_k_mu", "む。"), ("jp_k_me", "め。"), ("jp_k_mo", "も。"),
    ]),
    ("jp_kana_r8_ra", STYLE_KANA, [
        ("jp_k_ra", "ら。"), ("jp_k_ri", "り。"), ("jp_k_ru", "る。"), ("jp_k_re", "れ。"), ("jp_k_ro", "ろ。"),
    ]),
    ("jp_kana_r9_yawa", STYLE_KANA, [
        ("jp_k_ya", "や。"), ("jp_k_yu", "ゆ。"), ("jp_k_yo", "よ。"),
        ("jp_k_wa", "わ。"), ("jp_k_wo", "を。"), ("jp_k_n", "ん。"),
    ]),

    # ---------- 46 Kana Example Words (9 batches) ----------
    ("jp_kw_r1_a", STYLE_WORD, [
        ("jp_kw_k_a", "あひる。"), ("jp_kw_k_i", "いぬ。"), ("jp_kw_k_u", "うさぎ。"), ("jp_kw_k_e", "えんぴつ。"), ("jp_kw_k_o", "おにぎり。"),
    ]),
    ("jp_kw_r2_ka", STYLE_WORD, [
        ("jp_kw_k_ka", "かさ。"), ("jp_kw_k_ki", "きりん。"), ("jp_kw_k_ku", "くま。"), ("jp_kw_k_ke", "けしごむ。"), ("jp_kw_k_ko", "ことり。"),
    ]),
    ("jp_kw_r3_sa", STYLE_WORD, [
        ("jp_kw_k_sa", "さくら。"), ("jp_kw_k_shi", "しか。"), ("jp_kw_k_su", "すいか。"), ("jp_kw_k_se", "せみ。"), ("jp_kw_k_so", "そら。"),
    ]),
    ("jp_kw_r4_ta", STYLE_WORD, [
        ("jp_kw_k_ta", "たこ。"), ("jp_kw_k_chi", "ちょうちょ。"), ("jp_kw_k_tsu", "つき。"), ("jp_kw_k_te", "てぶくろ。"), ("jp_kw_k_to", "とけい。"),
    ]),
    ("jp_kw_r5_na", STYLE_WORD, [
        ("jp_kw_k_na", "なす。"), ("jp_kw_k_ni", "にじ。"), ("jp_kw_k_nu", "ぬいぐるみ。"), ("jp_kw_k_ne", "ねこ。"), ("jp_kw_k_no", "のり。"),
    ]),
    ("jp_kw_r6_ha", STYLE_WORD, [
        ("jp_kw_k_ha", "はな。"), ("jp_kw_k_hi", "ひまわり。"), ("jp_kw_k_fu", "ふうせん。"), ("jp_kw_k_he", "へび。"), ("jp_kw_k_ho", "ほし。"),
    ]),
    ("jp_kw_r7_ma", STYLE_WORD, [
        ("jp_kw_k_ma", "まど。"), ("jp_kw_k_mi", "みかん。"), ("jp_kw_k_mu", "むし。"), ("jp_kw_k_me", "めがね。"), ("jp_kw_k_mo", "もも。"),
    ]),
    ("jp_kw_r8_ra", STYLE_WORD, [
        ("jp_kw_k_ra", "らっぱ。"), ("jp_kw_k_ri", "りんご。"), ("jp_kw_k_ru", "るーぺ。"), ("jp_kw_k_re", "れもん。"), ("jp_kw_k_ro", "ろけっと。"),
    ]),
    ("jp_kw_r9_yawa", STYLE_WORD, [
        ("jp_kw_k_ya", "やま。"), ("jp_kw_k_yu", "ゆき。"), ("jp_kw_k_yo", "よる。"),
        ("jp_kw_k_wa", "わに。"), ("jp_kw_k_wo", "ほんを よむ。"), ("jp_kw_k_n", "みかん。"),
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


def split_wav_into_n_segments(wav_bytes: bytes, n_items: int, min_seg_s: float = 0.12):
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

    durs = [b - a for a, b in segments]
    med = sorted(durs)[len(durs) // 2]
    extra_gaps = [g for g in gaps if g[0] >= 0.45]
    if len(extra_gaps) > n_items - 1 and any(d > med * 2.2 or d < med * 0.35 for d in durs):
        raise RuntimeError(
            f"Split anomaly detected: {len(extra_gaps)} gaps>=0.45s for {n_items} items, "
            f"durations={[round(d, 2) for d in durs]} (median={med:.2f}s)"
        )

    return segments, total_dur, [round(g[0], 2) for g in chosen]


def extract_segment_mp3(wav_path: str, start_s: float, end_s: float, out_mp3: str) -> None:
    dur = max(0.14, end_s - start_s)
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
    ap.add_argument("--only", default="")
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

    def process_batch(batch_id, style, items):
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
                    print(f"[api #{api_calls + 1}] {batch_id} ({len(items)} items)...", flush=True)
                    last_api_ts = time.time()
                    wav_bytes = synthesize_batch_wav(api_key, args.model, VOICE_JP, items, style)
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
                print(f"  [fallback] Splitting {batch_id} into halves ({mid} + {len(items) - mid})...", flush=True)
                ok1 = process_batch(batch_id + "_a", style, items[:mid])
                ok2 = process_batch(batch_id + "_b", style, items[mid:])
                return ok1 and ok2
            return False

    for batch_id, style, items in BATCHES:
        if wanted and batch_id not in wanted:
            continue
        if not process_batch(batch_id, style, items):
            failed_batches.append(batch_id)

    n_manifest = write_manifest()
    print(f"\nTTS Gojuon Done! API calls={api_calls}, clips={total_clips}, manifest={n_manifest}, failed={failed_batches}", flush=True)
    return 0 if not failed_batches else 1


if __name__ == "__main__":
    sys.exit(main())
