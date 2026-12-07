// SunnyBook Audio Engine: Studio Gemini 3.8 TTS clips + WebSpeech fallback + iPad-safe WAV SFX & BGM

try {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
} catch (_) {}

const ASSET_VER = '20261207b';
const SR = 22050;
let audioEl = new Audio();
audioEl.preload = 'auto';

let queue = [];
let currentItem = null;
let playingSeq = false;
let sfxEnabled = true;
let musicEnabled = true;
let speechRate = 1.0;

// First 3 demo books were recorded at a slower early-ESL tempo; normalize slightly faster
// so all 13 Level A units feel uniform at 1.0x without re-recording existing clips.
const LEGACY_PREFIXES = ['en_momo_', 'en_day_', 'en_size_', 'en_q_momo_', 'en_q_day_', 'en_q_size_', 'zh_momo_', 'zh_day_', 'zh_size_'];
function isLegacySlowClip(key) {
  return !!key && LEGACY_PREFIXES.some(p => key.startsWith(p));
}

const synth = window.speechSynthesis || null;
let enVoice = null;
let zhVoice = null;

function loadSynthVoices() {
  if (!synth) return;
  const list = synth.getVoices();
  const enPref = ['Samantha', 'Ava', 'Google US English', 'Aria', 'Jenny', 'Zira'];
  enVoice = null;
  for (const p of enPref) {
    enVoice = list.find(v => /^en[-_]/i.test(v.lang) && v.name.includes(p));
    if (enVoice) break;
  }
  if (!enVoice) enVoice = list.find(v => /^en[-_]US/i.test(v.lang)) || list.find(v => /^en/i.test(v.lang)) || null;
  zhVoice = list.find(v => /^zh[-_]CN/i.test(v.lang)) || list.find(v => /^zh/i.test(v.lang)) || null;
}
if (synth) {
  loadSynthVoices();
  synth.onvoiceschanged = loadSynthVoices;
}

export function setAudioSettings({ sfx, music, rate }) {
  if (typeof sfx === 'boolean') sfxEnabled = sfx;
  if (typeof music === 'boolean') musicEnabled = music;
  if (typeof rate === 'number') speechRate = rate;
}

export function hasStudioClip(key) {
  return !!(window.AUDIO_MANIFEST && window.AUDIO_MANIFEST.has(key));
}

export function prefetchClip(key) {
  if (hasStudioClip(key)) {
    fetch(`audio/${key}.mp3?v=${ASSET_VER}`).catch(() => {});
  }
}

export function stopSpeech() {
  queue = [];
  currentItem = null;
  playingSeq = false;
  try {
    audioEl.pause();
    audioEl.currentTime = 0;
  } catch (_) {}
  if (synth) {
    try { synth.cancel(); } catch (_) {}
  }
  document.body.classList.remove('talking');
}

function playFallbackSpeech(item) {
  if (!synth || !item.fallbackText) {
    finishCurrent();
    return;
  }
  try {
    const u = new SpeechSynthesisUtterance(item.fallbackText);
    const isZh = item.lang === 'zh';
    u.lang = isZh ? 'zh-CN' : 'en-US';
    if (isZh && zhVoice) u.voice = zhVoice;
    if (!isZh && enVoice) u.voice = enVoice;
    u.rate = item.slow ? Math.max(0.5, speechRate * 0.7) : speechRate;
    u.pitch = 1.05;
    u.onstart = () => {
      document.body.classList.add('talking');
      if (item.onStart) item.onStart();
    };
    u.onend = () => {
      document.body.classList.remove('talking');
      if (item.onEnd) item.onEnd();
      finishCurrent();
    };
    u.onerror = () => {
      document.body.classList.remove('talking');
      finishCurrent();
    };
    synth.speak(u);
  } catch (_) {
    finishCurrent();
  }
}

function finishCurrent() {
  const prev = currentItem;
  currentItem = null;
  if (queue.length > 0) {
    const gapMs = playingSeq ? 280 : 60;
    setTimeout(() => {
      if (!currentItem && queue.length > 0) playNext();
    }, gapMs);
  } else {
    playingSeq = false;
    if (prev && prev.onQueueDone) prev.onQueueDone();
  }
}

audioEl.onplaying = () => {
  document.body.classList.add('talking');
  if (currentItem && currentItem.onStart) {
    const fn = currentItem.onStart;
    currentItem.onStart = null;
    fn();
  }
};

audioEl.onended = () => {
  document.body.classList.remove('talking');
  if (currentItem && currentItem.onEnd) {
    const fn = currentItem.onEnd;
    currentItem.onEnd = null;
    fn();
  }
  finishCurrent();
};

audioEl.onerror = () => {
  document.body.classList.remove('talking');
  const item = currentItem;
  if (item && item.usingStudio) {
    item.usingStudio = false;
    playFallbackSpeech(item);
  } else {
    finishCurrent();
  }
};

