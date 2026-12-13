import { LEVEL_INFO, STAGES, STATIONS, BOOKS, PRAISES_EN, WIN_LINES } from './books.js?v=20261213e';
import {
  JP_LEVEL_INFO,
  JP_STAGES,
  JP_STATIONS,
  JP_BOOKS,
  JP_KW_META,
  PRAISES_JP,
  WIN_LINES_JP,
} from './books_jp.js?v=20261213e';
import { KANA_ROWS, ALL_KANA, KANA_BY_ID } from './kana_jp.js?v=20261213e';
import {
  setAudioSettings,
  speakClip,
  playSequence,
  stopSpeech,
  prefetchClip,
  playSfx,
  updateBgm,
} from './audio.js?v=20261213e';
import { initSunnyBuddy } from './buddy.js?v=20261213e';
import {
  initOfflineSupport,
  onOfflineStatus,
  getOfflineStatus,
  startOfflineDownload,
  pauseOfflineDownload,
  clearOfflineCache,
} from './offline.js?v=20261213e';

const COURSES = {
  en: {
    id: 'en',
    lang: 'en',
    name: '阳光英语',
    shortSub: 'RAZ Level A',
    icon: '☀️',
    brandSub: '阳光绘本英语 · RAZ Level A',
    heroPill: '✨ RAZ Level A 精绘体系 · 双语原声',
    levelInfo: LEVEL_INFO,
    stages: STAGES,
    stations: STATIONS,
    books: BOOKS,
    praises: PRAISES_EN,
    winLines: WIN_LINES,
  },
  jp: {
    id: 'jp',
    lang: 'jp',
    name: '阳光日语',
    shortSub: '零基础试学',
    icon: '🌸',
    brandSub: '阳光绘本日语 · 零基础启蒙',
    heroPill: JP_LEVEL_INFO.pill,
    levelInfo: JP_LEVEL_INFO,
    stages: JP_STAGES,
    stations: JP_STATIONS,
    books: JP_BOOKS,
    praises: PRAISES_JP,
    winLines: WIN_LINES_JP,
  },
};

const STORAGE_KEY = 'sunny-book-v1';
const DEFAULT_STATE = {
  course: 'en',
  done: {}, // { [bookId]: number_of_completed_stations }
  kanaSeen: {}, // { [kanaId]: 1 }
  kanaRowsDone: {}, // { [rowId]: 1 }
  xp: 0,
  streak: 0,
  lastDay: '',
  stage: 'all',
  stageByCourse: { en: 'all', jp: 'jp1' },
  lastBookId: '',
  lastStIdx: 0,
  lastByCourse: { en: { bookId: '', stIdx: 0 }, jp: { bookId: '', stIdx: 0 } },
  set: {
    showZh: true,
    showRomaji: true,
    showKatakana: false,
    hideListenText: false,
    rate: 1.0,
    sfx: true,
    music: true,
    unlockAll: false,
  },
};

let state = loadState();
let lesson = null;
let activeKanaId = 'a';
let lastPraiseIdx = -1;
let lastWinIdx = -1;
let toastTimer = 0;
let pendingAutoScrollBookId = '';
let userScrolledHome = false;

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = arr => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const todayStr = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const getCourse = (id = state.course) => COURSES[id] || COURSES.en;
const isJpBook = book => !!(book && book.lang === 'jp');
const primaryClipKey = (book, id) => (isJpBook(book) ? id : `en_${id}`);
const zhClipKey = id => `zh_${id}`;
const kwKey = (kw, book) => {
  if (isJpBook(book)) return JP_KW_META[kw]?.key || '';
  return 'kw_' + kw.toLowerCase().replace(/\s+/g, '_');
};
const kwRomaji = (kw, book) => (isJpBook(book) ? (JP_KW_META[kw]?.romaji || '') : '');
const bookLang = book => (isJpBook(book) ? 'jp' : 'en');

