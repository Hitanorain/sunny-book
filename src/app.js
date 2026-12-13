import { LEVEL_INFO, STAGES, STATIONS, BOOKS, PRAISES_EN, WIN_LINES } from './books.js?v=20261212a';
import {
  setAudioSettings,
  speakClip,
  playSequence,
  stopSpeech,
  prefetchClip,
  playSfx,
  updateBgm,
} from './audio.js?v=20261212a';
import { initSunnyBuddy } from './buddy.js?v=20261212a';
import {
  initOfflineSupport,
  onOfflineStatus,
  getOfflineStatus,
  startOfflineDownload,
  pauseOfflineDownload,
  clearOfflineCache,
} from './offline.js?v=20261212a';

const STORAGE_KEY = 'sunny-book-v1';
const DEFAULT_STATE = {
  done: {}, // { [bookId]: number_of_completed_stations }
  xp: 0,
  streak: 0,
  lastDay: '',
  stage: 'all',
  lastBookId: '',
  lastStIdx: 0,
  set: {
    showZh: true,
    hideListenText: false,
    rate: 1.0,
    sfx: true,
    music: true,
    unlockAll: false,
  },
};

let state = loadState();
let lesson = null;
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
const kwKey = kw => 'kw_' + kw.toLowerCase().replace(/\s+/g, '_');