function playNext() {
  const item = queue.shift();
  if (!item) {
    currentItem = null;
    playingSeq = false;
    return;
  }
  currentItem = item;
  if (item.key && hasStudioClip(item.key)) {
    item.usingStudio = true;
    audioEl.src = `audio/${item.key}.mp3?v=${ASSET_VER}`;
    const base = isLegacySlowClip(item.key) ? 1.12 : 1.0;
    const rawRate = item.slow ? base * 0.72 : base * speechRate;
    const r = Math.max(0.55, Math.min(1.5, rawRate));
    audioEl.defaultPlaybackRate = r;
    audioEl.playbackRate = r;
    const p = audioEl.play();
    if (p && p.catch) {
      p.catch(() => {
        if (currentItem === item) {
          item.usingStudio = false;
          playFallbackSpeech(item);
        }
      });
    }
  } else {
    playFallbackSpeech(item);
  }
}

export function speakClip(key, fallbackText, opts = {}) {
  const { lang = 'en', slow = false, append = false, onStart = null, onEnd = null, onQueueDone = null } = opts;
  if (!append) {
    stopSpeech();
  }
  queue.push({ key, fallbackText, lang, slow, onStart, onEnd, onQueueDone });
  if (!currentItem) {
    playNext();
  }
}

export function playSequence(items, onQueueDone) {
  stopSpeech();
  if (!items.length) return;
  playingSeq = true;
  items.forEach((it, idx) => {
    queue.push({
      key: it.key,
      fallbackText: it.fallbackText,
      lang: it.lang || 'en',
      slow: !!it.slow,
      onStart: it.onStart || null,
      onEnd: it.onEnd || null,
      onQueueDone: idx === items.length - 1 ? onQueueDone : null,
    });
  });
  playNext();
}

// ================= Procedural WAV SFX & Cozy Music-Box BGM =================
function wavURL(samples) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF');
  dv.setUint32(4, 36 + n * 2, true);
  ws(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, SR, true);
  dv.setUint32(28, SR * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  ws(36, 'data');
  dv.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

function addTone(d, [f, st, len, vol, wave = 'sine', f2 = 0], wrap = false) {
  const n = d.length;
  const s0 = Math.round(st * SR);
  const L = Math.round(len * SR);
  let ph = 0;
  for (let i = 0; i < L; i++) {
    const k = s0 + i;
    if (k >= n && !wrap) break;
    ph += (f2 ? f + (f2 - f) * i / L : f) / SR;
    const x = ph % 1;
    const v = wave === 'tri'
      ? 4 * Math.abs(x - 0.5) - 1
      : wave === 'sq'
        ? (x < 0.5 ? 0.55 : -0.55)
        : Math.sin(2 * Math.PI * ph);
    const env = Math.min(1, i / (SR * 0.008)) * Math.pow(1 - i / L, 1.6);
    d[k % n] += v * vol * env;
  }
}

function makeWav(notes, dur) {
  const d = new Float32Array(Math.ceil(SR * dur));
  notes.forEach(t => addTone(d, t));
  return wavURL(d);
}

let seed = 13;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function addClaps(d, count, dur, vol) {
  const n = d.length;
  for (let c = 0; c < count; c++) {
    const s0 = Math.round(Math.pow(rnd(), 0.85) * dur * SR);
    const L = Math.round(SR * 0.038);
    const amp = vol * (0.5 + rnd() * 0.5);
    let lp = 0;
    for (let i = 0; i < L && s0 + i < n; i++) {
      const x = rnd() * 2 - 1;
      lp += (x - lp) * 0.5;
      d[s0 + i] += (x - lp) * amp * Math.exp(-i / (SR * 0.007));
    }
  }
  const fade = Math.round(SR * 0.6);
  for (let i = 0; i < fade && i < n; i++) d[n - 1 - i] *= i / fade;
}

function cheerWav() {
  const d = new Float32Array(Math.round(SR * 2.4));
  addClaps(d, 130, 1.9, 0.45);
  [[523, 0, 0.16, 0.22, 'tri'], [659, 0.12, 0.16, 0.22, 'tri'], [784, 0.24, 0.16, 0.24, 'tri'], [1047, 0.36, 0.55, 0.28, 'tri']]
    .forEach(t => addTone(d, t));
  return wavURL(d);
}

function flipWav() {
  const d = new Float32Array(Math.round(SR * 0.16));
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / d.length;
    const x = rnd() * 2 - 1;
    lp += (x - lp) * 0.35;
    d[i] = lp * 0.18 * Math.sin(Math.PI * t);
  }
  addTone(d, [520, 0.02, 0.08, 0.12, 'sine', 760]);
  return wavURL(d);
}