const SPK_ICON = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>`;

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const lastByCourse = {
      en: { bookId: raw.lastBookId || '', stIdx: raw.lastStIdx || 0, ...(raw.lastByCourse?.en || {}) },
      jp: { bookId: '', stIdx: 0, ...(raw.lastByCourse?.jp || {}) },
    };
    const stageByCourse = {
      en: raw.stage || 'all',
      jp: 'jp1',
      ...(raw.stageByCourse || {}),
    };
    if (!JP_STAGES.some(s => s.id === stageByCourse.jp)) {
      stageByCourse.jp = 'jp1';
    }
    return {
      ...DEFAULT_STATE,
      ...raw,
      course: raw.course === 'jp' ? 'jp' : 'en',
      done: { ...(raw.done || {}) },
      kanaSeen: { ...(raw.kanaSeen || {}) },
      kanaRowsDone: { ...(raw.kanaRowsDone || {}) },
      lastByCourse,
      stageByCourse,
      set: { ...DEFAULT_STATE.set, ...(raw.set || {}) },
    };
  } catch (_) {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}

function syncAudioSettings() {
  setAudioSettings({
    sfx: state.set.sfx,
    music: state.set.music,
    rate: typeof state.set.rate === 'number' ? state.set.rate : 1.0,
  });
}

function showScreen(id, { scrollTop = true } = {}) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  if (scrollTop) window.scrollTo(0, 0);
  updateBgm(id === 'home');
}

function getResumeTarget(course = getCourse()) {
  const books = course.books;
  const stations = course.stations;
  const hasAnyDone = books.some(b => (state.done?.[b.id] || 0) > 0);
  const lastRec = state.lastByCourse?.[course.id] || { bookId: '', stIdx: 0 };
  if (!lastRec.bookId && !hasAnyDone) return null;

  const findNextUnfinished = startIdx => {
    for (let offset = 0; offset < books.length; offset++) {
      const bi = (startIdx + offset) % books.length;
      const c = Math.min(state.done[books[bi].id] || 0, stations.length);
      if (c < stations.length) {
        return { bookIdx: bi, book: books[bi], stIdx: c, allCleared: false };
      }
    }
    return null;
  };

  if (lastRec.bookId) {
    const lastIdx = books.findIndex(b => b.id === lastRec.bookId);
    if (lastIdx >= 0) {
      const lastBook = books[lastIdx];
      const c = Math.min(state.done[lastBook.id] || 0, stations.length);
      if (c < stations.length) {
        return { bookIdx: lastIdx, book: lastBook, stIdx: c, allCleared: false };
      }
      const next = findNextUnfinished((lastIdx + 1) % books.length);
      if (next) return next;
      return { bookIdx: lastIdx, book: lastBook, stIdx: 0, allCleared: true };
    }
  }

  let inProgressIdx = -1;
  let lastCompletedIdx = -1;
  for (let i = 0; i < books.length; i++) {
    const c = Math.min(state.done[books[i].id] || 0, stations.length);
    if (c > 0 && c < stations.length && inProgressIdx === -1) inProgressIdx = i;
    if (c >= stations.length) lastCompletedIdx = i;
  }
  if (inProgressIdx >= 0) {
    const b = books[inProgressIdx];
    return { bookIdx: inProgressIdx, book: b, stIdx: state.done[b.id] || 0, allCleared: false };
  }
  if (lastCompletedIdx >= 0) {
    const next = findNextUnfinished((lastCompletedIdx + 1) % books.length);
    if (next) return next;
    const b = books[lastCompletedIdx];
    return { bookIdx: lastCompletedIdx, book: b, stIdx: 0, allCleared: true };
  }
  return null;
}

function scrollToBookCard(bookId, { smooth = false } = {}) {
  const card = document.querySelector(`.book-card[data-book-id="${CSS.escape(bookId)}"]`);
  if (!card) return false;
  const topbar = document.querySelector('.topbar');
  const offset = (topbar ? topbar.getBoundingClientRect().height : 64) + 16;
  const top = Math.max(0, card.getBoundingClientRect().top + window.scrollY - offset);
  window.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  return true;
}

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 1900);
}

function highlightKw(text, kw, clickable = false, isJp = false) {
  const safe = esc(text);
  if (!kw) return safe;
  const escapedKw = esc(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cls = 'kw-pill';
  const attr = clickable ? ` data-kw="${esc(kw)}" title="点我听单词"` : '';
  const hasNonAscii = isJp || /[^\x00-\x7F]/.test(kw);
  const re = hasNonAscii ? new RegExp(`(${escapedKw})`) : new RegExp(`\\b(${escapedKw})\\b`, 'i');
  return safe.replace(re, `<span class="${cls}"${attr}>$1</span>`);
}

function sayControls({ showZhBtn = false, isJp = false } = {}) {
  const label = isJp ? '朗读日语' : '朗读英文';
  return `
    <button class="spk-btn main" data-say aria-label="${label}" title="再听一遍">${SPK_ICON}</button>
    <button class="spk-btn slow" data-slow aria-label="慢速朗读" title="慢速听">🐢</button>
    ${showZhBtn ? `<button class="spk-btn zh-btn" data-say-zh aria-label="听中文" title="听绘本姐姐读中文">🔊 中文</button>` : ''}
  `;
}

// ================= Gojuon (五十音乐园) Renderer & Interactive Tools =================
function highlightKanaInWord(word, kanaChar) {
  const safe = esc(word);
  const target = esc(kanaChar);
  const idx = safe.indexOf(target);
  if (idx < 0) return safe;
  return `${safe.slice(0, idx)}<span class="kw-pill">${target}</span>${safe.slice(idx + target.length)}`;
}

function renderKanaSpotlightHtml(k) {
  const row = KANA_ROWS.find(r => r.id === k.rowId) || KANA_ROWS[0];
  const kPrimary = !!state.set.showKatakana;
  const bigChar = kPrimary ? k.k : k.h;
  const smallChar = kPrimary ? k.h : k.k;
  const smallLabel = kPrimary ? '平假名' : '片假名';
  const rowLabel = kPrimary ? `${row.cols[0].k}行` : row.name;
  return `
    <div class="kana-spot-inner" style="--kc:${k.color};--kcd:${k.colorDark};--ksoft:${k.colorSoft}">
      <button class="kana-hero-char jp-text" data-kana-say="${k.id}" title="点我听发音">
        <span class="kh-h">${esc(bigChar)}</span>
        <span class="kh-meta">
          <span class="kh-r">${esc(k.r)}</span>
          <span class="kh-k" title="${smallLabel}">${esc(smallChar)}</span>
        </span>
      </button>

      <div class="kana-spot-info">
        <div class="kana-spot-row-tag">${esc(rowLabel)} · ${esc(row.romaji)}</div>
        <div class="kana-spot-word">
          <span class="ks-emoji">${k.emoji}</span>
          <div>
            <div class="ks-jp jp-text">${highlightKanaInWord(k.word, k.h)}</div>
            <div class="ks-sub"><span>${esc(k.wr)}</span> · ${esc(k.zh)}</div>
          </div>
        </div>
        <div class="kana-spot-btns">
          <button class="k-btn primary" data-kana-say="${k.id}">🔊 听发音</button>
          <button class="k-btn" data-kana-slow="${k.id}">🐢 慢速</button>
          <button class="k-btn" data-kana-word="${k.id}">💬 听例词</button>
          <button class="k-btn trace" data-kana-trace="${k.id}">✍️ 描一描</button>
          <button class="k-btn" data-kana-play-row="${k.rowId}">▶ 读${esc(rowLabel)}</button>
        </div>
        <div class="kana-spot-games">
          <button class="k-game-btn" data-kana-game="listen" data-row="${k.rowId}">🎧 ${esc(rowLabel)}听音闯关</button>
          <button class="k-game-btn alt" data-kana-game="match" data-row="${k.rowId}">🧩 ${esc(rowLabel)}例词配对</button>
        </div>
      </div>
    </div>
  `;
}

function renderKanaSectionHtml() {
  const seenCount = Object.keys(state.kanaSeen || {}).filter(id => KANA_BY_ID[id]).length;
  const rowsCleared = Object.keys(state.kanaRowsDone || {}).length;
  const cur = KANA_BY_ID[activeKanaId] || ALL_KANA[0];
  const kPrimary = !!state.set.showKatakana;
  const showR = !!state.set.showRomaji;

  const rowsHtml = KANA_ROWS.map(row => {
    const done = !!state.kanaRowsDone?.[row.id];
    const rowLabel = kPrimary ? `${row.cols[0].k}行` : row.name;
    return `
      <div class="kana-row" style="--kc:${row.color};--kcd:${row.colorDark};--ksoft:${row.colorSoft}">
        <button class="kana-row-label${done ? ' done' : ''}" data-kana-play-row="${row.id}" title="点我连读${esc(rowLabel)}">
          <span class="krl-name jp-text">${esc(rowLabel)}</span>
          <span class="krl-sub">${done ? '★ 已通关' : '▶ 连读'}</span>
        </button>
        ${row.cols.map(c => {
          if (!c) return '<div class="kana-empty" aria-hidden="true"></div>';
          const isCur = c.id === cur.id;
          const isSeen = !!state.kanaSeen?.[c.id];
          const bigC = kPrimary ? c.k : c.h;
          const smallC = kPrimary ? c.h : c.k;
          return `
            <button class="kana-tile${isCur ? ' active' : ''}${isSeen ? ' seen' : ''}" data-kana-id="${c.id}">
              <span class="kt-k jp-text">${esc(smallC)}</span>
              <span class="kt-h jp-text">${esc(bigC)}</span>
              ${showR ? `<span class="kt-r">${esc(c.r)}</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>
    `;
  }).join('');

  return `
    <section class="kana-studio" id="kanaStudio">
      <div class="stage-divider">
        <div class="stage-divider-top">
          <span class="stage-divider-name">🔤 五十音乐园 · ${kPrimary ? 'カタカナ（片假名大 / 平假名小）' : 'ひらがな（平假名大 / 片假名小）'}</span>
          <span class="stage-divider-badge" id="kanaProgBadge">已点读 ${seenCount}/46 · 通关 ${rowsCleared}/10 行</span>
        </div>
        <div class="stage-divider-desc">点任意假名听东京母语发音，点「描一描」手写临摹，或按行闯关挑战听音找假名！</div>
      </div>

      <div class="kana-toolbar">
        <button class="mini-toggle${kPrimary ? ' on' : ''}" data-toggle-katakana>${kPrimary ? '🔤 片假名大 · 平假名小' : '🔤 平假名大 · 片假名小'}</button>
        <button class="mini-toggle" data-kana-game="listen" data-row="all">🌟 全表随机 10 音听音挑战</button>
        <button class="mini-toggle" data-kana-game="match" data-row="all">🎯 全表例词配对挑战</button>
      </div>

      <div class="kana-spotlight" id="kanaSpotlight">
        ${renderKanaSpotlightHtml(cur)}
      </div>

      <div class="kana-chart">
        <div class="kana-col-heads">
          <span>行</span><span>a</span><span>i</span><span>u</span><span>e</span><span>o</span>
        </div>
        ${rowsHtml}
      </div>
    </section>
  `;
}

function selectKanaTile(id, { speak = true } = {}) {
  const k = KANA_BY_ID[id];
  if (!k) return;
  activeKanaId = id;
  if (!state.kanaSeen) state.kanaSeen = {};
  const isNew = !state.kanaSeen[id];
  state.kanaSeen[id] = 1;
  if (isNew) saveState();

  document.querySelectorAll('.kana-tile').forEach(el => {
    const match = el.dataset.kanaId === id;
    el.classList.toggle('active', match);
    if (match) el.classList.add('seen');
  });

  const spot = $('#kanaSpotlight');
  if (spot) spot.innerHTML = renderKanaSpotlightHtml(k);

  const badge = $('#kanaProgBadge');
  if (badge) {
    const seenCount = Object.keys(state.kanaSeen).filter(x => KANA_BY_ID[x]).length;
    const rowsCleared = Object.keys(state.kanaRowsDone || {}).length;
    badge.textContent = `已点读 ${seenCount}/46 · 通关 ${rowsCleared}/10 行`;
  }

  if (speak) {
    speakClip(`jp_k_${k.id}`, k.h, { lang: 'jp' });
  }
}

function playKanaRow(rowId) {
  const row = KANA_ROWS.find(r => r.id === rowId);
  if (!row) return;
  const items = row.cols.filter(Boolean);
  playSequence(
    items.map(k => ({
      key: `jp_k_${k.id}`,
      fallbackText: k.h,
      lang: 'jp',
      onStart: () => {
        selectKanaTile(k.id, { speak: false });
        document.querySelectorAll('.kana-tile').forEach(el => {
          el.classList.toggle('speaking', el.dataset.kanaId === k.id);
        });
      },
    })),
    () => {
      document.querySelectorAll('.kana-tile.speaking').forEach(el => el.classList.remove('speaking'));
    }
  );
}

function openKanaTracer(kanaId) {
  const k = KANA_BY_ID[kanaId] || ALL_KANA[0];
  activeKanaId = k.id;
  const kPrimary = !!state.set.showKatakana;
  const bigChar = kPrimary ? k.k : k.h;
  const smallChar = kPrimary ? k.h : k.k;
  const idx = ALL_KANA.findIndex(x => x.id === k.id);
  const prevId = ALL_KANA[(idx - 1 + ALL_KANA.length) % ALL_KANA.length].id;
  const nextId = ALL_KANA[(idx + 1) % ALL_KANA.length].id;

  openModal(`
    <div class="trace-head">
      <h3 class="jp-text">✍️ 描一描：${esc(bigChar)} <small>(${esc(k.r)} · ${esc(smallChar)})</small></h3>
      <button class="k-btn primary" id="traceSay">🔊 听发音</button>
    </div>
    <p class="trace-sub">${k.emoji} <b class="jp-text">${esc(k.word)}</b>（${esc(k.wr)} · ${esc(k.zh)}）— 用手指或鼠标顺着浅色字形写一写吧！</p>
    <div class="trace-wrap" style="--kc:${k.color};--kcd:${k.colorDark};--ksoft:${k.colorSoft}">
      <canvas id="traceCanvas" width="280" height="280"></canvas>
    </div>
    <div class="trace-nav-row">
      <button class="k-btn" id="tracePrev">← 上一个</button>
      <button class="k-btn" id="traceClear">🧹 清空重写</button>
      <button class="k-btn" id="traceNext">下一个 →</button>
    </div>
    <div class="sheet-btns">
      <button class="btn ghost" data-close>返回</button>
      <button class="btn" id="traceDone">🎉 写好啦！</button>
    </div>
  `);

  speakClip(`jp_k_${k.id}`, k.h, { lang: 'jp' });

  const canvas = $('#traceCanvas');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const SIZE = 280;
  canvas.width = SIZE * dpr;
  canvas.height = SIZE * dpr;
  canvas.style.width = `${SIZE}px`;
  canvas.style.height = `${SIZE}px`;
  ctx.scale(dpr, dpr);

  let hasDrawn = false;
  function drawGuide() {
    hasDrawn = false;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Practice dashed cross grid
    ctx.save();
    ctx.strokeStyle = '#eadfce';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(SIZE / 2, 12);
    ctx.lineTo(SIZE / 2, SIZE - 12);
    ctx.moveTo(12, SIZE / 2);
    ctx.lineTo(SIZE - 12, SIZE / 2);
    ctx.stroke();
    ctx.restore();

    // Ghosted guide character
    ctx.save();
    ctx.fillStyle = 'rgba(255, 107, 154, 0.22)';
    ctx.font = '900 198px "Hiragino Maru Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bigChar, SIZE / 2, SIZE / 2 + 12);
    ctx.restore();
  }
  drawGuide();

  let drawing = false;
  let lastPt = null;
  const getPt = e => {
    const rect = canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * SIZE, y: ((e.clientY - rect.top) / rect.height) * SIZE };
  };

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    drawing = true;
    hasDrawn = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    lastPt = getPt(e);
    ctx.beginPath();
    ctx.fillStyle = k.color;
    ctx.arc(lastPt.x, lastPt.y, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drawing) return;
    e.preventDefault();
    const pt = getPt(e);
    ctx.save();
    ctx.strokeStyle = k.color;
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPt.x, lastPt.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    lastPt = pt;
  });
  const stopDraw = () => { drawing = false; lastPt = null; };
  canvas.addEventListener('pointerup', stopDraw);
  canvas.addEventListener('pointercancel', stopDraw);

  $('#traceSay').onclick = () => speakClip(`jp_k_${k.id}`, k.h, { lang: 'jp' });
  $('#traceClear').onclick = () => { playSfx('tap'); drawGuide(); };
  $('#tracePrev').onclick = () => { playSfx('tap'); openKanaTracer(prevId); };
  $('#traceNext').onclick = () => { playSfx('tap'); openKanaTracer(nextId); };
  $('#traceDone').onclick = () => {
    if (!hasDrawn) {
      showToast('先用手指或鼠标描一描再点完成哦 ✍️');
      return;
    }
    const praise = pickPraise(PRAISES_JP);
    playSfx('ok');
    popCelebration(praise.text);
    speakClip(praise.id, praise.text, { lang: 'jp' });
    state.xp += 5;
    saveState();
    $('#hXp span').textContent = state.xp;
    showToast(`太棒啦！学会写「${bigChar}」了，获得 ⭐ +5`);
  };
}

function startKanaGame(mode, rowId = 'row_a') {
  stopSpeech();
  const isAll = rowId === 'all';
  const row = isAll ? null : KANA_ROWS.find(r => r.id === rowId);
  const pool = isAll ? ALL_KANA : (row ? row.cols.filter(Boolean) : ALL_KANA.slice(0, 5));
  const targets = isAll ? shuffle(pool).slice(0, 10) : shuffle(pool);

  const steps = targets.map(kana => {
    const sameRowOthers = pool.filter(x => x.id !== kana.id);
    const otherPool = ALL_KANA.filter(x => x.id !== kana.id && !sameRowOthers.includes(x));
    const distractors = [...shuffle(sameRowOthers), ...shuffle(otherPool)].slice(0, 3);
    const opts = shuffle([kana, ...distractors]);
    return {
      type: mode === 'match' ? 'kana_match' : 'kana_listen',
      kana,
      opts,
      ansIdx: opts.indexOf(kana),
    };
  });

  const title = isAll
    ? (mode === 'match' ? '全表例词配对挑战' : '全表 10 音听音挑战')
    : `${row.name} · ${mode === 'match' ? '例词配对' : '听音找假名'}`;

  lesson = {
    isKanaGame: true,
    kanaMode: mode,
    rowId,
    row,
    course: COURSES.jp,
    book: { id: 'jp_kana', lang: 'jp', title, titleZh: '五十音乐园', cover: 'jp_grt_konnichiwa.webp' },
    station: { id: mode, name: mode === 'match' ? '例词配对' : '听音找假名', icon: mode === 'match' ? '🧩' : '🎧' },
    steps,
    i: 0,
    ok: 0,
    bad: 0,
    combo: 0,
    bestCombo: 0,
    retried: new Set(),
    sel: null,
    checked: false,
  };

  PRAISES_JP.forEach(p => prefetchClip(p.id));
  showScreen('lesson');
  renderStep();
}

// ================= Home Screen =================
function totalProgress(course = getCourse()) {
  let done = 0;
  let total = course.books.length * course.stations.length;
  for (const b of course.books) {
    done += Math.min(state.done[b.id] || 0, course.stations.length);
  }
  return [done, total];
}

function renderHome({ focusResume = false } = {}) {
  const course = getCourse();
  const isJp = course.id === 'jp';
  const [done, total] = totalProgress(course);

  document.body.classList.toggle('theme-jp', isJp);
  const brandBadge = $('#brandBadge');
  const brandSub = $('#brandSub');
  if (brandBadge) brandBadge.textContent = course.icon;
  if (brandSub) brandSub.textContent = course.brandSub;
  document.querySelectorAll('#topLangSwitch [data-course]').forEach(btn => {
    const active = btn.dataset.course === course.id;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  $('#hXp span').textContent = state.xp;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const streakActive = state.lastDay === todayStr() || state.lastDay === todayStr(y);
  $('#hStreak span').textContent = state.streak;
  $('#hStreak').classList.toggle('off', !streakActive);
  $('#hMusic').classList.toggle('off', !state.set.music);

  const resume = getResumeTarget(course);
  const activeStageRaw = state.stageByCourse?.[course.id] || 'all';
  if (focusResume && resume && activeStageRaw !== 'all' && activeStageRaw !== resume.book.stage) {
    state.stageByCourse[course.id] = resume.book.stage;
    saveState();
  }

  const courseSwitchHtml = `
    <nav class="course-switch" aria-label="选择学科">
      ${Object.values(COURSES).map(c => {
        const [cd, ct] = totalProgress(c);
        const on = c.id === course.id;
        return `
          <button class="course-pill${on ? ' on' : ''}${c.id === 'jp' ? ' jp' : ''}" data-course="${c.id}">
            <span class="cp-ico">${c.icon}</span>
            <span class="cp-body">
              <b>${esc(c.name)}</b>
              <small>${esc(c.shortSub)} · ${c.books.length} ${c.id === 'jp' ? '课' : '单元'}</small>
            </span>
            <span class="cp-prog">${cd}/${ct}</span>
          </button>
        `;
      }).join('')}
    </nav>
  `;

  const defaultStage = course.stages[0]?.id || 'all';
  let activeStage = state.stageByCourse?.[course.id] || defaultStage;
  if (!course.stages.some(s => s.id === activeStage)) {
    activeStage = defaultStage;
    if (!state.stageByCourse) state.stageByCourse = { en: 'all', jp: 'jp1' };
    state.stageByCourse[course.id] = activeStage;
    saveState();
  }
  const stageTabsHtml = course.stages.length >= 2 ? `
    <nav class="stage-tabs" aria-label="阶段筛选">
      ${course.stages.map(st => `
        <button class="stage-tab${activeStage === st.id ? ' on' : ''}" data-stage="${st.id}">
          ${esc(st.name)} <small>${esc(st.badge)}</small>
        </button>
      `).join('')}
    </nav>
  ` : '';

  const resumeBannerHtml = resume ? `
    <section class="resume-bar" style="--bc:${resume.book.color};--bcd:${resume.book.colorDark};--bsoft:${resume.book.colorSoft}">
      <img class="resume-thumb" src="images/${resume.book.cover}" alt="${esc(resume.book.title)}">
      <div class="resume-info">
        <div class="resume-tag">${resume.allCleared ? '🎉 本馆已通关 · 去复习' : '📍 上次学到这里'}</div>
        <div class="resume-title">${esc(resume.book.badge)} · ${esc(resume.book.titleZh)}</div>
        <div class="resume-next">下一关：${course.stations[resume.stIdx].icon} ${esc(course.stations[resume.stIdx].name)}（${esc(course.stations[resume.stIdx].en)}）</div>
      </div>
      <div class="resume-actions">
        <button class="resume-go" data-resume-go="${resume.bookIdx}" data-resume-st="${resume.stIdx}">▶ 继续学习</button>
        <button class="resume-loc" data-resume-loc="${esc(resume.book.id)}" title="定位到这本绘本">定位</button>
      </div>
    </section>
  ` : '';

  const stageMeta = Object.fromEntries(course.stages.map(st => [st.id, st]));
  let lastStage = '';

  const booksHtml = course.books.map((book, bi) => {
    if (activeStage !== 'all' && book.stage !== activeStage) return '';
    let dividerHtml = '';
    if (book.stage !== lastStage) {
      lastStage = book.stage;
      const sm = stageMeta[book.stage];
      if (sm) {
        dividerHtml = `
          <div class="stage-divider">
            <div class="stage-divider-top">
              <span class="stage-divider-name">${esc(sm.name)}</span>
              <span class="stage-divider-badge">${esc(sm.badge)}</span>
            </div>
            ${sm.desc ? `<div class="stage-divider-desc">${esc(sm.desc)}</div>` : ''}
          </div>
        `;
      }
    }
    const completed = Math.min(state.done[book.id] || 0, course.stations.length);
    const allDone = completed >= course.stations.length;
    const isResumeCard = !!(resume && resume.book.id === book.id);
    const stationsHtml = course.stations.map((st, si) => {
      let cls = 'locked';
      if (si < completed) cls = 'done';
      else if (si === completed) cls = 'cur';
      const isOpen = cls !== 'locked' || state.set.unlockAll;
      return `
        <button class="station-btn ${cls}${cls === 'locked' && state.set.unlockAll ? ' open' : ''}"
                data-book="${bi}" data-st="${si}" data-open="${isOpen ? 1 : 0}">
          <span class="st-ico">${st.icon}</span>
          <span class="st-name">${st.name}</span>
          <span class="st-sub">${st.en}</span>
        </button>
      `;
    }).join('');

    return `${dividerHtml}
      <article class="book-card${isResumeCard ? ' resume-target' : ''}" data-book-id="${esc(book.id)}" style="--bc:${book.color};--bcd:${book.colorDark};--bsoft:${book.colorSoft}">
        <div class="book-top">
          <div class="book-cover-wrap">
            <img src="images/${book.cover}" alt="${esc(book.title)}" loading="lazy">
            ${allDone ? '<span class="book-ribbon">★ 已通关</span>' : ''}
          </div>
          <div class="book-meta">
            <div class="book-badge-row">
              <span class="book-badge">${esc(book.badge)}</span>
              ${isResumeCard ? '<span class="resume-pill">📍 接着这里学</span>' : ''}
            </div>
            <h2 class="book-title${isJp ? ' jp-text' : ''}">${esc(book.title)}</h2>
            <div class="book-zh">${esc(book.titleZh)} · ${book.pages.length} 页精绘插画</div>
            <div class="book-focus${isJp ? ' jp-text' : ''}">核心词：${esc(book.focus)}</div>
          </div>
        </div>
        <div class="station-trail">${stationsHtml}</div>
      </article>
    `;
  }).join('');

  const showKanaSection = isJp && activeStage === 'kana';
  const showBooksSection = !isJp || activeStage !== 'kana';

  const demoNoteHtml = isJp
    ? `🌸 <b>阳光日语启蒙馆</b>：内置 46 个基础平假名五十音乐园（点读、手写描红、分行列听音/配对闯关）+ 5 课零基础情景绘本，东京母语原声 + 中文伴读，轻松开口说日语！`
    : `💡 当前已上线 <b>${BOOKS.length}</b> 个 RAZ Level A 精绘单元（目标扩充至 60–80 单元，之后继续向 Level B 进阶）。每本第 1 关「听绘本」支持左右滑动/点两侧箭头翻页，右上角 ⚙️ 可调语速与解锁全部。`;

  $('#homeMain').innerHTML = `
    ${courseSwitchHtml}

    <section class="level-hero${isJp ? ' jp-hero' : ''}">
      <div class="hero-row">
        <div>
          <span class="hero-pill">${esc(course.heroPill)}</span>
          <h1>${esc(course.levelInfo.title)}</h1>
          <p>${esc(course.levelInfo.subtitle)}</p>
        </div>
        <div class="hero-score">${done} / ${total} 关</div>
      </div>
      <div class="hero-bar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
    </section>

    ${resumeBannerHtml}

    <div class="offline-bar" id="offlineBar"></div>

    ${stageTabsHtml}
    ${showKanaSection ? renderKanaSectionHtml() : ''}
    ${showBooksSection ? `<div class="books-list">${booksHtml}</div>` : ''}

    <div class="demo-note">${demoNoteHtml}</div>
  `;

  const shouldFocus = !!(focusResume && resume && !isJp);
  showScreen('home', { scrollTop: !shouldFocus });
  renderOfflineBar(getOfflineStatus());

  if (shouldFocus) {
    pendingAutoScrollBookId = resume.book.id;
    userScrolledHome = false;
    requestAnimationFrame(() => {
      scrollToBookCard(resume.book.id, { smooth: false });
    });
  } else {
    pendingAutoScrollBookId = '';
  }
}

function renderOfflineBar(st) {
  const bar = $('#offlineBar');
  if (bar) {
    if (!st.supported) {
      bar.innerHTML = '';
      bar.className = 'offline-bar hide';
    } else {
      const pct = st.total ? Math.min(100, Math.round((st.cached / st.total) * 100)) : 0;
      if (st.state === 'done') {
        bar.className = 'offline-bar done';
        bar.innerHTML = `
          <div class="off-row">
            <span class="off-txt">✅ <b>离线素材已全部缓存</b>（${st.imgCount} 幅插画 + ${st.audCount} 条语音），断网也能秒开</span>
          </div>
        `;
      } else if (st.state === 'downloading') {
        bar.className = 'offline-bar active';
        bar.innerHTML = `
          <div class="off-row">
            <span class="off-txt">📥 正在自动缓存所有插画与语音 <b>${pct}%</b>（${st.cached} / ${st.total}）</span>
            <button class="off-btn" data-off-pause>暂停</button>
          </div>
          <div class="off-prog"><i style="width:${pct}%"></i></div>
        `;
      } else {
        bar.className = 'offline-bar';
        bar.innerHTML = `
          <div class="off-row">
            <span class="off-txt">📦 离线缓存：已就绪 ${st.cached} / ${st.total}（${st.imgCount} 图 + ${st.audCount} 语音）</span>
            <button class="off-btn primary" data-off-start>${st.cached > 0 ? '继续缓存' : '一键离线缓存'}</button>
          </div>
          ${st.cached > 0 ? `<div class="off-prog"><i style="width:${pct}%"></i></div>` : ''}
        `;
      }
    }
  }
  const setLabel = $('#sOffLabel');
  if (setLabel && st.supported) {
    setLabel.textContent = st.state === 'done'
      ? `已全部离线缓存（${st.cached}/${st.total}，断网可用）`
      : st.state === 'downloading'
        ? `正在下载离线缓存（${st.cached}/${st.total}）…`
        : `已缓存 ${st.cached}/${st.total} 个文件`;
  }
  if (pendingAutoScrollBookId && !userScrolledHome && $('#home').classList.contains('on')) {
    const targetId = pendingAutoScrollBookId;
    requestAnimationFrame(() => {
      if (!userScrolledHome && $('#home').classList.contains('on')) {
        scrollToBookCard(targetId, { smooth: false });
      }
    });
  }
}

// ================= Lesson Builder =================
function buildStationSteps(course, book, stIdx) {
  const stId = course.stations[stIdx].id;
  const pages = book.pages;
  const byId = Object.fromEntries(pages.map(p => [p.id, p]));

  if (stId === 'story') {
    const steps = pages.map((page, idx) => ({
      type: 'story_page',
      page,
      pageNum: idx + 1,
      pageTotal: pages.length,
    }));
    steps.push({ type: 'story_wall', pages });
    return steps;
  }

  if (stId === 'listen') {
    return shuffle(pages).map(page => {
      const others = shuffle(pages.filter(p => p.id !== page.id)).slice(0, 3);
      const opts = shuffle([page, ...others]);
      return { type: 'listen', page, opts, ansIdx: opts.indexOf(page) };
    });
  }

  if (stId === 'look') {
    return shuffle(pages).map(page => {
      const others = shuffle(pages.filter(p => p.id !== page.id)).slice(0, 3);
      const opts = shuffle([page, ...others]);
      return { type: 'look', page, opts, ansIdx: opts.indexOf(page) };
    });
  }

  if (stId === 'fill') {
    return shuffle(pages).map(page => {
      const words = shuffle([page.blank.answer, ...page.blank.distractors]);
      return { type: 'fill', page, words, ansIdx: words.indexOf(page.blank.answer) };
    });
  }

  // quiz
  return shuffle(book.quiz).map(qz => {
    const answerPage = byId[qz.answerId];
    const distractors = qz.distractorIds.map(id => byId[id]).filter(Boolean);
    const opts = shuffle([answerPage, ...distractors]);
    return {
      type: 'quiz',
      quiz: qz,
      answerPage,
      opts,
      ansIdx: opts.indexOf(answerPage),
    };
  });
}

function startStation(bookIdx, stIdx, courseId = state.course) {
  stopSpeech();
  const course = getCourse(courseId);
  const book = course.books[bookIdx];
  if (!book) return;
  if (!state.lastByCourse) state.lastByCourse = { en: { bookId: '', stIdx: 0 }, jp: { bookId: '', stIdx: 0 } };
  state.lastByCourse[course.id] = { bookId: book.id, stIdx };
  if (course.id === 'en') {
    state.lastBookId = book.id;
    state.lastStIdx = stIdx;
  }
  saveState();
  const steps = buildStationSteps(course, book, stIdx);
  lesson = {
    course,
    bookIdx,
    stIdx,
    book,
    station: course.stations[stIdx],
    steps,
    i: 0,
    ok: 0,
    bad: 0,
    combo: 0,
    bestCombo: 0,
    retried: new Set(),
    sel: null,
    checked: false,
  };
  // Prefetch praises
  course.praises.forEach(p => prefetchClip(p.id));
  showScreen('lesson');
  renderStep();
}

function updateProgressBar() {
  if (!lesson) return;
  const pct = (lesson.i / lesson.steps.length) * 100;
  $('#lBar').style.width = `${pct}%`;
  $('#lCombo').textContent = lesson.combo >= 2 ? `🔥 ${lesson.combo}` : '';
}

function renderStep(turnDir = 0) {
  const step = lesson.steps[lesson.i];
  lesson.sel = null;
  lesson.checked = false;

  updateProgressBar();
  const stage = $('#lStage');
  stage.className = 'lstage';
  $('#lFoot').className = 'foot';
  $('#lFb').innerHTML = '';
  const mainBtn = $('#lMain');
  mainBtn.textContent = '检查';
  mainBtn.disabled = true;
  mainBtn.style.display = '';

  let html = '';
  const isJp = isJpBook(lesson.book);
  const lang = bookLang(lesson.book);
  const showRomaji = isJp && state.set.showRomaji;

  if (step.type === 'story_page') {
    stage.classList.add('layout-story');
    const p = step.page;
    const isFirst = lesson.i === 0;
    const isLastPage = step.pageNum === step.pageTotal;
    const animCls = turnDir > 0 ? ' turn-next' : turnDir < 0 ? ' turn-prev' : '';
    const dotsHtml = Array.from({ length: step.pageTotal }, (_, idx) =>
      `<button class="page-dot${idx === lesson.i ? ' on' : ''}" data-goto-page="${idx}" aria-label="第 ${idx + 1} 页"></button>`
    ).join('') + `<button class="page-dot wall-dot" data-goto-page="${step.pageTotal}" aria-label="绘本总览" title="绘本总览">★</button>`;

    html = `
      <div class="story-stage">
        <div class="book-viewport">
          <button class="page-nav prev" data-page-prev aria-label="上一页" title="上一页"${isFirst ? ' disabled' : ''}>
            <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>
          </button>

          <div class="book-spread${animCls}" id="bookSpread">
            <div class="book-leaf-art">
              <button class="story-art-btn" data-art-tap aria-label="点图听朗读">
                <img src="images/${p.img}" alt="${esc(p.en)}">
                <span class="tap-hint">👆 点图朗读</span>
              </button>
            </div>

            <div class="book-leaf-text">
              <div class="story-meta-row">
                <span class="mode-badge">📖 ${esc(lesson.book.title)} · ${step.pageNum}/${step.pageTotal}</span>
                <div class="story-toggles">
                  ${isJp ? `<button class="mini-toggle${state.set.showRomaji ? ' on' : ''}" data-toggle-romaji>${state.set.showRomaji ? '罗马音：开' : '罗马音：关'}</button>` : ''}
                  <button class="mini-toggle${state.set.showZh ? ' on' : ''}" data-toggle-zh>${state.set.showZh ? '中文：显示' : '中文：隐藏'}</button>
                </div>
              </div>
              <div class="story-text-card">
                <div class="story-en${isJp ? ' jp-text' : ''}">${highlightKw(p.en, p.kw, true, isJp)}</div>
                ${isJp && p.romaji ? `<div class="story-romaji${state.set.showRomaji ? '' : ' hide'}" id="storyRomaji">${esc(p.romaji)}</div>` : ''}
                <div class="story-zh${state.set.showZh ? '' : ' hide'}" id="storyZh">${esc(p.zh)}</div>
                <div class="story-controls">
                  ${sayControls({ showZhBtn: true, isJp })}
                </div>
              </div>
              <div class="book-pager">
                <div class="page-dots">${dotsHtml}</div>
                <div class="swipe-tip">👈 左右滑动绘本 或 点击两侧箭头翻页 👉</div>
              </div>
            </div>
          </div>

          <button class="page-nav next" data-page-next aria-label="${isLastPage ? '看绘本总览' : '下一页'}" title="${isLastPage ? '看绘本总览' : '下一页'}">
            <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>
          </button>
        </div>
      </div>
    `;
    $('#lFoot').classList.add('story-foot');
    mainBtn.textContent = isLastPage ? '翻到绘本总览 ★' : `翻到第 ${step.pageNum + 1} 页 →`;
    mainBtn.disabled = false;
  } else if (step.type === 'story_wall') {
    stage.classList.add('layout-wall');
    const animCls = turnDir > 0 ? ' turn-next' : turnDir < 0 ? ' turn-prev' : '';
    html = `
      <div class="wall-head">
        <div class="wall-left">
          <button class="mini-toggle" data-page-prev title="翻回绘本">← 翻回绘本</button>
          <span class="mode-badge">🌟 绘本总览 · 点插画重听</span>
        </div>
        <button class="play-all-btn" data-play-all>▶ 全部连读</button>
      </div>
      <div class="wall-grid${animCls}">
        ${step.pages.map((p, idx) => `
          <button class="wall-card" data-wall="${idx}">
            <img src="images/${p.img}" alt="${esc(p.en)}">
            <b class="${isJp ? 'jp-text' : ''}">${highlightKw(p.en, p.kw, false, isJp)}</b>
            ${showRomaji && p.romaji ? `<em class="wall-romaji">${esc(p.romaji)}</em>` : ''}
            <small>${esc(p.zh)}</small>
          </button>
        `).join('')}
      </div>
    `;
    mainBtn.textContent = '读完这本绘本啦 ✓';
    mainBtn.disabled = false;
  } else if (step.type === 'listen') {
    stage.classList.add('layout-4up');
    const p = step.page;
    const hideTxt = state.set.hideListenText;
    html = `
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">🎧 听音找图 · ${esc(lesson.book.title)}</span>
          <button class="mini-toggle${hideTxt ? ' on' : ''}" data-toggle-hide>${hideTxt ? '🙈 纯听力：开' : (isJp ? '👀 显示日语' : '👀 显示英文')}</button>
        </div>
        <h2 class="prompt-title">听一听，选出正确的插画</h2>
        <div class="say-bar">
          ${sayControls({ isJp })}
          <div class="sent-bubble${hideTxt ? ' hidden-text' : ''}${isJp ? ' jp-text' : ''}" data-say>
            ${hideTxt
              ? '🎧 仔细听，点喇叭可重播…'
              : `${highlightKw(p.en, p.kw, false, isJp)}${showRomaji && p.romaji ? `<span class="opt-romaji">${esc(p.romaji)}</span>` : ''}`}
          </div>
        </div>
      </div>
      <div class="pane-art">
        <div class="pic-grid">
          ${step.opts.map((o, idx) => `
            <button class="opt-card" data-opt="${idx}">
              <span class="opt-num">${idx + 1}</span>
              <img src="images/${o.img}" alt="Option ${idx + 1}">
            </button>
          `).join('')}
        </div>
      </div>
    `;
  } else if (step.type === 'look') {
    stage.classList.add('layout-art-left');
    const p = step.page;
    html = `
      <div class="pane-art">
        <div class="hero-pic-box">
          <img src="images/${p.img}" alt="Illustration">
        </div>
      </div>
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">🖼️ 看图选句 · ${esc(lesson.book.title)}</span>
        </div>
        <h2 class="prompt-title">这幅插画说的是哪一句话？</h2>
        <div class="sent-list">
          ${step.opts.map((o, idx) => `
            <button class="sent-opt${isJp ? ' jp-text' : ''}" data-opt="${idx}">
              <span class="opt-num">${idx + 1}</span>
              <span class="sent-opt-main">${highlightKw(o.en, o.kw, false, isJp)}</span>
              ${showRomaji && o.romaji ? `<span class="opt-romaji">${esc(o.romaji)}</span>` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  } else if (step.type === 'fill') {
    stage.classList.add('layout-art-left');
    const p = step.page;
    html = `
      <div class="pane-art">
        <div class="hero-pic-box">
          <img src="images/${p.img}" alt="Illustration">
        </div>
      </div>
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">✨ 词卡填空 · ${esc(lesson.book.title)}</span>
        </div>
        <h2 class="prompt-title">看图听音，把关键词放进句子里</h2>
        <div class="say-bar">
          ${sayControls({ isJp })}
          <div class="sent-bubble" data-say>🎧 点喇叭听完整句子</div>
        </div>
        <div class="fill-sentence${isJp ? ' jp-text' : ''}">
          ${esc(p.blank.pre)}<span class="blank-slot" id="blankSlot">___</span>${esc(p.blank.post)}
        </div>
        <div class="tile-row">
          ${step.words.map((w, idx) => {
            const rm = showRomaji ? kwRomaji(w, lesson.book) : '';
            return `
              <button class="word-tile${isJp ? ' jp-text' : ''}" data-opt="${idx}">
                <span>${esc(w)}</span>
                ${rm ? `<small class="tile-romaji">${esc(rm)}</small>` : ''}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
  } else if (step.type === 'quiz') {
    stage.classList.add('layout-4up');
    const qz = step.quiz;
    html = `
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">🧩 绘本小测验 · ${esc(lesson.book.title)}</span>
        </div>
        <div class="say-bar">
          ${sayControls({ isJp })}
          <div class="sent-bubble${isJp ? ' jp-text' : ''}" data-say>
            ${esc(qz.q)}
            ${showRomaji && qz.romaji ? `<span class="opt-romaji">${esc(qz.romaji)}</span>` : ''}
            <span class="q-zh">${esc(qz.zh)}</span>
          </div>
        </div>
      </div>
      <div class="pane-art">
        <div class="pic-grid">
          ${step.opts.map((o, idx) => `
            <button class="opt-card" data-opt="${idx}">
              <span class="opt-num">${idx + 1}</span>
              <img src="images/${o.img}" alt="Choice ${idx + 1}">
            </button>
          `).join('')}
        </div>
      </div>
    `;
  } else if (step.type === 'kana_listen') {
    stage.classList.add('layout-4up');
    const kPrimary = !!state.set.showKatakana;
    html = `
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">🎧 五十音听音找假名 · ${esc(lesson.book.title)}</span>
        </div>
        <h2 class="prompt-title">仔细听发音，找出对应的${kPrimary ? '片假名' : '平假名'}</h2>
        <div class="say-bar">
          ${sayControls({ isJp: true })}
          <button class="spk-btn zh-btn" data-kana-hint>💡 听例词提示</button>
        </div>
      </div>
      <div class="pane-art">
        <div class="kana-quiz-grid">
          ${step.opts.map((o, idx) => `
            <button class="kana-opt-card jp-text" data-opt="${idx}" style="--kc:${o.color};--kcd:${o.colorDark};--ksoft:${o.colorSoft}">
              <span class="opt-num">${idx + 1}</span>
              <span class="koc-char">${esc(kPrimary ? o.k : o.h)}</span>
              <span class="koc-k">${esc(kPrimary ? o.h : o.k)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  } else if (step.type === 'kana_match') {
    stage.classList.add('layout-4up');
    const k = step.kana;
    const kPrimary = !!state.set.showKatakana;
    const maskedWord = k.word.replace(k.h, '___');
    html = `
      <div class="pane-ctrl">
        <div class="mode-row">
          <span class="mode-badge">🧩 五十音例词配对 · ${esc(lesson.book.title)}</span>
        </div>
        <h2 class="prompt-title">听一听例词，空白处是哪个${kPrimary ? '片假名' : '平假名'}？</h2>
        <div class="say-bar">
          ${sayControls({ isJp: true })}
          <div class="sent-bubble kana-match-bubble" data-say>
            <span class="kmb-emoji">${k.emoji}</span>
            <span class="kmb-body">
              <b class="jp-text">${esc(maskedWord)}</b>
              <small>${showRomaji ? `${esc(k.wr)} · ` : ''}${esc(k.zh)}</small>
            </span>
          </div>
        </div>
      </div>
      <div class="pane-art">
        <div class="kana-quiz-grid">
          ${step.opts.map((o, idx) => `
            <button class="kana-opt-card jp-text" data-opt="${idx}" style="--kc:${o.color};--kcd:${o.colorDark};--ksoft:${o.colorSoft}">
              <span class="opt-num">${idx + 1}</span>
              <span class="koc-char">${esc(kPrimary ? o.k : o.h)}</span>
              <span class="koc-r">${esc(kPrimary ? o.h : o.k)}${showRomaji ? ` · ${esc(o.r)}` : ''}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  $('#lBody').innerHTML = html;
  if (step.type === 'story_page') bindBookSwipe();

  // Auto-speak for audio-led modes
  if (step.type === 'story_page' || step.type === 'listen' || step.type === 'fill') {
    speakClip(primaryClipKey(lesson.book, step.page.id), step.page.en, { lang });
  } else if (step.type === 'quiz') {
    speakClip(primaryClipKey(lesson.book, step.quiz.id), step.quiz.q, { lang });
  } else if (step.type === 'kana_listen') {
    speakClip(`jp_k_${step.kana.id}`, step.kana.h, { lang: 'jp' });
  } else if (step.type === 'kana_match') {
    speakClip(`jp_kw_k_${step.kana.id}`, step.kana.word, { lang: 'jp' });
  } else if (step.type === 'story_wall') {
    runWallPlayAll(step.pages);
  }

  // Prefetch next step audio
  const nextStep = lesson.steps[lesson.i + 1];
  if (nextStep) {
    if (nextStep.page) prefetchClip(primaryClipKey(lesson.book, nextStep.page.id));
    if (nextStep.quiz) prefetchClip(primaryClipKey(lesson.book, nextStep.quiz.id));
    if (nextStep.kana) {
      prefetchClip(`jp_k_${nextStep.kana.id}`);
      prefetchClip(`jp_kw_k_${nextStep.kana.id}`);
    }
  }
}

function litWallCard(idx) {
  document.querySelectorAll('.wall-card').forEach((el, j) => {
    el.classList.toggle('active', j === idx);
  });
}

function runWallPlayAll(pages) {
  const book = lesson?.book;
  const lang = bookLang(book);
  playSequence(
    pages.map((p, idx) => ({
      key: primaryClipKey(book, p.id),
      fallbackText: p.en,
      lang,
      onStart: () => litWallCard(idx),
    })),
    () => litWallCard(-1)
  );
}

function selectOption(idx) {
  if (!lesson || lesson.checked) return;
  const step = lesson.steps[lesson.i];
  const count = step.opts ? step.opts.length : (step.words ? step.words.length : 0);
  if (idx < 0 || idx >= count) return;

  lesson.sel = idx;
  playSfx('tap');
  document.querySelectorAll('[data-opt]').forEach((el, j) => {
    el.classList.toggle('sel', j === idx);
  });

  const lang = bookLang(lesson.book);
  if (step.type === 'look') {
    const chosen = step.opts[idx];
    speakClip(primaryClipKey(lesson.book, chosen.id), chosen.en, { lang });
  } else if (step.type === 'fill') {
    const word = step.words[idx];
    const slot = $('#blankSlot');
    if (slot) {
      slot.textContent = word;
      slot.classList.add('filled');
    }
    speakClip(kwKey(word, lesson.book), word, { lang });
  }

  $('#lMain').disabled = false;
}

function pickPraise(praises) {
  let idx;
  do { idx = (Math.random() * praises.length) | 0; } while (idx === lastPraiseIdx && praises.length > 1);
  lastPraiseIdx = idx;
  return praises[idx];
}

function popCelebration(word) {
  const pop = document.createElement('div');
  pop.className = 'praise-pop';
  pop.textContent = word;
  document.body.appendChild(pop);

  const emojis = ['⭐', '✨', '🎉', '🌟', '☀️', '🎈'];
  for (let i = 0; i < 12; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.textContent = emojis[i % emojis.length];
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.35;
    const dist = 105 + Math.random() * 85;
    c.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    c.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
    c.style.setProperty('--r', `${(Math.random() * 340) | 0}deg`);
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 1000);
  }
  setTimeout(() => pop.remove(), 1100);
}

function checkAnswer() {
  const step = lesson.steps[lesson.i];
  const isRight = lesson.sel === step.ansIdx;
  lesson.checked = true;

  document.querySelectorAll('[data-opt]').forEach((el, j) => {
    el.classList.remove('sel');
    if (j === step.ansIdx) el.classList.add('right');
    else if (j === lesson.sel) el.classList.add('wrong');
  });

  const isKanaStep = step.type === 'kana_listen' || step.type === 'kana_match';
  const targetPage = step.type === 'quiz' ? step.answerPage : step.page;

  if (step.type === 'fill') {
    const slot = $('#blankSlot');
    if (slot) {
      slot.textContent = targetPage.blank.answer;
      slot.classList.add(isRight ? 'ok' : 'no');
    }
  }

  const foot = $('#lFoot');
  const fb = $('#lFb');
  const mainBtn = $('#lMain');

  // Bump progress bar immediately upon answering
  $('#lBar').style.width = `${((lesson.i + 1) / lesson.steps.length) * 100}%`;

  const isJp = isJpBook(lesson.book);
  const lang = bookLang(lesson.book);

  let detailHtml = '';
  let replayKey = '';
  let replayText = '';
  let retryKey = '';

  if (isKanaStep) {
    const k = step.kana;
    detailHtml = `<span class="jp-text"><b>${esc(k.h)}</b> (${esc(k.r)} · ${esc(k.k)})</span> · ${k.emoji} <span class="jp-text">${highlightKanaInWord(k.word, k.h)}</span><span>${esc(k.zh)}</span>`;
    replayKey = `jp_k_${k.id}`;
    replayText = k.h;
    retryKey = `${step.type}_${k.id}`;
  } else {
    const romajiNote = isJp && state.set.showRomaji && targetPage.romaji ? ` (${esc(targetPage.romaji)})` : '';
    detailHtml = `${highlightKw(targetPage.en, targetPage.kw, false, isJp)}${romajiNote}<span>${esc(targetPage.zh)}</span>`;
    replayKey = primaryClipKey(lesson.book, targetPage.id);
    replayText = targetPage.en;
    retryKey = step.type === 'quiz' ? step.quiz.id : targetPage.id;
  }

  if (isRight) {
    lesson.ok++;
    lesson.combo++;
    lesson.bestCombo = Math.max(lesson.bestCombo, lesson.combo);
    const praise = pickPraise(lesson.course.praises);
    playSfx('ok');
    popCelebration(praise.text);
    speakClip(praise.id, praise.text, { lang });
    foot.className = 'foot ok';
    fb.innerHTML = `
      <div class="fb-face">${isJp ? '🌸' : '☀️'}</div>
      <div class="fb-text">
        <b>${esc(praise.text)} 🎉</b>
        <p>${detailHtml}</p>
      </div>
    `;
  } else {
    lesson.bad++;
    lesson.combo = 0;
    playSfx('bad');
    stopSpeech();
    setTimeout(() => {
      if (lesson && lesson.checked && lesson.steps[lesson.i] === step) {
        speakClip(replayKey, replayText, { lang });
      }
    }, 620);
    foot.className = 'foot bad';
    fb.innerHTML = `
      <div class="fb-face">🤔</div>
      <div class="fb-text">
        <b>再看一看绿色框里的正确答案哦</b>
        <p>${detailHtml}</p>
      </div>
    `;
    // Queue a friendly retry at the end once
    if (!lesson.retried.has(retryKey)) {
      lesson.retried.add(retryKey);
      lesson.steps.push(step);
    }
  }

  $('#lCombo').textContent = lesson.combo >= 2 ? `🔥 ${lesson.combo}` : '';
  mainBtn.textContent = '继续';
  mainBtn.disabled = false;
}

function flipStory(delta) {
  if (!lesson) return;
  const target = lesson.i + delta;
  if (target < 0) return;
  stopSpeech();
  playSfx('flip');
  if (target >= lesson.steps.length) {
    finishStation();
  } else {
    lesson.i = target;
    renderStep(delta);
  }
}

function goToStoryPage(idx) {
  if (!lesson || idx < 0 || idx >= lesson.steps.length || idx === lesson.i) return;
  const dir = idx > lesson.i ? 1 : -1;
  stopSpeech();
  playSfx('flip');
  lesson.i = idx;
  renderStep(dir);
}

let suppressTapAfterSwipe = false;
function bindBookSwipe() {
  const spread = $('#bookSpread');
  if (!spread) return;
  let startX = 0, startY = 0, dx = 0, dragging = false, lockedAxis = null, pointerId = null;

  spread.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('.spk-btn, [data-kw]')) return;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    dragging = true;
    lockedAxis = null;
    pointerId = e.pointerId;
    spread.style.transition = 'none';
  });

  spread.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== pointerId) return;
    const mx = e.clientX - startX;
    const my = e.clientY - startY;
    if (!lockedAxis) {
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) {
        lockedAxis = 'x';
        try { spread.setPointerCapture(pointerId); } catch (_) {}
      } else if (Math.abs(my) > 12) {
        lockedAxis = 'y';
        dragging = false;
        spread.style.transition = '';
        return;
      }
    }
    if (lockedAxis === 'x') {
      dx = mx;
      // Add gentle resistance on Page 1 when swiping right
      const eff = (lesson.i === 0 && dx > 0) ? dx * 0.25 : dx;
      const rot = Math.max(-9, Math.min(9, eff * 0.035));
      spread.style.transform = `translateX(${eff * 0.55}px) rotate(${rot * 0.3}deg)`;
    }
  });

  const endDrag = e => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    spread.style.transition = 'transform 0.24s cubic-bezier(.22,.8,.36,1)';
    if (lockedAxis === 'x') {
      suppressTapAfterSwipe = true;
      setTimeout(() => { suppressTapAfterSwipe = false; }, 120);
      if (dx <= -48) {
        flipStory(1);
        return;
      }
      if (dx >= 48 && lesson.i > 0) {
        flipStory(-1);
        return;
      }
    }
    spread.style.transform = '';
  };

  spread.addEventListener('pointerup', endDrag);
  spread.addEventListener('pointercancel', endDrag);
}

function advanceStep() {
  flipStory(1);
}

function finishStation() {
  const totalQ = lesson.ok + lesson.bad;
  const acc = totalQ ? Math.round((lesson.ok / totalQ) * 100) : 100;
  const xpEarned = 15 + lesson.ok * 2;
  state.xp += xpEarned;

  const course = lesson.course;
  if (lesson.isKanaGame) {
    if (lesson.rowId && lesson.rowId !== 'all' && acc >= 70) {
      if (!state.kanaRowsDone) state.kanaRowsDone = {};
      state.kanaRowsDone[lesson.rowId] = 1;
    }
  } else {
    const bookId = lesson.book.id;
    if (!state.lastByCourse) state.lastByCourse = { en: { bookId: '', stIdx: 0 }, jp: { bookId: '', stIdx: 0 } };
    state.lastByCourse[course.id] = { bookId, stIdx: lesson.stIdx };
    if (course.id === 'en') {
      state.lastBookId = bookId;
      state.lastStIdx = lesson.stIdx;
    }
    if ((state.done[bookId] || 0) <= lesson.stIdx) {
      state.done[bookId] = lesson.stIdx + 1;
    }
  }

  const t = todayStr();
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (state.lastDay !== t) {
    state.streak = state.lastDay === todayStr(y) ? state.streak + 1 : 1;
    state.lastDay = t;
  }
  saveState();

  const stars = acc >= 90 ? 3 : acc >= 70 ? 2 : 1;
  playSfx('cheer');

  // Randomly pick a target-language or Chinese celebration voice (never repeating the previous one!)
  const winPool = course.winLines;
  let wi;
  do { wi = (Math.random() * winPool.length) | 0; } while (wi === lastWinIdx && winPool.length > 1);
  lastWinIdx = wi;
  const winLine = winPool[wi];
  setTimeout(() => {
    speakClip(winLine.id, winLine.text, { lang: winLine.lang });
  }, 450);

  if (lesson.isKanaGame) {
    const curRowIdx = lesson.row ? KANA_ROWS.findIndex(r => r.id === lesson.row.id) : -1;
    const nextRow = curRowIdx >= 0 && curRowIdx + 1 < KANA_ROWS.length ? KANA_ROWS[curRowIdx + 1] : null;
    const replayMode = lesson.kanaMode;
    const replayRowId = lesson.rowId;

    $('#fBody').innerHTML = `
      <div class="finish-hero kana-finish-hero">
        <span class="jp-text">${lesson.row ? esc(state.set.showKatakana ? lesson.row.cols[0].k : lesson.row.cols[0].h) : (state.set.showKatakana ? 'ア' : 'あ')}</span>
      </div>
      <h1>${lesson.bad === 0 ? '全部答对！太棒了！' : `${esc(lesson.book.title)} 完成啦！`}</h1>
      <div class="finish-sub">🌸 五十音乐园 · ${esc(lesson.book.title)}</div>
      <div class="stars-row">
        ${[0, 1, 2].map(i => `<span class="${i < stars ? '' : 'off'}">⭐</span>`).join('')}
      </div>
      <div class="finish-tiles">
        <div class="f-tile" style="--tc:#ff9f1c"><b>获得星星</b><span>⭐ +${xpEarned}</span></div>
        <div class="f-tile" style="--tc:#4ec527"><b>正确率</b><span>🎯 ${acc}%</span></div>
        <div class="f-tile" style="--tc:#25a9f5"><b>最高连对</b><span>🔥 ${lesson.bestCombo}</span></div>
      </div>
    `;
    $('#fActions').innerHTML = `
      <button class="btn ghost" id="fHome">回到五十音乐园</button>
      <button class="btn" id="fKanaAgain">再玩一次 🔁</button>
      ${nextRow ? `<button class="btn sun" id="fNextRow">下一行：${esc(nextRow.name)} →</button>` : ''}
    `;
    $('#fHome').onclick = () => {
      stopSpeech();
      lesson = null;
      if (!state.stageByCourse) state.stageByCourse = { en: 'all', jp: 'jp1' };
      state.stageByCourse.jp = 'kana';
      saveState();
      renderHome({ focusResume: false });
    };
    $('#fKanaAgain').onclick = () => startKanaGame(replayMode, replayRowId);
    if (nextRow) {
      $('#fNextRow').onclick = () => startKanaGame(replayMode, nextRow.id);
    }
    showScreen('finish');
    return;
  }

  const hasNextStation = lesson.stIdx + 1 < course.stations.length;
  const nextBookIdx = hasNextStation ? lesson.bookIdx : lesson.bookIdx + 1;
  const nextStIdx = hasNextStation ? lesson.stIdx + 1 : 0;
  const hasNextBook = !hasNextStation && nextBookIdx < course.books.length;

  $('#fBody').innerHTML = `
    <div class="finish-hero">
      <img src="images/${lesson.book.cover}" alt="${esc(lesson.book.title)}">
    </div>
    <h1>${totalQ > 0 && lesson.bad === 0 ? '全部答对！太棒了！' : `${esc(lesson.station.name)} 完成啦！`}</h1>
    <div class="finish-sub">${esc(lesson.book.title)} · ${esc(lesson.book.titleZh)}</div>
    <div class="stars-row">
      ${[0, 1, 2].map(i => `<span class="${i < stars ? '' : 'off'}">⭐</span>`).join('')}
    </div>
    <div class="finish-tiles">
      <div class="f-tile" style="--tc:#ff9f1c"><b>获得星星</b><span>⭐ +${xpEarned}</span></div>
      ${totalQ ? `
        <div class="f-tile" style="--tc:#4ec527"><b>正确率</b><span>🎯 ${acc}%</span></div>
        <div class="f-tile" style="--tc:#25a9f5"><b>最高连对</b><span>🔥 ${lesson.bestCombo}</span></div>
      ` : `
        <div class="f-tile" style="--tc:#4ec527"><b>认识句子</b><span>📖 ${lesson.book.pages.length} 句</span></div>
      `}
    </div>
  `;

  $('#fActions').innerHTML = `
    <button class="btn ghost" id="fHome">回到书架</button>
    ${hasNextStation ? `<button class="btn sun" id="fNextSt">下一关：${course.stations[nextStIdx].icon} ${course.stations[nextStIdx].name} →</button>` : ''}
    ${hasNextBook ? `<button class="btn sun" id="fNextBook">下一本：📖 ${esc(course.books[nextBookIdx].titleZh)} →</button>` : ''}
  `;

  $('#fHome').onclick = () => { stopSpeech(); lesson = null; renderHome({ focusResume: true }); };
  if (hasNextStation) {
    $('#fNextSt').onclick = () => startStation(nextBookIdx, nextStIdx, course.id);
  }
  if (hasNextBook) {
    $('#fNextBook').onclick = () => startStation(nextBookIdx, 0, course.id);
  }

  showScreen('finish');
}

// ================= Modal & Settings =================
function openModal(html) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet">${html}</div>`;
  m.classList.add('on');
}
function closeModal() {
  $('#modal').classList.remove('on');
}

function openSettings() {
  const clipCount = window.AUDIO_MANIFEST ? window.AUDIO_MANIFEST.size : 0;
  const curRate = typeof state.set.rate === 'number' ? state.set.rate : 1.0;
  const off = getOfflineStatus();
  const offText = !off.supported
    ? '当前环境不支持浏览器离线缓存'
    : off.state === 'done'
      ? `已全部离线缓存（${off.cached}/${off.total}，断网可用）`
      : `已缓存 ${off.cached}/${off.total} 个文件`;
  openModal(`
    <h3>⚙️ 家长设置</h3>
    <div class="set-row">
      <div>原声语音包<small>已预生成 ${clipCount} 条 Google Gemini 3.8 英/日/中三语原声</small></div>
      <span style="font-size:13px;color:var(--green-d);font-weight:900">✓ 已就绪</span>
    </div>
    <div class="set-row">
      <div>离线素材缓存<small id="sOffLabel">${esc(offText)}</small></div>
      <div class="off-set-btns">
        <button class="off-btn primary" id="sOffSync">${off.state === 'done' ? '重新检查' : '立即缓存'}</button>
        <button class="off-btn" id="sOffClear">清空</button>
      </div>
    </div>
    <div class="set-row">
      <div>朗读语速<small id="sRateLabel">${curRate.toFixed(2)}×（🐢 慢速按钮会自动再放慢）</small></div>
      <input type="range" id="sRate" class="rate-slider" min="0.80" max="1.25" step="0.05" value="${curRate.toFixed(2)}">
    </div>
    <div class="set-row">
      <div>绘本默认显示中文<small>听绘本时在下方显示中文翻译</small></div>
      <button class="switch${state.set.showZh ? ' on' : ''}" data-set="showZh"></button>
    </div>
    <div class="set-row">
      <div>日语显示罗马音<small>零基础小朋友与家长伴读的发音提示（ohayou 等）</small></div>
      <button class="switch${state.set.showRomaji ? ' on' : ''}" data-set="showRomaji"></button>
    </div>
    <div class="set-row">
      <div>纯听力模式<small>「听音找图」隐藏文字，纯靠耳朵听</small></div>
      <button class="switch${state.set.hideListenText ? ' on' : ''}" data-set="hideListenText"></button>
    </div>
    <div class="set-row">
      <div>首页背景音乐<small>轻柔的绘本音乐盒旋律</small></div>
      <button class="switch${state.set.music ? ' on' : ''}" data-set="music"></button>
    </div>
    <div class="set-row">
      <div>按键与庆祝音效</div>
      <button class="switch${state.set.sfx ? ' on' : ''}" data-set="sfx"></button>
    </div>
    <div class="set-row">
      <div>家长模式：解锁全部关卡<small>可以任意跳转体验所有绘本与测验</small></div>
      <button class="switch${state.set.unlockAll ? ' on' : ''}" data-set="unlockAll"></button>
    </div>
    <div class="sheet-btns">
      <button class="btn ghost" id="sTestEn">🔊 英文</button>
      <button class="btn ghost" id="sTestJp">🌸 日语</button>
      <button class="btn sun" id="sTestZh">🔊 中文</button>
    </div>
    <div class="sheet-btns">
      <button class="btn red" id="sReset">重置进度</button>
      <button class="btn" data-close>完成</button>
    </div>
  `);

  document.querySelectorAll('[data-set]').forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.set;
      state.set[k] = !state.set[k];
      btn.classList.toggle('on', state.set[k]);
      saveState();
      syncAudioSettings();
      if (k === 'unlockAll') renderHome();
      if (k === 'music') {
        $('#hMusic').classList.toggle('off', !state.set.music);
        updateBgm($('#home').classList.contains('on'));
      }
    };
  });

  $('#sRate').oninput = e => {
    state.set.rate = parseFloat(e.target.value);
    $('#sRateLabel').textContent = `${state.set.rate.toFixed(2)}×（🐢 慢速按钮会自动再放慢）`;
    saveState();
    syncAudioSettings();
  };
  $('#sRate').onchange = () => {
    if (state.course === 'jp') speakClip('jp_grt_konnichiwa', 'こんにちは！', { lang: 'jp' });
    else speakClip('en_col_apple_red', 'The apple is red.');
  };

  $('#sOffSync').onclick = () => {
    startOfflineDownload();
    showToast('已开始同步离线插画与语音缓存 📥');
  };
  $('#sOffClear').onclick = async () => {
    await clearOfflineCache();
    showToast('离线缓存已清空');
  };

  $('#sTestEn').onclick = () => speakClip('en_col_apple_red', 'The apple is red.');
  $('#sTestJp').onclick = () => speakClip('jp_grt_konnichiwa', 'こんにちは！', { lang: 'jp' });
  $('#sTestZh').onclick = () => speakClip('zh_col_apple_red', '苹果是红色的。', { lang: 'zh' });

  let armed = false;
  $('#sReset').onclick = e => {
    if (!armed) {
      armed = true;
      e.target.textContent = '再点一次确认重置';
      return;
    }
    const prevSet = state.set;
    state = { ...structuredClone(DEFAULT_STATE), set: prevSet };
    saveState();
    closeModal();
    renderHome();
    showToast('学习进度已重置');
  };
}

// ================= Event Delegation =================
$('#homeMain').addEventListener('click', e => {
  const courseBtn = e.target.closest('[data-course]');
  if (courseBtn) {
    const nextCourse = courseBtn.dataset.course;
    if (nextCourse && nextCourse !== state.course && COURSES[nextCourse]) {
      state.course = nextCourse;
      saveState();
      playSfx('tap');
      renderHome({ focusResume: false });
    }
    return;
  }
  const resumeGo = e.target.closest('[data-resume-go]');
  if (resumeGo) {
    playSfx('tap');
    startStation(+resumeGo.dataset.resumeGo, +resumeGo.dataset.resumeSt, state.course);
    return;
  }
  const resumeLoc = e.target.closest('[data-resume-loc]');
  if (resumeLoc) {
    playSfx('tap');
    const course = getCourse();
    const bid = resumeLoc.dataset.resumeLoc;
    const targetBook = course.books.find(b => b.id === bid);
    const curStage = state.stageByCourse?.[course.id] || 'all';
    if (targetBook && curStage !== 'all' && curStage !== targetBook.stage) {
      state.stageByCourse[course.id] = targetBook.stage;
      saveState();
      renderHome({ focusResume: false });
    }
    requestAnimationFrame(() => scrollToBookCard(bid, { smooth: true }));
    return;
  }
  if (e.target.closest('[data-off-start]')) {
    playSfx('tap');
    startOfflineDownload();
    return;
  }
  if (e.target.closest('[data-off-pause]')) {
    playSfx('tap');
    pauseOfflineDownload();
    return;
  }
  // Gojuon (五十音乐园) interactions
  const kanaTile = e.target.closest('[data-kana-id]');
  if (kanaTile) {
    selectKanaTile(kanaTile.dataset.kanaId, { speak: true });
    return;
  }
  const kanaSay = e.target.closest('[data-kana-say]');
  if (kanaSay) {
    const k = KANA_BY_ID[kanaSay.dataset.kanaSay];
    if (k) speakClip(`jp_k_${k.id}`, k.h, { lang: 'jp' });
    return;
  }
  const kanaSlow = e.target.closest('[data-kana-slow]');
  if (kanaSlow) {
    const k = KANA_BY_ID[kanaSlow.dataset.kanaSlow];
    if (k) speakClip(`jp_k_${k.id}`, k.h, { lang: 'jp', slow: true });
    return;
  }
  const kanaWord = e.target.closest('[data-kana-word]');
  if (kanaWord) {
    const k = KANA_BY_ID[kanaWord.dataset.kanaWord];
    if (k) speakClip(`jp_kw_k_${k.id}`, k.word, { lang: 'jp' });
    return;
  }
  const kanaTrace = e.target.closest('[data-kana-trace]');
  if (kanaTrace) {
    playSfx('tap');
    openKanaTracer(kanaTrace.dataset.kanaTrace);
    return;
  }
  const kanaPlayRow = e.target.closest('[data-kana-play-row]');
  if (kanaPlayRow) {
    playSfx('tap');
    playKanaRow(kanaPlayRow.dataset.kanaPlayRow);
    return;
  }
  const kanaGame = e.target.closest('[data-kana-game]');
  if (kanaGame) {
    playSfx('tap');
    startKanaGame(kanaGame.dataset.kanaGame, kanaGame.dataset.row || 'row_a');
    return;
  }
  if (e.target.closest('[data-toggle-katakana]')) {
    state.set.showKatakana = !state.set.showKatakana;
    saveState();
    playSfx('tap');
    renderHome({ focusResume: false });
    return;
  }

  const tab = e.target.closest('.stage-tab');
  if (tab) {
    const course = getCourse();
    if (!state.stageByCourse) state.stageByCourse = { en: 'all', jp: 'all' };
    state.stageByCourse[course.id] = tab.dataset.stage;
    if (course.id === 'en') state.stage = tab.dataset.stage;
    saveState();
    playSfx('tap');
    renderHome({ focusResume: false });
    return;
  }
  const btn = e.target.closest('.station-btn');
  if (!btn) return;
  if (btn.dataset.open !== '1') {
    playSfx('bad');
    showToast('先完成上一关，或在右上角 ⚙️ 开启「解锁全部」哦 🔒');
    return;
  }
  playSfx('tap');
  startStation(+btn.dataset.book, +btn.dataset.st, state.course);
});

$('#lBody').addEventListener('click', e => {
  if (!lesson) return;
  const step = lesson.steps[lesson.i];
  const isJp = isJpBook(lesson.book);
  const lang = bookLang(lesson.book);

  // Storybook page-turn controls & dots
  if (e.target.closest('[data-page-prev]')) {
    flipStory(-1);
    return;
  }
  if (e.target.closest('[data-page-next]')) {
    flipStory(1);
    return;
  }
  const dot = e.target.closest('[data-goto-page]');
  if (dot) {
    goToStoryPage(+dot.dataset.gotoPage);
    return;
  }

  // Option selection
  const opt = e.target.closest('[data-opt]');
  if (opt) {
    selectOption(+opt.dataset.opt);
    return;
  }

  // Clickable keyword pill in storybook
  const kwEl = e.target.closest('[data-kw]');
  if (kwEl) {
    e.stopPropagation();
    playSfx('pop');
    const kw = kwEl.dataset.kw;
    speakClip(kwKey(kw, lesson.book), kw, { lang });
    return;
  }

  // Storybook tap illustration
  const artBtn = e.target.closest('[data-art-tap]');
  if (artBtn && step.page) {
    if (suppressTapAfterSwipe) return;
    artBtn.classList.remove('bounce');
    void artBtn.offsetWidth;
    artBtn.classList.add('bounce');
    speakClip(primaryClipKey(lesson.book, step.page.id), step.page.en, { lang });
    return;
  }

  // Picture wall card tap
  const wallCard = e.target.closest('[data-wall]');
  if (wallCard && step.pages) {
    const idx = +wallCard.dataset.wall;
    const p = step.pages[idx];
    speakClip(primaryClipKey(lesson.book, p.id), p.en, {
      lang,
      onStart: () => litWallCard(idx),
      onEnd: () => litWallCard(-1),
    });
    return;
  }

  // Play all in wall
  if (e.target.closest('[data-play-all]') && step.pages) {
    runWallPlayAll(step.pages);
    return;
  }

  // Toggle Romaji visibility in Japanese storybook
  if (e.target.closest('[data-toggle-romaji]')) {
    state.set.showRomaji = !state.set.showRomaji;
    saveState();
    const btn = e.target.closest('[data-toggle-romaji]');
    btn.classList.toggle('on', state.set.showRomaji);
    btn.textContent = state.set.showRomaji ? '罗马音：开' : '罗马音：关';
    $('#storyRomaji')?.classList.toggle('hide', !state.set.showRomaji);
    return;
  }

  // Toggle Chinese visibility in storybook
  if (e.target.closest('[data-toggle-zh]')) {
    state.set.showZh = !state.set.showZh;
    saveState();
    const btn = e.target.closest('[data-toggle-zh]');
    btn.classList.toggle('on', state.set.showZh);
    btn.textContent = state.set.showZh ? '中文：显示' : '中文：隐藏';
    $('#storyZh')?.classList.toggle('hide', !state.set.showZh);
    return;
  }

  // Toggle pure listening mode
  if (e.target.closest('[data-toggle-hide]')) {
    state.set.hideListenText = !state.set.hideListenText;
    saveState();
    const btn = e.target.closest('[data-toggle-hide]');
    const hide = state.set.hideListenText;
    btn.classList.toggle('on', hide);
    btn.textContent = hide ? '🙈 纯听力：开' : (isJp ? '👀 显示日语' : '👀 显示英文');
    const bubble = $('#lBody .sent-bubble');
    if (bubble && step.page) {
      bubble.classList.toggle('hidden-text', hide);
      const rm = isJp && state.set.showRomaji && step.page.romaji ? `<span class="opt-romaji">${esc(step.page.romaji)}</span>` : '';
      bubble.innerHTML = hide ? '🎧 仔细听，点喇叭可重播…' : `${highlightKw(step.page.en, step.page.kw, false, isJp)}${rm}`;
    }
    return;
  }

  // Chinese narration button
  if (e.target.closest('[data-say-zh]') && step.page) {
    // Also show Chinese if it was hidden so kid can read along
    $('#storyZh')?.classList.remove('hide');
    speakClip(zhClipKey(step.page.id), step.page.zh, { lang: 'zh' });
    return;
  }

  // Kana hint button (listen to example word in kana_listen)
  if (e.target.closest('[data-kana-hint]') && step.kana) {
    speakClip(`jp_kw_k_${step.kana.id}`, step.kana.word, { lang: 'jp' });
    return;
  }

  // Slow primary-language button
  if (e.target.closest('[data-slow]')) {
    if (step.type === 'kana_listen') speakClip(`jp_k_${step.kana.id}`, step.kana.h, { lang: 'jp', slow: true });
    else if (step.type === 'kana_match') speakClip(`jp_kw_k_${step.kana.id}`, step.kana.word, { lang: 'jp', slow: true });
    else if (step.type === 'quiz') speakClip(primaryClipKey(lesson.book, step.quiz.id), step.quiz.q, { lang, slow: true });
    else if (step.page) speakClip(primaryClipKey(lesson.book, step.page.id), step.page.en, { lang, slow: true });
    return;
  }

  // Normal primary-language button or sentence bubble
  if (e.target.closest('[data-say]')) {
    if (step.type === 'kana_listen') speakClip(`jp_k_${step.kana.id}`, step.kana.h, { lang: 'jp' });
    else if (step.type === 'kana_match') speakClip(`jp_kw_k_${step.kana.id}`, step.kana.word, { lang: 'jp' });
    else if (step.type === 'quiz') speakClip(primaryClipKey(lesson.book, step.quiz.id), step.quiz.q, { lang });
    else if (step.page) speakClip(primaryClipKey(lesson.book, step.page.id), step.page.en, { lang });
  }
});

$('#lMain').addEventListener('click', () => {
  if (!lesson) return;
  const step = lesson.steps[lesson.i];
  if (step.type === 'story_page' || step.type === 'story_wall' || lesson.checked) {
    advanceStep();
  } else if (lesson.sel !== null) {
    checkAnswer();
  }
});

$('#lQuit').addEventListener('click', () => {
  openModal(`
    <h3>要返回绘本书架吗？</h3>
    <p>现在退出，这一关的进度不会保存哦。</p>
    <div class="sheet-btns">
      <button class="btn ghost" data-close>继续学习</button>
      <button class="btn red" id="confirmQuit">返回书架</button>
    </div>
  `);
  $('#confirmQuit').onclick = () => {
    closeModal();
    stopSpeech();
    lesson = null;
    renderHome({ focusResume: true });
  };
});

$('#topLangSwitch')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-course]');
  if (!btn) return;
  const nextCourse = btn.dataset.course;
  if (nextCourse && nextCourse !== state.course && COURSES[nextCourse]) {
    state.course = nextCourse;
    saveState();
    playSfx('tap');
    renderHome({ focusResume: false });
  }
});

$('#hSettings').addEventListener('click', openSettings);
$('#hMusic').addEventListener('click', () => {
  state.set.music = !state.set.music;
  saveState();
  syncAudioSettings();
  $('#hMusic').classList.toggle('off', !state.set.music);
  updateBgm($('#home').classList.contains('on'));
  showToast(state.set.music ? '背景音乐：开 🎵' : '背景音乐：关');
});

$('#modal').addEventListener('click', e => {
  if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal();
});

document.addEventListener('pointerdown', () => {
  if ($('#home').classList.contains('on')) updateBgm(true);
});

// Keyboard shortcuts: 1-4 select, ArrowLeft/Right turn storybook pages, Enter check/continue, Space replay audio
document.addEventListener('keydown', e => {
  if ($('#modal').classList.contains('on')) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if (!lesson || !$('#lesson').classList.contains('on')) return;
  const step = lesson.steps[lesson.i];
  if (step.type === 'story_page' || step.type === 'story_wall') {
    if (e.key === 'ArrowRight') { e.preventDefault(); flipStory(1); return; }
    if (e.key === 'ArrowLeft' && lesson.i > 0) { e.preventDefault(); flipStory(-1); return; }
  }
  if (e.key >= '1' && e.key <= '4') {
    selectOption(+e.key - 1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!$('#lMain').disabled) $('#lMain').click();
  } else if (e.key === ' ') {
    e.preventDefault();
    const lang = bookLang(lesson.book);
    if (step.type === 'kana_listen') speakClip(`jp_k_${step.kana.id}`, step.kana.h, { lang: 'jp' });
    else if (step.type === 'kana_match') speakClip(`jp_kw_k_${step.kana.id}`, step.kana.word, { lang: 'jp' });
    else if (step.type === 'quiz') speakClip(primaryClipKey(lesson.book, step.quiz.id), step.quiz.q, { lang });
    else if (step.page && step.type !== 'look') speakClip(primaryClipKey(lesson.book, step.page.id), step.page.en, { lang });
  }
});

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('wheel', () => { userScrolledHome = true; }, { passive: true });
window.addEventListener('touchmove', () => { userScrolledHome = true; }, { passive: true });

syncAudioSettings();
initSunnyBuddy();
onOfflineStatus(renderOfflineBar);
renderHome({ focusResume: true });
initOfflineSupport({ autoStart: true });