const SPK_ICON = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>`;

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      ...DEFAULT_STATE,
      ...raw,
      done: { ...(raw.done || {}) },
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

function getResumeTarget() {
  const hasAnyDone = Object.values(state.done || {}).some(v => v > 0);
  if (!state.lastBookId && !hasAnyDone) return null;

  const findNextUnfinished = startIdx => {
    for (let offset = 0; offset < BOOKS.length; offset++) {
      const bi = (startIdx + offset) % BOOKS.length;
      const c = Math.min(state.done[BOOKS[bi].id] || 0, STATIONS.length);
      if (c < STATIONS.length) {
        return { bookIdx: bi, book: BOOKS[bi], stIdx: c, allCleared: false };
      }
    }
    return null;
  };

  if (state.lastBookId) {
    const lastIdx = BOOKS.findIndex(b => b.id === state.lastBookId);
    if (lastIdx >= 0) {
      const lastBook = BOOKS[lastIdx];
      const c = Math.min(state.done[lastBook.id] || 0, STATIONS.length);
      if (c < STATIONS.length) {
        return { bookIdx: lastIdx, book: lastBook, stIdx: c, allCleared: false };
      }
      const next = findNextUnfinished((lastIdx + 1) % BOOKS.length);
      if (next) return next;
      return { bookIdx: lastIdx, book: lastBook, stIdx: 0, allCleared: true };
    }
  }

  let inProgressIdx = -1;
  let lastCompletedIdx = -1;
  for (let i = 0; i < BOOKS.length; i++) {
    const c = Math.min(state.done[BOOKS[i].id] || 0, STATIONS.length);
    if (c > 0 && c < STATIONS.length && inProgressIdx === -1) inProgressIdx = i;
    if (c >= STATIONS.length) lastCompletedIdx = i;
  }
  if (inProgressIdx >= 0) {
    const b = BOOKS[inProgressIdx];
    return { bookIdx: inProgressIdx, book: b, stIdx: state.done[b.id] || 0, allCleared: false };
  }
  if (lastCompletedIdx >= 0) {
    const next = findNextUnfinished((lastCompletedIdx + 1) % BOOKS.length);
    if (next) return next;
    const b = BOOKS[lastCompletedIdx];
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

function highlightKw(text, kw, clickable = false) {
  const safe = esc(text);
  if (!kw) return safe;
  const escapedKw = esc(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cls = clickable ? 'kw-pill' : 'kw-pill';
  const attr = clickable ? ` data-kw="${esc(kw)}" title="点我听单词"` : '';
  return safe.replace(new RegExp(`\\b(${escapedKw})\\b`, 'i'), `<span class="${cls}"${attr}>$1</span>`);
}

function sayControls({ showZhBtn = false } = {}) {
  return `
    <button class="spk-btn main" data-say aria-label="朗读英文" title="再听一遍">${SPK_ICON}</button>
    <button class="spk-btn slow" data-slow aria-label="慢速朗读" title="慢速听">🐢</button>
    ${showZhBtn ? `<button class="spk-btn zh-btn" data-say-zh aria-label="听中文" title="听绘本姐姐读中文">🔊 中文</button>` : ''}
  `;
}

// ================= Home Screen =================
function totalProgress() {
  let done = 0;
  let total = BOOKS.length * STATIONS.length;
  for (const b of BOOKS) {
    done += Math.min(state.done[b.id] || 0, STATIONS.length);
  }
  return [done, total];
}

function renderHome({ focusResume = false } = {}) {
  const [done, total] = totalProgress();
  $('#hXp span').textContent = state.xp;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const streakActive = state.lastDay === todayStr() || state.lastDay === todayStr(y);
  $('#hStreak span').textContent = state.streak;
  $('#hStreak').classList.toggle('off', !streakActive);
  $('#hMusic').classList.toggle('off', !state.set.music);

  const resume = getResumeTarget();
  if (focusResume && resume && state.stage && state.stage !== 'all' && state.stage !== resume.book.stage) {
    state.stage = resume.book.stage;
    saveState();
  }

  const activeStage = state.stage || 'all';
  const stageTabsHtml = `
    <nav class="stage-tabs" aria-label="阶段筛选">
      ${STAGES.map(st => `
        <button class="stage-tab${activeStage === st.id ? ' on' : ''}" data-stage="${st.id}">
          ${esc(st.name)} <small>${esc(st.badge)}</small>
        </button>
      `).join('')}
    </nav>
  `;

  const resumeBannerHtml = resume ? `
    <section class="resume-bar" style="--bc:${resume.book.color};--bcd:${resume.book.colorDark};--bsoft:${resume.book.colorSoft}">
      <img class="resume-thumb" src="images/${resume.book.cover}" alt="${esc(resume.book.title)}">
      <div class="resume-info">
        <div class="resume-tag">${resume.allCleared ? '🎉 全馆已通关 · 去复习' : '📍 上次学到这里'}</div>
        <div class="resume-title">${esc(resume.book.badge)} · ${esc(resume.book.titleZh)}</div>
        <div class="resume-next">下一关：${STATIONS[resume.stIdx].icon} ${esc(STATIONS[resume.stIdx].name)}（${esc(STATIONS[resume.stIdx].en)}）</div>
      </div>
      <div class="resume-actions">
        <button class="resume-go" data-resume-go="${resume.bookIdx}" data-resume-st="${resume.stIdx}">▶ 继续学习</button>
        <button class="resume-loc" data-resume-loc="${esc(resume.book.id)}" title="定位到这本绘本">定位</button>
      </div>
    </section>
  ` : '';

  const stageMeta = Object.fromEntries(STAGES.map(st => [st.id, st]));
  let lastStage = '';

  const booksHtml = BOOKS.map((book, bi) => {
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
    const completed = Math.min(state.done[book.id] || 0, STATIONS.length);
    const allDone = completed >= STATIONS.length;
    const isResumeCard = !!(resume && resume.book.id === book.id);
    const stationsHtml = STATIONS.map((st, si) => {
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
            <h2 class="book-title">${esc(book.title)}</h2>
            <div class="book-zh">${esc(book.titleZh)} · ${book.pages.length} 页精绘插画</div>
            <div class="book-focus">核心词：${esc(book.focus)}</div>
          </div>
        </div>
        <div class="station-trail">${stationsHtml}</div>
      </article>
    `;
  }).join('');

  $('#homeMain').innerHTML = `
    <section class="level-hero">
      <div class="hero-row">
        <div>
          <span class="hero-pill">✨ RAZ Level A 精绘体系 · 双语原声</span>
          <h1>${esc(LEVEL_INFO.title)}</h1>
          <p>${esc(LEVEL_INFO.subtitle)}</p>
        </div>
        <div class="hero-score">${done} / ${total} 关</div>
      </div>
      <div class="hero-bar"><i style="width:${(done / total) * 100}%"></i></div>
    </section>

    ${resumeBannerHtml}

    <div class="offline-bar" id="offlineBar"></div>

    ${stageTabsHtml}
    <div class="books-list">${booksHtml}</div>

    <div class="demo-note">
      💡 当前已上线 <b>${BOOKS.length}</b> 个 RAZ Level A 精绘单元（目标扩充至 60–80 单元，之后继续向 Level B 进阶）。每本第 1 关「听绘本」支持左右滑动/点两侧箭头翻页，右上角 ⚙️ 可调语速与解锁全部。
    </div>
  `;

  const shouldFocus = !!(focusResume && resume);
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
function buildStationSteps(book, stIdx) {
  const stId = STATIONS[stIdx].id;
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

function startStation(bookIdx, stIdx) {
  stopSpeech();
  const book = BOOKS[bookIdx];
  state.lastBookId = book.id;
  state.lastStIdx = stIdx;
  saveState();
  const steps = buildStationSteps(book, stIdx);
  lesson = {
    bookIdx,
    stIdx,
    book,
    station: STATIONS[stIdx],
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
  PRAISES_EN.forEach(p => prefetchClip(p.id));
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
                <button class="mini-toggle${state.set.showZh ? ' on' : ''}" data-toggle-zh>${state.set.showZh ? '中文：显示' : '中文：隐藏'}</button>
              </div>
              <div class="story-text-card">
                <div class="story-en">${highlightKw(p.en, p.kw, true)}</div>
                <div class="story-zh${state.set.showZh ? '' : ' hide'}" id="storyZh">${esc(p.zh)}</div>
                <div class="story-controls">
                  ${sayControls({ showZhBtn: true })}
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
            <b>${highlightKw(p.en, p.kw, false)}</b>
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
          <button class="mini-toggle${hideTxt ? ' on' : ''}" data-toggle-hide>${hideTxt ? '🙈 纯听力：开' : '👀 显示英文'}</button>
        </div>
        <h2 class="prompt-title">听一听，选出正确的插画</h2>
        <div class="say-bar">
          ${sayControls()}
          <div class="sent-bubble${hideTxt ? ' hidden-text' : ''}" data-say>
            ${hideTxt ? '🎧 仔细听，点喇叭可重播…' : highlightKw(p.en, p.kw, false)}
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
            <button class="sent-opt" data-opt="${idx}">
              <span class="opt-num">${idx + 1}</span>
              ${highlightKw(o.en, o.kw, false)}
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
          ${sayControls()}
          <div class="sent-bubble" data-say>🎧 点喇叭听完整句子</div>
        </div>
        <div class="fill-sentence">
          ${esc(p.blank.pre)}<span class="blank-slot" id="blankSlot">___</span>${esc(p.blank.post)}
        </div>
        <div class="tile-row">
          ${step.words.map((w, idx) => `
            <button class="word-tile" data-opt="${idx}">${esc(w)}</button>
          `).join('')}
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
          ${sayControls()}
          <div class="sent-bubble" data-say>
            ${esc(qz.q)}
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
  }

  $('#lBody').innerHTML = html;
  if (step.type === 'story_page') bindBookSwipe();

  // Auto-speak for audio-led modes
  if (step.type === 'story_page' || step.type === 'listen' || step.type === 'fill') {
    speakClip(`en_${step.page.id}`, step.page.en);
  } else if (step.type === 'quiz') {
    speakClip(`en_${step.quiz.id}`, step.quiz.q);
  } else if (step.type === 'story_wall') {
    runWallPlayAll(step.pages);
  }

  // Prefetch next step audio
  const nextStep = lesson.steps[lesson.i + 1];
  if (nextStep) {
    if (nextStep.page) prefetchClip(`en_${nextStep.page.id}`);
    if (nextStep.quiz) prefetchClip(`en_${nextStep.quiz.id}`);
  }
}

function litWallCard(idx) {
  document.querySelectorAll('.wall-card').forEach((el, j) => {
    el.classList.toggle('active', j === idx);
  });
}

function runWallPlayAll(pages) {
  playSequence(
    pages.map((p, idx) => ({
      key: `en_${p.id}`,
      fallbackText: p.en,
      lang: 'en',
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

  if (step.type === 'look') {
    const chosen = step.opts[idx];
    speakClip(`en_${chosen.id}`, chosen.en);
  } else if (step.type === 'fill') {
    const word = step.words[idx];
    const slot = $('#blankSlot');
    if (slot) {
      slot.textContent = word;
      slot.classList.add('filled');
    }
    speakClip(kwKey(word), word);
  }

  $('#lMain').disabled = false;
}

function pickPraise() {
  let idx;
  do { idx = (Math.random() * PRAISES_EN.length) | 0; } while (idx === lastPraiseIdx);
  lastPraiseIdx = idx;
  return PRAISES_EN[idx];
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

  if (isRight) {
    lesson.ok++;
    lesson.combo++;
    lesson.bestCombo = Math.max(lesson.bestCombo, lesson.combo);
    const praise = pickPraise();
    playSfx('ok');
    popCelebration(praise.text);
    speakClip(praise.id, praise.text);
    foot.className = 'foot ok';
    fb.innerHTML = `
      <div class="fb-face">☀️</div>
      <div class="fb-text">
        <b>${esc(praise.text)} 🎉</b>
        <p>${highlightKw(targetPage.en, targetPage.kw, false)}<span>${esc(targetPage.zh)}</span></p>
      </div>
    `;
  } else {
    lesson.bad++;
    lesson.combo = 0;
    playSfx('bad');
    stopSpeech();
    setTimeout(() => {
      if (lesson && lesson.checked && lesson.steps[lesson.i] === step) {
        speakClip(`en_${targetPage.id}`, targetPage.en);
      }
    }, 620);
    foot.className = 'foot bad';
    fb.innerHTML = `
      <div class="fb-face">🤔</div>
      <div class="fb-text">
        <b>再看一看绿色框里的正确答案哦</b>
        <p>${highlightKw(targetPage.en, targetPage.kw, false)}<span>${esc(targetPage.zh)}</span></p>
      </div>
    `;
    // Queue a friendly retry at the end once
    const retryKey = step.type === 'quiz' ? step.quiz.id : targetPage.id;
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

  const bookId = lesson.book.id;
  state.lastBookId = bookId;
  state.lastStIdx = lesson.stIdx;
  if ((state.done[bookId] || 0) <= lesson.stIdx) {
    state.done[bookId] = lesson.stIdx + 1;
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

  // Randomly pick an English or Chinese celebration voice (never repeating the previous one!)
  let wi;
  do { wi = (Math.random() * WIN_LINES.length) | 0; } while (wi === lastWinIdx && WIN_LINES.length > 1);
  lastWinIdx = wi;
  const winLine = WIN_LINES[wi];
  setTimeout(() => {
    speakClip(winLine.id, winLine.text, { lang: winLine.lang });
  }, 450);

  const hasNextStation = lesson.stIdx + 1 < STATIONS.length;
  const nextBookIdx = hasNextStation ? lesson.bookIdx : lesson.bookIdx + 1;
  const nextStIdx = hasNextStation ? lesson.stIdx + 1 : 0;
  const hasNextBook = !hasNextStation && nextBookIdx < BOOKS.length;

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
    ${hasNextStation ? `<button class="btn sun" id="fNextSt">下一关：${STATIONS[nextStIdx].icon} ${STATIONS[nextStIdx].name} →</button>` : ''}
    ${hasNextBook ? `<button class="btn sun" id="fNextBook">下一本：📖 ${esc(BOOKS[nextBookIdx].titleZh)} →</button>` : ''}
  `;

  $('#fHome').onclick = () => { stopSpeech(); lesson = null; renderHome({ focusResume: true }); };
  if (hasNextStation) {
    $('#fNextSt').onclick = () => startStation(nextBookIdx, nextStIdx);
  }
  if (hasNextBook) {
    $('#fNextBook').onclick = () => startStation(nextBookIdx, 0);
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
      <div>原声语音包<small>已预生成 ${clipCount} 条 Google Gemini 3.8 双语原声</small></div>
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
      <div>绘本默认显示中文<small>听绘本时在英文下方显示中文翻译</small></div>
      <button class="switch${state.set.showZh ? ' on' : ''}" data-set="showZh"></button>
    </div>
    <div class="set-row">
      <div>纯听力模式<small>「听音找图」隐藏英文，纯靠耳朵听</small></div>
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
      <button class="btn ghost" id="sTestEn">🔊 试听英文</button>
      <button class="btn sun" id="sTestZh">🔊 试听中文</button>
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
  $('#sRate').onchange = () => speakClip('en_col_apple_red', 'The apple is red.');

  $('#sOffSync').onclick = () => {
    startOfflineDownload();
    showToast('已开始同步离线插画与语音缓存 📥');
  };
  $('#sOffClear').onclick = async () => {
    await clearOfflineCache();
    showToast('离线缓存已清空');
  };

  $('#sTestEn').onclick = () => speakClip('en_col_apple_red', 'The apple is red.');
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
  const resumeGo = e.target.closest('[data-resume-go]');
  if (resumeGo) {
    playSfx('tap');
    startStation(+resumeGo.dataset.resumeGo, +resumeGo.dataset.resumeSt);
    return;
  }
  const resumeLoc = e.target.closest('[data-resume-loc]');
  if (resumeLoc) {
    playSfx('tap');
    const bid = resumeLoc.dataset.resumeLoc;
    const targetBook = BOOKS.find(b => b.id === bid);
    if (targetBook && state.stage !== 'all' && state.stage !== targetBook.stage) {
      state.stage = targetBook.stage;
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
  const tab = e.target.closest('.stage-tab');
  if (tab) {
    state.stage = tab.dataset.stage;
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
  startStation(+btn.dataset.book, +btn.dataset.st);
});

$('#lBody').addEventListener('click', e => {
  if (!lesson) return;
  const step = lesson.steps[lesson.i];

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
    speakClip(kwKey(kw), kw);
    return;
  }

  // Storybook tap illustration
  const artBtn = e.target.closest('[data-art-tap]');
  if (artBtn && step.page) {
    if (suppressTapAfterSwipe) return;
    artBtn.classList.remove('bounce');
    void artBtn.offsetWidth;
    artBtn.classList.add('bounce');
    speakClip(`en_${step.page.id}`, step.page.en);
    return;
  }

  // Picture wall card tap
  const wallCard = e.target.closest('[data-wall]');
  if (wallCard && step.pages) {
    const idx = +wallCard.dataset.wall;
    const p = step.pages[idx];
    speakClip(`en_${p.id}`, p.en, {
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
    btn.textContent = hide ? '🙈 纯听力：开' : '👀 显示英文';
    const bubble = $('#lBody .sent-bubble');
    if (bubble && step.page) {
      bubble.classList.toggle('hidden-text', hide);
      bubble.innerHTML = hide ? '🎧 仔细听，点喇叭可重播…' : highlightKw(step.page.en, step.page.kw, false);
    }
    return;
  }

  // Chinese narration button
  if (e.target.closest('[data-say-zh]') && step.page) {
    // Also show Chinese if it was hidden so kid can read along
    $('#storyZh')?.classList.remove('hide');
    speakClip(`zh_${step.page.id}`, step.page.zh, { lang: 'zh' });
    return;
  }

  // Slow English button
  if (e.target.closest('[data-slow]')) {
    if (step.type === 'quiz') speakClip(`en_${step.quiz.id}`, step.quiz.q, { slow: true });
    else if (step.page) speakClip(`en_${step.page.id}`, step.page.en, { slow: true });
    return;
  }

  // Normal English button or sentence bubble
  if (e.target.closest('[data-say]')) {
    if (step.type === 'quiz') speakClip(`en_${step.quiz.id}`, step.quiz.q);
    else if (step.page) speakClip(`en_${step.page.id}`, step.page.en);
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
    if (step.type === 'quiz') speakClip(`en_${step.quiz.id}`, step.quiz.q);
    else if (step.page && step.type !== 'look') speakClip(`en_${step.page.id}`, step.page.en);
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
