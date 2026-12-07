// SunnyBook Audio Engine: Studio Gemini 3.8 TTS clips + WebSpeech fallback + iPad-safe WAV SFX & BGM

try {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
} catch (_) {}

const ASSET_VER = '20261207d';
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
    let v;
    if (wave === 'tri') v = 4 * Math.abs(x - 0.5) - 1;
    else if (wave === 'sq') v = x < 0.5 ? 0.55 : -0.55;
    else if (wave === 'pulse') v = x < 0.28 ? 0.52 : -0.52;
    else if (wave === 'marimba') v = Math.sin(2 * Math.PI * ph) + 0.28 * Math.sin(4 * Math.PI * ph) * Math.exp(-i / (SR * 0.06));
    else v = Math.sin(2 * Math.PI * ph);
    const env = Math.min(1, i / (SR * 0.008)) * Math.pow(1 - i / L, 1.45);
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

// Bright, catchy 32-bar G-Major children's picture-book theme song (116 BPM, ~66s seamless loop)
// Structure: A (sunny hook) -> B (lyrical breather with warm strings) -> A' (hook + sparkling bells) -> C (uplifting chorus + turnaround fill)
function makeBgmSamples() {
  const beat = 60 / 116;
  const e = beat / 2;
  const bars = 32;
  const n = Math.round(SR * beat * 4 * bars);
  const d = new Float32Array(n);
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);

  // Melody format: [midiNote (0 = rest), durationInEighths] — 64 eighths (8 bars) per section
  // G Major scale: G4=67, A4=69, B4=71, C5=72, D5=74, E5=76, F#5=78, G5=79, A5=81, B5=83
  const secA = [
    // Bar 1-2: G -> D  ("Sun-ny morn-ing, o-pen up the book!")
    [74, 1], [76, 1], [79, 2], [74, 1], [71, 1], [74, 2],
    [76, 1], [74, 1], [72, 1], [71, 1], [69, 3], [0, 1],
    // Bar 3-4: Em -> C -> D
    [71, 1], [72, 1], [74, 2], [79, 1], [76, 1], [74, 2],
    [72, 1], [74, 1], [76, 2], [74, 3], [0, 1],
    // Bar 5-6: G -> Em (bouncy climb up to high B!)
    [79, 2], [74, 1], [76, 1], [79, 1], [81, 1], [83, 2],
    [81, 1], [79, 1], [76, 2], [74, 3], [0, 1],
    // Bar 7-8: C -> D -> G (happy cadence)
    [72, 1], [76, 1], [79, 2], [78, 1], [76, 1], [74, 2],
    [71, 2], [69, 2], [67, 3], [0, 1],
  ];

  const secB = [
    // Bar 9-12: C -> G -> Am -> D (warm floating lyrical contrast)
    [76, 2], [79, 2], [81, 3], [79, 1],
    [79, 2], [76, 1], [74, 1], [71, 4],
    [72, 2], [74, 2], [76, 2], [74, 1], [72, 1],
    [74, 6], [0, 2],
    // Bar 13-16: Em -> C -> Am -> D (rising into the return of A')
    [76, 1], [79, 1], [83, 2], [81, 2], [79, 2],
    [76, 2], [72, 2], [76, 2], [79, 2],
    [81, 2], [79, 1], [76, 1], [74, 2], [72, 2],
    [74, 4], [76, 2], [78, 2],
  ];

  const secC = [
    // Bar 25-28: C -> D -> G -> Em (joyful uplifting finale chorus)
    [79, 2], [76, 2], [79, 1], [81, 1], [83, 2],
    [81, 2], [78, 2], [74, 4],
    [79, 1], [81, 1], [83, 2], [86, 2], [83, 2],
    [79, 6], [0, 2],
    // Bar 29-32: C -> Am -> D -> G/D turnaround right back into Bar 1!
    [76, 2], [79, 2], [81, 2], [79, 2],
    [76, 2], [72, 2], [74, 2], [76, 2],
    [74, 2], [71, 2], [74, 2], [79, 2],
    [81, 2], [78, 1], [76, 1], [74, 1], [71, 1], [72, 1], [74, 1],
  ];

  // Lead voice: crisp warm pulse + gentle marimba harmonic body so the hook is vivid & cheerful
  let t = 0;
  [secA, secB, secA, secC].forEach((sec, si) => {
    const isB = si === 1;
    for (const [m, len] of sec) {
      if (m) {
        const dur = e * (len + 0.55);
        addTone(d, [mf(m), t * e, dur, isB ? 0.11 : 0.135, 'pulse'], true);
        addTone(d, [mf(m), t * e, dur * 1.1, isB ? 0.095 : 0.11, 'marimba'], true);
      }
      t += len;
    }
  });

  // Chord progression per bar: [rootMidi, thirdInterval (4=maj, 3=min)]
  // G=55, D=50, Em=52, C=48, Am=45
  const cA = [[55, 4], [50, 4], [52, 3], [48, 4], [55, 4], [52, 3], [48, 4], [55, 4]];
  const cB = [[48, 4], [55, 4], [45, 3], [50, 4], [52, 3], [48, 4], [45, 3], [50, 4]];
  const cC = [[48, 4], [50, 4], [55, 4], [52, 3], [48, 4], [45, 3], [55, 4], [50, 4]];
  const allChords = [...cA, ...cB, ...cA, ...cC];

  // Soft warm string pad for B & C sections
  const addPad = (m, t0, len, vol) => {
    const f = mf(m);
    const s0 = Math.round(t0 * SR);
    const L = Math.round(len * SR);
    const at = SR * 0.3;
    const rl = SR * 0.4;
    const w = (2 * Math.PI * f) / SR;
    for (let i = 0; i < L; i++) {
      const env = Math.min(1, i / at, (L - i) / rl);
      d[(s0 + i) % n] += (Math.sin(w * i) + 0.65 * Math.sin(w * 1.0035 * i)) * vol * env;
    }
  };

  // Crisp light hand-clap
  const addClap = (t0, vol) => {
    const s0 = Math.round(t0 * SR);
    let lp = 0;
    for (let j = 0; j < SR * 0.075; j++) {
      const x = rnd() * 2 - 1;
      lp += (x - lp) * 0.58;
      d[(s0 + j) % n] += (x - lp) * vol * Math.exp(-j / (SR * 0.017));
    }
  };

  const arp = [0, 7, 12, 16, 19, 16, 12, 7];
  allChords.forEach(([r, th], b) => {
    const t0 = b * 4 * beat;
    const sec = b >> 3; // 0=A, 1=B, 2=A', 3=C
    const light = sec === 1;

    // Bouncy arpeggio accompaniment
    arp.forEach((step, k) => {
      const note = r + (step === 16 ? 12 + th : step);
      addTone(d, [mf(note), t0 + k * e, e * 1.75, light ? 0.032 : 0.044, 'tri'], true);
    });

    // Warm pads in B and C
    if (sec === 1 || sec === 3) {
      [0, th, 7].forEach(iv => addPad(r + 12 + iv, t0, beat * 4 + 0.2, 0.018));
    }

    // Walking bouncy triangle bass on beats 1 & 3 (+ octave hop on 4-and in A' & C)
    [0, 2].forEach(q => addTone(d, [mf(r - 12), t0 + q * beat, beat * 1.15, light ? 0.19 : 0.25, 'tri'], true));
    if (sec >= 2) {
      addTone(d, [mf(r), t0 + 3.5 * beat, e * 1.1, 0.13, 'tri'], true);
    }

    // Ukulele-like offbeat chord strums on beats 2 & 4
    [1, 3].forEach(q => {
      [0, th, 7].forEach(iv => addTone(d, [mf(r + 12 + iv), t0 + q * beat, beat * 0.45, 0.045, 'sine'], true));
    });

    // Soft kick drum (beats 1 & 3, lighter in B)
    (light ? [0] : [0, 2]).forEach(q => addTone(d, [145, t0 + q * beat, 0.13, 0.28, 'sine', 46], true));

    // Cheerful claps on beats 2 & 4 (rest in B so section B breathes)
    if (!light) {
      [1, 3].forEach(q => addClap(t0 + q * beat, sec === 0 ? 0.055 : 0.075));
    }

    // Sparkling high glockenspiel bells in Section A' (bars 16-23)
    if (sec === 2) {
      [1, 3, 5, 7].forEach((k, j) => {
        const bellNote = r + 24 + [0, th, 7, 12][j];
        addTone(d, [mf(bellNote), t0 + k * e, 0.36, 0.055, 'sine'], true);
      });
    }
  });

  // Gentle off-beat shaker groove
  for (let i = 0; i < bars * 8; i++) {
    if (i % 2 === 1) {
      const s0 = Math.round(i * e * SR);
      for (let j = 0; j < SR * 0.028; j++) {
        d[(s0 + j) % n] += (rnd() * 2 - 1) * 0.042 * Math.exp(-j / (SR * 0.008));
      }
    }
  }

  // Playful little snare/shaker turnaround fill on the last half-bar leading back into Bar 1
  [5, 6, 7].forEach(k => {
    const s0 = Math.round(((bars - 1) * 8 + k) * e * SR);
    for (let j = 0; j < SR * 0.055; j++) {
      d[(s0 + j) % n] += (rnd() * 2 - 1) * 0.085 * Math.exp(-j / (SR * 0.018));
    }
  });

  let peak = 0.001;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= 0.30 / peak;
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