const SFX_URLS = {
  ok: makeWav([[784, 0, 0.12, 0.36, 'tri'], [1047, 0.09, 0.28, 0.4, 'sine'], [1318, 0.16, 0.3, 0.25, 'sine']], 0.5),
  bad: makeWav([[360, 0, 0.18, 0.32, 'tri', 310], [260, 0.17, 0.32, 0.34, 'tri', 210]], 0.55),
  tap: makeWav([[660, 0, 0.055, 0.22, 'sine', 820]], 0.07),
  pop: makeWav([[540, 0, 0.08, 0.28, 'sine', 920]], 0.1),
  flip: flipWav(),
  cheer: cheerWav(),
};

const SFX_POOL = {};
export function playSfx(name) {
  if (!sfxEnabled || !SFX_URLS[name]) return;
  try {
    let a = SFX_POOL[name];
    if (!a) a = SFX_POOL[name] = new Audio(SFX_URLS[name]);
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  } catch (_) {}
}

// Gentle cozy sunlit storybook waltz / music-box BGM for the home screen
function makeBgmSamples() {
  const beat = 60 / 104;
  const e = beat / 2;
  const bars = 16;
  const n = Math.round(SR * beat * 4 * bars);
  const d = new Float32Array(n);
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);

  const mel = [
    [72, 2], [76, 2], [79, 3], [76, 1], [77, 2], [76, 2], [74, 4],
    [71, 2], [74, 2], [79, 3], [74, 1], [76, 2], [74, 2], [72, 4],
    [72, 2], [76, 2], [81, 3], [79, 1], [77, 2], [76, 2], [74, 4],
    [74, 2], [76, 2], [79, 2], [74, 2], [72, 6], [0, 2],
    [76, 2], [79, 2], [84, 3], [81, 1], [79, 2], [76, 2], [77, 4],
    [74, 2], [77, 2], [81, 3], [79, 1], [76, 2], [74, 2], [72, 4],
    [69, 2], [72, 2], [77, 3], [76, 1], [74, 2], [72, 2], [71, 4],
    [72, 2], [74, 2], [76, 2], [79, 2], [76, 4], [74, 4],
  ];
  let t = 0;
  for (const [m, l] of mel) {
    if (m) {
      addTone(d, [mf(m), t * e, e * (l + 0.8), 0.14, 'sine'], true);
      addTone(d, [mf(m + 12), t * e, e * 0.9, 0.035, 'sine'], true);
    }
    t += l;
  }

  const chords = [
    [48, 4], [53, 4], [43, 4], [48, 4],
    [48, 4], [45, 3], [50, 3], [43, 4],
    [48, 4], [53, 4], [50, 3], [48, 4],
    [41, 4], [43, 4], [48, 4], [43, 4],
  ];
  const arp = [0, 7, 12, 16, 19, 16, 12, 7];
  chords.forEach(([r, th], b) => {
    const t0 = b * 4 * beat;
    arp.forEach((step, k) => {
      const note = r + (step === 16 ? 12 + th : step);
      addTone(d, [mf(note), t0 + k * e, e * 1.9, 0.04, 'tri'], true);
    });
    addTone(d, [mf(r - 12), t0, beat * 2.2, 0.14, 'sine'], true);
  });

  let peak = 0.001;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= 0.22 / peak;
  return d;
}

let bgmCtx = null;
let bgmAudio = null;
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const WA = window.AudioContext || window.webkitAudioContext;
const gapless = !!WA && (!IOS || !!navigator.audioSession);

export function updateBgm(isHomeScreen) {
  const want = musicEnabled && isHomeScreen;
  if (!want) {
    if (bgmCtx && bgmCtx.state !== 'closed') bgmCtx.suspend().catch(() => {});
    if (bgmAudio) bgmAudio.pause();
    return;
  }
  try {
    if (gapless) {
      if (!bgmCtx) {
        bgmCtx = new WA();
        const data = makeBgmSamples();
        const buf = bgmCtx.createBuffer(1, data.length, SR);
        buf.getChannelData(0).set(data);
        const src = bgmCtx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(bgmCtx.destination);
        src.start();
      }
      if (bgmCtx.state !== 'running') {
        bgmCtx.resume().then(() => {
          if (!musicEnabled || !document.getElementById('home')?.classList.contains('on')) {
            bgmCtx.suspend().catch(() => {});
          }
        }).catch(() => {});
      }
    } else {
      if (!bgmAudio) {
        bgmAudio = new Audio(wavURL(makeBgmSamples()));
        bgmAudio.loop = true;
      }
      if (bgmAudio.paused) {
        const p = bgmAudio.play();
        if (p && p.then) {
          p.then(() => {
            if (!musicEnabled || !document.getElementById('home')?.classList.contains('on')) bgmAudio.pause();
          }).catch(() => {});
        }
      }
    }
  } catch (_) {}
}
