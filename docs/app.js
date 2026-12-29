/* ============================================================================
   Hcung · Web Học Tập — client
   No framework, no build step. One file because the whole app is a handful of
   views and a proctoring loop; splitting it would add import plumbing without
   adding clarity.

   Sections
     1  constants and state
     2  proctoring
     3  helpers
     4  boot and routing
     5  home (practice by subject)
     6  papers (real exam corpus)
     7  arena (timed sprint)
     8  english (vocab + grammar)
     9  board, events
    10  admin
    11  auth
   ========================================================================= */
'use strict';

/* ─────────────────────────────────────────────────────── 1. state */

// Empty means "same origin": correct when the page is served by exam-server.exe itself.
// On GitHub Pages, docs/config.js sets window.HCUNG_API to the home server's address.
const API = (typeof window !== 'undefined' && window.HCUNG_API) ? window.HCUNG_API : '';
const DEVICE_KEY = 'hcung_device_v1';
const S = {
  me: null,
  meta: null,
  view: 'home',
  subject: 'toan',
  topic: '',
  question: null,
  startedAt: 0,
  answered: false,
  mastery: [],
  stats: { answered: 0, correct: 0 },
  streak: 0,
  points: 0,
  todayPoints: 0,
  boardScope: 'week',
  adminTab: 'overview',
  events: [],
  announcements: [],
  // exam papers
  examSubject: '',
  examOnlyTerm: '',
  examTier: '',
  examTerm: '',
  examQuery: '',
  paper: null,
  paperAnswers: {},
  paperStartedAt: 0,
  // arena
  sprint: null,
  sprintAnswers: {},
  sprintStartedAt: 0,
  sprintLeft: 0,
  // english
  enTab: 'vocab',
  enLevel: '',
  enTopic: '',
  enPage: 0,
  enQuiz: null,
  enQuizState: { picked: null, revealed: false },
  grammarGroup: '',
  grammarItem: null,
  grammarState: { picked: null, revealed: false },
};

const SUBJECT_COLOR = {
  toan: '#60a5fa', ly: '#a78bfa', vatly: '#a78bfa', hoa: '#f472b6',
  sinh: '#4ade80', anh: '#fbbf24', van: '#fb923c', su: '#f87171', dia: '#38bdf8',
};

const SUBJECT_LABEL = {
  toan: 'Toán', ly: 'Vật lí', vatly: 'Vật lí', hoa: 'Hoá học', sinh: 'Sinh học',
  anh: 'Tiếng Anh', van: 'Ngữ văn', su: 'Lịch sử', dia: 'Địa lí',
};

const TERM_LABEL = {
  tn: 'Ôn thi tốt nghiệp',
  hk2: 'Học kỳ 2',
  hk1: 'Học kỳ 1',
  khac: 'Khác',
};

/* ─────────────────────────────────────────────────────── 2. proctoring */

const SIG = {
  visibility_hidden: 0,
  blur: 0,
  fullscreen_exit: 0,
  copy_attempt: 0,
  paste_attempt: 0,
  automation_flag: false,
  clock_skew: false,
  repeated_question: 0,
};
const seenIds = new Set();
let lastTick = Date.now();
let hiddenAt = 0;

function resetSignals() {
  for (const k of Object.keys(SIG)) {
    SIG[k] = typeof SIG[k] === 'boolean' ? false : 0;
  }
}

function initProctoring() {
  SIG.automation_flag = !!(navigator.webdriver || window.__nightmare ||
    window._phantom || window.callPhantom);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      SIG.visibility_hidden += 1;
      hiddenAt = Date.now();
    } else if (hiddenAt) {
      const away = (Date.now() - hiddenAt) / 1000;
      hiddenAt = 0;
      if (away > 3) {
        showNudge('Bạn vừa rời tab',
          `Rời ${away.toFixed(0)} giây. Điểm mastery của câu này có thể bị giới hạn.`);
      }
    }
  });

  window.addEventListener('blur', () => { SIG.blur += 1; });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) SIG.fullscreen_exit += 1;
  });

  document.addEventListener('copy', (e) => {
    SIG.copy_attempt += 1;
    if (!window.__allowCopy) {
      e.preventDefault();
      toast('Không copy được đề trong lúc làm bài', 'bad');
    }
  });
  document.addEventListener('cut', (e) => { SIG.copy_attempt += 1; e.preventDefault(); });
  document.addEventListener('paste', () => { SIG.paste_attempt += 1; });
  document.addEventListener('contextmenu', (e) => {
    if (S.question && !S.answered) { e.preventDefault(); SIG.copy_attempt += 1; }
  });

  setInterval(() => {
    const now = Date.now();
    if (now < lastTick - 5000) SIG.clock_skew = true;
    lastTick = now;
  }, 2000);
}

/* ─────────────────────────────────────────────────────── 3. helpers */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(msg, kind) {
  const box = $('#toasts');
  if (!box) return;
  const t = el('div', 'toast' + (kind ? ' ' + kind : ''), esc(msg));
  box.appendChild(t);
  setTimeout(() => {
    t.style.transition = 'opacity .2s, transform .2s';
    t.style.opacity = '0';
    t.style.transform = 'translateY(6px)';
    setTimeout(() => t.remove(), 220);
  }, 2800);
}

let nudgeTimer = null;
function showNudge(title, body) {
  const n = $('#nudge');
  if (!n) return;
  $('#nudge-title').textContent = title;
  $('#nudge-body').textContent = body;
  n.hidden = false;
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => { n.hidden = true; }, 8000);
}

async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      // the session cookie has to travel when the API is on another origin
      credentials: API ? 'include' : 'same-origin',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (netErr) {
    // No HTTP response at all: the server is down, not complaining. On the public build
    // this is the normal state whenever the home machine is off, so it must read as
    // "closed for maintenance", not as a broken page.
    showMaintenance({
      title: 'Server đang tắt',
      body: 'Máy chủ học tập hiện không chạy. Trang sẽ tự thử lại mỗi 20 giây.',
    });
    throw new Error('offline');
  }
  if (res.status === 503) {
    const j = await res.json().catch(() => ({}));
    if (j.maintenance) { showMaintenance(j); throw new Error('maintenance'); }
  }
  if (!res.ok) {
    let text = '';
    try { text = await res.text(); } catch { text = ''; }
    let msg = text.replace(/^"/, '').replace(/"$/, '') || 'lỗi ' + res.status;
    // the server sometimes returns a JSON body for errors; lift its message
    if (text.startsWith('{')) {
      try {
        const j = JSON.parse(text);
        if (j.error) msg = j.error;
      } catch { /* keep the raw text */ }
    }
    throw new Error(msg);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id || id.length < 8) {
    const a = new Uint8Array(8);
    crypto.getRandomValues(a);
    id = 'dev_' + Array.from(a, (b) => b.toString(36)).join('').slice(0, 14);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function hue(id) { return SUBJECT_COLOR[id] || '#94a3b8'; }
function subjectName(id) {
  return (S.meta?.subjects || []).find((s) => s.id === id)?.name || SUBJECT_LABEL[id] || id;
}

/** Render `$...$` inside a node. KaTeX is deferred, so this is a no-op until loaded. */
function typeset(node) {
  if (!node) return;
  if (!window.renderMathInElement) return;
  try {
    window.renderMathInElement(node, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
    });
  } catch { /* raw text is still readable */ }
}

function fmtSeconds(s) {
  const m = Math.floor(s / 60);
  const r = Math.max(0, s % 60);
  return m + ':' + String(r).padStart(2, '0');
}

/* ─────────────────────────────────────────────────────── 4. boot */

let maintTimer = null;
function showMaintenance(obj) {
  const box = $('#maintenance');
  if (!box) return;
  $('#mnt-title').textContent = obj.title || 'Đang bảo trì';
  $('#mnt-body').textContent = obj.body || 'Hệ thống đang nâng cấp.';
  box.hidden = false;
  clearInterval(maintTimer);
  maintTimer = setInterval(checkMaintenance, 20000);
}

async function checkMaintenance() {
  try {
    const m = await api('/api/meta');
    const box = $('#maintenance');
    if (m.maintenance) {
      showMaintenance(m);
    } else if (box && !box.hidden) {
      box.hidden = true;
      clearInterval(maintTimer);
      boot();
    }
  } catch { /* server down: the banner stays, which is correct */ }
}

function paintAnnouncements() {
  const bar = $('#annbar');
  if (!bar) return;
  const list = S.meta?.announcements || [];
  const seen = JSON.parse(localStorage.getItem('hcung_ann_seen') || '[]');
  const a = list.find((x) => !seen.includes(x.id));
  if (!a) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.dataset.sev = a.severity || 'info';
  $('#ann-title').textContent = a.title || '';
  $('#ann-body').textContent = a.body || '';
  const x = $('#ann-x');
  x.onclick = () => {
    const now = JSON.parse(localStorage.getItem('hcung_ann_seen') || '[]');
    now.push(a.id);
    localStorage.setItem('hcung_ann_seen', JSON.stringify(now.slice(-40)));
    bar.hidden = true;
  };
}

async function boot() {
  try {
    S.meta = await api('/api/meta');
  } catch (e) {
    if (e.message !== 'maintenance') toast('Không kết nối được server', 'bad');
    return;
  }
  if (S.meta.maintenance) { showMaintenance(S.meta); return; }

  try { S.me = await api('/api/auth/me'); } catch { S.me = { signed_in: false }; }

  if (!S.me?.signed_in) {
    try {
      await api('/api/auth/guest', { method: 'POST', body: { device_id: deviceId() } });
      S.me = await api('/api/auth/me');
    } catch { /* offline: the sheet still works */ }
  }

  paintChrome();
  paintAnnouncements();
  await loadSummary();

  // Thưởng đăng nhập: một lần mỗi ngày, server quyết định số tiền.
  if (typeof claimLogin === 'function' && S.me?.signed_in) claimLogin();

  // Honour the deep link. `#papers` must open the papers view on first paint, not render
  // home and then rewrite the hash — that would make every shared link land on home.
  const fromHash = (location.hash || '').replace(/^#/, '');
  route(VIEWS[fromHash] ? fromHash : 'home');
}

async function loadSummary() {
  if (!S.me?.signed_in) return;
  try {
    const s = await api('/api/study/summary');
    S.streak = s.streak || 0;
    S.stats = s.stats || { answered: 0, correct: 0 };
    S.events = s.events || [];
    const today = await api('/api/board?scope=today');
    const mine = (today.rows || []).find((r) => r.user_id === S.me.user_id);
    S.todayPoints = mine ? mine.points : 0;
  } catch { /* summary is best-effort */ }
  paintChips();
}

function paintChips() {
  const sn = $('#streak-n'); if (sn) sn.textContent = S.streak;
  const pn = $('#points-n'); if (pn) pn.textContent = S.todayPoints;
  const av = $('#avatar-initial');
  if (av) av.textContent = (S.me?.display_name || '?').trim().charAt(0).toUpperCase() || '?';
}

function paintChrome() {
  const signed = !!S.me?.signed_in;
  const adm = $('#tab-admin');
  if (adm) adm.hidden = !(signed && S.me?.is_admin);
  paintChips();
}

const VIEWS = {
  home: viewHome, papers: viewPapers, arena: viewArena, english: viewEnglish,
  board: viewBoard, events: viewEvents, admin: viewAdmin,
};

/**
 * Route, and mirror the view into the URL hash.
 *
 * The hash is not decoration: it makes every view linkable, survives a reload, and makes
 * the back button work. Without it a refresh always dropped the learner back to the home
 * view, which is the kind of small loss that makes a site feel unfinished.
 */
function route(view, push) {
  S.view = VIEWS[view] ? view : 'home';
  $$('.tab').forEach((t) => {
    const on = t.dataset.go === S.view;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const v = $('#view');
  if (!v) return;
  v.innerHTML = '';
  VIEWS[S.view](v);
  if (push !== false) {
    const want = '#' + S.view;
    if (location.hash !== want) history.replaceState(null, '', want);
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

$$('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault();
  route(b.dataset.go);
}));

window.addEventListener('hashchange', () => {
  const want = (location.hash || '#home').slice(1);
  if (want !== S.view) route(want, false);
});

/* ─────────────────────────────────────────────────────── 5. home */

/* ── hub: the three study paths ─────────────────────────────────────────── */

/**
 * Three cards, because that is how the learner thinks about the work:
 * semester-2 revision, graduation revision, and a quick quiz per subject.
 * Each one is a filter over data that already exists, not a new dataset.
 */
function renderHub(root) {
  const wrap = el('section', 'hub');
  const cards = [
    {
      id: 'hk2',
      title: 'Ôn tập HK2',
      count: '4.137 câu',
      note: 'Đề học kỳ 2 của trường và sở, 51 đề',
      tone: '#4ade80',
      go: () => { S.examTerm = 'hk2'; S.examSubject = ''; S.paper = null; route('papers'); },
    },
    {
      id: 'tn',
      title: 'Ôn thi tốt nghiệp',
      count: '5.333 câu',
      note: 'Đề tổng hợp ôn TN, 121 đề, bám cấu trúc đề Bộ',
      tone: '#ffb454',
      go: () => { S.examTerm = 'tn'; S.examSubject = ''; S.paper = null; route('papers'); },
    },
    {
      id: 'quiz',
      title: 'Quiz từng môn',
      count: '1.095 câu',
      note: 'Trắc nghiệm, đúng/sai, trả lời ngắn — 7 môn',
      tone: '#60a5fa',
      go: () => route('home'),
    },
  ];

  cards.forEach((c) => {
    const b = el('button', 'hub-card');
    b.style.setProperty('--tone', c.tone);
    b.innerHTML = `
      <span class="hub-count">${esc(c.count)}</span>
      <b>${esc(c.title)}</b>
      <span class="hub-note">${esc(c.note)}</span>
      <span class="hub-go">Mở <svg viewBox="0 0 24 24" width="14" height="14" fill="none"
        stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 12h13"/><path d="m12 5 7 7-7 7"/></svg></span>`;
    b.addEventListener('click', c.go);
    wrap.appendChild(b);
  });

  root.appendChild(wrap);
}

function viewHome(root) {
  renderHub(root);
  const hero = el('section', 'hero');
  const answered = S.stats.answered || 0;
  const correct = S.stats.correct || 0;
  const acc = answered ? Math.round((correct / answered) * 100) : 0;
  hero.innerHTML = `
    <h1>Học đều mỗi ngày, <em>leo bảng vinh danh</em></h1>
    <p>${S.meta?.subjects?.length || 8} môn · ${S.meta?.daily_ceiling || 240} điểm mỗi ngày ·
       mastery giới hạn theo mức độ trung thực khi làm bài.</p>
    <div class="hero-stats">
      <div class="hero-stat"><b>${answered}</b><span>câu đã làm</span></div>
      <div class="hero-stat"><b>${acc}%</b><span>chính xác</span></div>
      <div class="hero-stat"><b>${S.streak}</b><span>ngày liên tiếp</span></div>
      <div class="hero-stat"><b>${S.todayPoints}</b><span>điểm hôm nay</span></div>
    </div>`;
  root.appendChild(hero);

  const layout = el('div', 'grid side');
  const left = el('div');
  const right = el('div', 'grid');

  // Lộ trình: người mới cần thấy thứ tự trước khi thấy danh sách môn.
  if (typeof renderPath === 'function') {
    renderPath(root, S.subject);
  }

  const cardS = el('section', 'card');
  cardS.appendChild(el('div', 'card-h', '<h3>Chọn môn</h3>'));
  const grid = el('div', 'subj-grid');
  (S.meta?.subjects || []).forEach((sub) => {
    const m = (S.me?.mastery || []).find((x) => x.subject === sub.id);
    const pct = m ? Math.round(Math.min(m.raw, m.cap)) : 0;
    const capped = m ? m.cap < 99 : false;
    const b = el('button', 'subj' + (sub.id === S.subject ? ' on' : ''));
    b.innerHTML = `
      <div class="subj-top">
        <span class="subj-dot" style="background:${hue(sub.id)}22;color:${hue(sub.id)}">
          ${esc(sub.name.charAt(0))}
        </span>
        <div style="min-width:0">
          <div class="subj-name">${esc(sub.name)}</div>
          <div class="subj-meta">${pct}% mastery · ×${sub.weight} điểm</div>
        </div>
      </div>
      <div class="bar${capped ? ' capped' : ''}"><i style="transform:scaleX(${pct / 100})"></i></div>`;
    b.addEventListener('click', () => {
      S.subject = sub.id;
      S.topic = '';
      $$('.subj', grid).forEach((n) => n.classList.remove('on'));
      b.classList.add('on');
      if (typeof renderPath === 'function') {
        const old = document.getElementById('path-card');
        if (old) old.remove();
      }
      loadTopics();
      loadQuestion();
      if (typeof renderPath === 'function') renderPath(root, sub.id);
    });
    grid.appendChild(b);
  });
  cardS.appendChild(grid);
  left.appendChild(cardS);

  // Topic chips: the "vừa học xong bài nào thì ôn ngay bài đó" path.
  const topicCard = el('section', 'card');
  topicCard.innerHTML = '<div class="card-h"><h3>Ôn theo bài</h3>' +
    '<span class="spacer"></span><span class="tiny" id="topic-hint">chọn bài để lọc câu</span></div>';
  const topicBox = el('div', 'chips');
  topicBox.id = 'topic-chips';
  topicCard.appendChild(topicBox);
  left.appendChild(topicCard);

  const qCard = el('section', 'card');
  qCard.id = 'q-card';
  qCard.innerHTML = '<div class="skel" style="height:180px"></div>';
  left.appendChild(qCard);
  setTimeout(() => { loadTopics(); loadQuestion(); }, 0);

  const evCard = el('section', 'card');
  evCard.innerHTML = '<div class="card-h"><h3>Event hôm nay</h3></div>';
  const evBox = el('div', 'grid');
  evBox.id = 'mini-events';
  evBox.innerHTML = '<div class="skel" style="height:74px"></div>';
  evCard.appendChild(evBox);
  right.appendChild(evCard);

  const bCard = el('section', 'card');
  bCard.innerHTML = '<div class="card-h"><h3>Bảng tuần</h3></div>';
  const bBox = el('div', 'board');
  bBox.id = 'mini-board';
  bBox.innerHTML = '<div class="skel" style="height:60px"></div>';
  bCard.appendChild(bBox);
  right.appendChild(bCard);

  layout.appendChild(left);
  layout.appendChild(right);
  root.appendChild(layout);

  loadMiniEvents();
  loadMiniBoard();
}

async function loadTopics() {
  const box = $('#topic-chips');
  if (!box) return;
  box.innerHTML = '<span class="skel" style="height:32px;flex:1 1 96px"></span>';
  try {
    const r = await api('/api/study/topics?subject=' + encodeURIComponent(S.subject));
    const rows = r.topics || [];
    box.innerHTML = '';
    if (!rows.length) {
      box.innerHTML = '<p class="tiny">Môn này chưa chia bài.</p>';
      return;
    }
    const all = el('button', 'chip-btn' + (S.topic ? '' : ' on'), 'Tất cả');
    all.addEventListener('click', () => { S.topic = ''; loadTopics(); loadQuestion(); });
    box.appendChild(all);

    rows.forEach((row) => {
      const b = el('button', 'chip-btn' + (S.topic === row.topic ? ' on' : ''));
      b.textContent = row.topic.length > 32 ? row.topic.slice(0, 30) + '\u2026' : row.topic;
      b.title = row.topic + ' \u00b7 ' + row.n + ' c\u00e2u';
      b.addEventListener('click', () => { S.topic = row.topic; loadTopics(); loadQuestion(); });
      box.appendChild(b);
    });

    const hint = $('#topic-hint');
    if (hint) hint.textContent = S.topic ? '\u0111ang l\u1ecdc m\u1ed9t b\u00e0i' : 'ch\u1ecdn b\u00e0i \u0111\u1ec3 l\u1ecdc c\u00e2u';
  } catch {
    box.innerHTML = '<p class="tiny">Kh\u00f4ng t\u1ea3i \u0111\u01b0\u1ee3c danh s\u00e1ch b\u00e0i.</p>';
  }
}

async function loadQuestion() {
  const card = $('#q-card');
  if (!card) return;
  card.innerHTML = '<div class="skel" style="height:180px"></div>';  try {
    const qs = new URLSearchParams({ subject: S.subject, limit: '1' });
    if (S.topic) qs.set('topic', S.topic);
    const r = await api('/api/study/next?' + qs.toString());
    const q = (r.questions || [])[0];
    if (!q) {
      card.innerHTML = '<div class="empty"><h3>Hết câu cho môn này</h3><p>Chọn môn khác để tiếp tục.</p></div>';
      return;
    }
    if (seenIds.has(q.id)) SIG.repeated_question += 1;
    seenIds.add(q.id);
    S.question = q;
    S.startedAt = Date.now();
    S.answered = false;
    renderQuestion(card, q);
  } catch (e) {
    if (e.message === 'maintenance') return;
    card.innerHTML = `<div class="empty"><h3>Không lấy được câu hỏi</h3><p>${esc(e.message)}</p></div>`;
  }
}

function renderQuestion(card, q) {
  const typeLabel = {
    mcq: 'Trắc nghiệm', true_false: 'Đúng / Sai', short_answer: 'Trả lời ngắn',
  }[q.type] || q.type;
  card.innerHTML = '';

  const top = el('div', 'q-top');
  top.innerHTML = `
    <span class="badge acc">${esc(subjectName(q.subject))}</span>
    <span class="badge">${esc(typeLabel)}</span>
    ${q.topic ? `<span class="badge">${esc(String(q.topic).slice(0, 28))}</span>` : ''}
    <span class="q-timer" id="q-timer">0s</span>`;
  card.appendChild(top);

  const stem = el('div', 'stem');
  stem.textContent = q.stem || '';
  card.appendChild(stem);

  const opts = el('div', 'opts');

  if (q.type === 'mcq') {
    Object.keys(q.options || {}).sort().forEach((k) => {
      const b = el('button', 'opt');
      const kk = el('span', 'opt-key', esc(k));
      const tt = el('span', 'opt-txt');
      tt.textContent = q.options[k];
      b.appendChild(kk);
      b.appendChild(tt);
      b.addEventListener('click', () => {
        if (S.answered) return;
        $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
        b.classList.add('picked');
        submit(k);
      });
      opts.appendChild(b);
    });
    card.appendChild(opts);
  } else if (q.type === 'true_false') {
    const list = el('div', 'tf-list');
    const marks = {};
    (q.statements || []).forEach((s) => {
      const row = el('div', 'tf-row');
      const t = el('span', 'itxt');
      t.innerHTML = `<b>${esc(s.key)})</b> `;
      const body = document.createElement('span');
      body.textContent = s.text;
      t.appendChild(body);
      row.appendChild(t);

      const tg = el('div', 'tf-toggle');
      ['D', 'S'].forEach((v) => {
        const b = el('button', 'tf-b');
        b.dataset.v = v;
        b.textContent = v === 'D' ? 'Đúng' : 'Sai';
        b.addEventListener('click', () => {
          if (S.answered) return;
          marks[s.key] = v;
          $$('.tf-b', tg).forEach((n) => n.classList.remove('on'));
          b.classList.add('on');
        });
        tg.appendChild(b);
      });
      row.appendChild(tg);
      list.appendChild(row);
    });
    card.appendChild(list);

    const act = el('div', 'q-actions');
    const go = el('button', 'btn primary', 'Trả lời');
    go.addEventListener('click', () => {
      const order = (q.statements || []).map((s) => {
        const m = marks[s.key];
        return m === 'D' ? 'Đ' : m === 'S' ? 'S' : '?';
      });
      if (order.some((x) => x === '?')) { toast('Chọn đủ 4 mệnh đề', 'bad'); return; }
      submit(order.join(''));
    });
    act.appendChild(go);
    card.appendChild(act);
  } else {
    const inp = el('input', 'short-in');
    inp.placeholder = 'Nhập đáp án…';
    inp.setAttribute('inputmode', 'text');
    card.appendChild(inp);
    const act = el('div', 'q-actions');
    const go = el('button', 'btn primary', 'Trả lời');
    go.addEventListener('click', () => {
      if (!inp.value.trim()) { toast('Chưa nhập đáp án', 'bad'); return; }
      submit(inp.value.trim());
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    act.appendChild(go);
    card.appendChild(act);
    setTimeout(() => inp.focus({ preventScroll: true }), 40);
  }

  typeset(stem);
  typeset(card);

  clearInterval(window.__qTimer);
  window.__qTimer = setInterval(() => {
    const t = $('#q-timer');
    if (!t || S.answered) { clearInterval(window.__qTimer); return; }
    t.textContent = Math.round((Date.now() - S.startedAt) / 1000) + 's';
  }, 500);
}

async function submit(answer) {
  if (S.answered || !S.question) return;
  S.answered = true;
  const seconds = (Date.now() - S.startedAt) / 1000;
  const q = S.question;

  try {
    const r = await api('/api/study/answer', {
      method: 'POST',
      body: { question_id: q.id, answer, seconds, signals: SIG },
    });

    const card = $('#q-card');
    if (card && q.type === 'mcq') {
      $$('.opt', card).forEach((n) => {
        const k = $('.opt-key', n).textContent.trim();
        n.disabled = true;
        if (k === r.expected) n.classList.add('right');
        else if (n.classList.contains('picked')) n.classList.add('wrong');
      });
    }
    if (card && q.type === 'true_false') {
      $$('.tf-b', card).forEach((b) => { b.disabled = true; });
    }

    const fb = el('div', 'feedback ' + (r.correct ? 'ok' : 'bad'));
    const head = r.correct ? '✓ Chính xác' : '✕ Chưa đúng — đáp án ' + r.expected;
    fb.innerHTML = `<h4>${esc(head)}</h4>`;

    // The formula comes first. It is one line and it is the part that transfers to the
    // next question of the same shape. The prose explanation is kept behind a toggle.
    if (r.formula) {
      const f = el('div', 'formula');
      f.textContent = r.formula;
      fb.appendChild(f);
    }
    if (r.explain) {
      if (r.formula) {
        const det = document.createElement('details');
        det.className = 'explain-more';
        const sum = document.createElement('summary');
        sum.textContent = 'Giải thích đầy đủ';
        det.appendChild(sum);
        const p = document.createElement('p');
        p.textContent = r.explain;
        det.appendChild(p);
        fb.appendChild(det);
      } else {
        const p = document.createElement('p');
        p.textContent = r.explain;
        fb.appendChild(p);
      }
    }
    if (card) card.appendChild(fb);
    typeset(fb);

    if (r.points > 0) {
      spawnXP(r.points);
      S.todayPoints += r.points;
      paintChips();
    }
    S.stats.answered += 1;
    if (r.correct) S.stats.correct += 1;

    const i = r.integrity || {};
    if (i.visible) {
      showNudge('Mastery bị giới hạn',
        `${(i.reasons || []).join(' · ')} — trần hiện tại ${Math.round(i.cap)}%.`);
    }

    const act = el('div', 'q-actions');
    const next = el('button', 'btn primary', 'Câu tiếp →');
    next.addEventListener('click', () => { resetSignals(); loadQuestion(); });
    const why = el('button', 'btn ghost', 'Giải thích thêm bằng AI');
    why.addEventListener('click', async () => {
      why.disabled = true;
      why.textContent = 'Đang hỏi…';
      try {
        const e = await api('/api/study/explain', {
          method: 'POST', body: { question_id: q.id },
        });
        let p = fb.querySelector('p');
        if (!p) { p = document.createElement('p'); fb.appendChild(p); }
        p.textContent = e.explain;
        typeset(p);
      } catch {
        toast('AI tạm không dùng được', 'bad');
      }
      why.remove();
    });
    act.appendChild(next);
    act.appendChild(why);
    if (card) card.appendChild(act);

    loadSummary();
  } catch (e) {
    if (e.message !== 'maintenance') toast(e.message, 'bad');
    S.answered = false;
  }
}

function spawnXP(n) {
  const p = el('div', 'xp-pop');
  const card = $('#q-card');
  const rect = card ? card.getBoundingClientRect() : { left: 100, top: 200, width: 300 };
  p.style.left = (rect.left + rect.width / 2) + 'px';
  p.style.top = (rect.top + 40) + 'px';
  p.textContent = '+' + n;
  document.body.appendChild(p);
  setTimeout(() => p.remove(), 950);
}

async function loadMiniEvents() {
  const box = $('#mini-events');
  if (!box) return;
  try {
    const r = await api('/api/study/events');
    const evs = r.events || [];
    box.innerHTML = '';
    if (!evs.length) {
      box.innerHTML = '<p class="tiny">Chưa có event hôm nay.</p>';
      return;
    }
    evs.slice(0, 2).forEach((ev) => {
      const n = el('div', 'event' + (ev.done ? ' done' : ''));
      n.innerHTML = `<h4>${esc(ev.title)} <span class="event-bonus">+${ev.bonus}</span></h4>
        <p>${esc(ev.body)}</p>`;
      if (!ev.done) {
        const b = el('button', 'btn sm primary', 'Nhận');
        b.addEventListener('click', () => claimEvent(ev.id, loadMiniEvents));
        n.appendChild(b);
      }
      box.appendChild(n);
    });
  } catch { box.innerHTML = '<p class="tiny">Không tải được event.</p>'; }
}

async function claimEvent(id, after) {
  try {
    const c = await api('/api/study/events/claim', {
      method: 'POST', body: { event_id: id },
    });
    toast(c.points > 0 ? `+${c.points} điểm` : c.reason, c.points > 0 ? 'ok' : 'bad');
    if (after) after();
    loadSummary();
  } catch (e) { toast(e.message, 'bad'); }
}

async function loadMiniBoard() {
  const box = $('#mini-board');
  if (!box) return;
  try {
    const r = await api('/api/board?scope=week');
    box.innerHTML = '';
    (r.rows || []).slice(0, 5).forEach((row) => {
      const me = S.me?.user_id === row.user_id ? ' me' : '';
      const n = el('div', 'row' + me);
      n.innerHTML = `
        <span class="row-rank">${row.rank}</span>
        <span class="row-av">${esc((row.display_name || '?').charAt(0).toUpperCase())}</span>
        <span class="row-name">${esc(row.display_name)}</span>
        <span class="row-pts">${row.points}</span>`;
      box.appendChild(n);
    });
    if (!(r.rows || []).length) box.innerHTML = '<p class="tiny">Chưa có ai ghi điểm tuần này.</p>';
  } catch { box.innerHTML = '<p class="tiny">Không tải được bảng.</p>'; }
}

/* ─────────────────────────────────────────────────────── 6. papers */

async function viewPapers(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Luyện đề tốt nghiệp</h2><span class="sub">đề thật · chấm máy · có lời giải</span>'));

  // If a paper is open, show it instead of the browser.
  if (S.paper) { renderPaper(root); return; }

  const bar = el('div', 'filters');
  const subjSel = el('select', 'sel');
  subjSel.innerHTML = '<option value="">Tất cả môn</option>' +
    ['hoa', 'sinh', 'vatly', 'toan', 'anh', 'su', 'dia', 'van']
      .map((s) => `<option value="${s}"${S.examSubject === s ? ' selected' : ''}>${SUBJECT_LABEL[s]}</option>`)
      .join('');
  subjSel.addEventListener('change', (e) => { S.examSubject = e.target.value; route('papers'); });

  const termSel = el('select', 'sel');
  termSel.innerHTML = '<option value="">Mọi học kỳ</option>' +
    ['tn', 'hk2', 'hk1', 'khac']
      .map((t) => `<option value="${t}"${S.examTerm === t ? ' selected' : ''}>${TERM_LABEL[t]}</option>`)
      .join('');
  termSel.addEventListener('change', (e) => { S.examTerm = e.target.value; route('papers'); });

  const search = el('input', 'sel grow');
  search.type = 'search';
  search.placeholder = 'Tìm theo tên đề hoặc chuyên đề…';
  search.value = S.examQuery;
  let debounce = null;
  search.addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { S.examQuery = e.target.value; route('papers'); }, 320);
  });

  bar.appendChild(subjSel);
  bar.appendChild(termSel);

  // Mức đề: cơ bản mở sẵn, nâng cao chỉ hiện khi server cho phép.
  const tierSel = el('select', 'sel');
  tierSel.innerHTML = '<option value="">Mọi mức</option>' +
    `<option value="basic"${S.examTier === 'basic' ? ' selected' : ''}>Cơ bản</option>` +
    `<option value="advanced"${S.examTier === 'advanced' ? ' selected' : ''}>Nâng cao</option>`;
  tierSel.addEventListener('change', (e) => { S.examTier = e.target.value; route('papers'); });
  bar.appendChild(tierSel);

  bar.appendChild(search);
  root.appendChild(bar);

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:120px"></div>';
  root.appendChild(box);

  try {
    const qs = new URLSearchParams();
    if (S.examSubject) qs.set('subject', S.examSubject);
    if (S.examTerm) qs.set('term', S.examTerm);
    if (S.examQuery) qs.set('q', S.examQuery);
    if (S.examTier) qs.set('tier', S.examTier);
    qs.set('per', '30');
    let r;
    try {
      r = await api('/api/exam/list?' + qs.toString());
    } catch (err) {
      // 403 from the unlock gate carries the numbers; show them rather than a bare error
      if (String(err.message).includes('chưa mở đề nâng cao')) {
        box.innerHTML = `<div class="empty">
          <h3>Chưa mở đề nâng cao</h3>
          <p>Làm một đề cơ bản đạt ${8.5}/10 để mở. Hoặc chọn mức "Cơ bản" để bắt đầu.</p>
        </div>`;
        return;
      }
      throw err;
    }
    box.innerHTML = '';

    if (!r.total) {
      box.innerHTML = '<div class="empty"><h3>Không có đề phù hợp</h3><p>Thử bỏ bộ lọc.</p></div>';
      return;
    }
    box.appendChild(el('p', 'tiny', `${r.total} đề`));

    const grid = el('div', 'paper-grid');
    (r.rows || []).forEach((p) => {
      const card = el('button', 'paper');
      card.innerHTML = `
        <div class="paper-top">
          <span class="subj-dot sm" style="background:${hue(p.subject)}22;color:${hue(p.subject)}">
            ${esc((SUBJECT_LABEL[p.subject] || p.subject).charAt(0))}
          </span>
          <span class="badge">${esc(TERM_LABEL[p.term] || p.term)}</span>
        </div>
        <h4>${esc(p.title)}</h4>
        <p class="tiny">${esc(p.topic || '')}${p.author && p.author !== p.topic
          ? ' · ' + esc(p.author) : ''}</p>
        <div class="paper-foot">
          <span>${p.count} câu</span>
          <span>thang 10</span>
        </div>`;
      card.addEventListener('click', () => openPaper(p.id));
      grid.appendChild(card);
    });
    box.appendChild(grid);

    const act = el('div', 'q-actions');
    const rnd = el('button', 'btn ghost', 'Đề ngẫu nhiên');
    rnd.addEventListener('click', async () => {
      const qs2 = new URLSearchParams();
      if (S.examSubject) qs2.set('subject', S.examSubject);
      if (S.examTerm) qs2.set('term', S.examTerm);
      try {
        const x = await api('/api/exam/random?' + qs2.toString());
        openPaper(x.id);
      } catch (e) { toast(e.message, 'bad'); }
    });
    act.appendChild(rnd);
    box.appendChild(act);
  } catch (e) {
    if (e.message !== 'maintenance') {
      box.innerHTML = `<div class="empty"><h3>Không tải được danh sách đề</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

async function openPaper(id) {
  const box = $('#view');
  if (!box) return;
  box.innerHTML = '<div class="skel" style="height:240px"></div>';
  try {
    const r = await api('/api/exam/paper/' + encodeURIComponent(id));
    S.paper = r;
    S.paperAnswers = {};
    S.paperStartedAt = Date.now();
    route('papers');
  } catch (e) {
    toast(e.message, 'bad');
    S.paper = null;
    route('papers');
  }
}

function renderPaper(root) {
  const p = S.paper;
  const meta = p.meta;
  const qs = p.questions || [];

  const head = el('section', 'card paper-head');
  head.innerHTML = `
    <div class="card-h">
      <h3>${esc(meta.title)}</h3>
      <span class="spacer"></span>
      <span class="q-timer" id="paper-timer">0:00</span>
    </div>
    <p class="tiny">${esc(subjectName(meta.subject))} · ${esc(TERM_LABEL[meta.term] || meta.term)}
      · ${meta.count} câu · chấm theo trọng số dạng câu, quy về thang 10</p>
    <div class="bar"><i id="paper-progress" style="transform:scaleX(0)"></i></div>`;
  root.appendChild(head);

  const list = el('div', 'paper-body');
  qs.forEach((q, i) => {
    const item = el('section', 'card pq');
    const top = el('div', 'pq-top');
    top.innerHTML = `<span class="badge">Câu ${i + 1}</span>
      <span class="badge">${{ mcq: 'Trắc nghiệm', true_false: 'Đúng/Sai', short_answer: 'Ngắn' }[q.type] || q.type}</span>`;
    item.appendChild(top);

    const stem = el('div', 'stem');
    stem.textContent = q.stem;
    item.appendChild(stem);

    if (q.type === 'mcq') {
      const opts = el('div', 'opts');
      Object.keys(q.options || {}).sort().forEach((k) => {
        const b = el('button', 'opt');
        b.dataset.k = k;
        b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
        const t = el('span', 'opt-txt');
        t.textContent = q.options[k];
        b.appendChild(t);
        b.addEventListener('click', () => {
          S.paperAnswers[q.id] = k;
          $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
          b.classList.add('picked');
          updatePaperProgress();
        });
        opts.appendChild(b);
      });
      item.appendChild(opts);
    } else if (q.type === 'true_false') {
      const tl = el('div', 'tf-list');
      const marks = {};
      (q.statements || []).forEach((s) => {
        const row = el('div', 'tf-row');
        const t = el('span', 'itxt');
        t.innerHTML = `<b>${esc(s.key)})</b> `;
        const body = document.createElement('span');
        body.textContent = s.text;
        t.appendChild(body);
        row.appendChild(t);
        const tg = el('div', 'tf-toggle');
        ['D', 'S'].forEach((v) => {
          const b = el('button', 'tf-b');
          b.dataset.v = v;
          b.textContent = v === 'D' ? 'Đúng' : 'Sai';
          b.addEventListener('click', () => {
            marks[s.key] = v;
            $$('.tf-b', tg).forEach((n) => n.classList.remove('on'));
            b.classList.add('on');
            const order = (q.statements || []).map((x) => {
              const m = marks[x.key];
              return m === 'D' ? 'Đ' : m === 'S' ? 'S' : '?';
            });
            S.paperAnswers[q.id] = order.join('');
            updatePaperProgress();
          });
          tg.appendChild(b);
        });
        row.appendChild(tg);
        tl.appendChild(row);
      });
      item.appendChild(tl);
    } else {
      const inp = el('input', 'short-in');
      inp.placeholder = 'Nhập đáp án…';
      inp.addEventListener('input', () => {
        S.paperAnswers[q.id] = inp.value.trim();
        updatePaperProgress();
      });
      item.appendChild(inp);
    }

    list.appendChild(item);
    typeset(item);
  });
  root.appendChild(list);

  const foot = el('div', 'paper-submit');
  foot.innerHTML = `<span class="tiny" id="paper-count">0/${qs.length} câu đã trả lời</span>`;
  const go = el('button', 'btn primary', 'Nộp bài');
  go.addEventListener('click', () => submitPaper(go));
  const back = el('button', 'btn ghost', 'Quay lại');
  back.addEventListener('click', () => { S.paper = null; route('papers'); });
  foot.appendChild(back);
  foot.appendChild(go);
  root.appendChild(foot);

  clearInterval(window.__paperTimer);
  window.__paperTimer = setInterval(() => {
    const t = $('#paper-timer');
    if (!t) { clearInterval(window.__paperTimer); return; }
    t.textContent = fmtSeconds(Math.round((Date.now() - S.paperStartedAt) / 1000));
  }, 1000);
}

function updatePaperProgress() {
  const qs = S.paper?.questions || [];
  const done = qs.filter((q) => {
    const a = S.paperAnswers[q.id];
    return a && a.replace(/[?]/g, '').length > 0 && !a.includes('?');
  }).length;
  const c = $('#paper-count');
  if (c) c.textContent = `${done}/${qs.length} câu đã trả lời`;
  const p = $('#paper-progress');
  if (p) p.style.transform = `scaleX(${qs.length ? done / qs.length : 0})`;
}

async function submitPaper(btn) {
  if (!S.paper) return;
  if (!confirm('Nộp bài? Bạn sẽ thấy đáp án và không sửa được nữa.')) return;
  btn.disabled = true;
  btn.textContent = 'Đang chấm…';
  const answers = Object.entries(S.paperAnswers);
  const seconds = Math.round((Date.now() - S.paperStartedAt) / 1000);
  try {
    const r = await api('/api/exam/submit', {
      method: 'POST',
      body: { paper_id: S.paper.meta.id, answers, seconds },
    });
    clearInterval(window.__paperTimer);
    renderPaperResult(r);
  } catch (e) {
    toast(e.message, 'bad');
    btn.disabled = false;
    btn.textContent = 'Nộp bài';
  }
}

function renderPaperResult(r) {
  const root = $('#view');
  if (!root) return;
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả</h2>'));

  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${r.percent}<span>%</span></div>
    <div class="result-meta">
      <p><b>${r.correct}/${r.total}</b> câu đúng</p>
      <p class="tiny">${(r.percent / 10).toFixed(2)} / 10 điểm</p>
      <p class="tiny">trọng số: ${r.score.toFixed(2)} trên ${r.max_score.toFixed(2)}</p>
      ${r.points > 0 ? `<p class="tiny">+${r.points} điểm mastery</p>` : ''}
    </div>`;
  root.appendChild(head);

  const list = el('div', 'grid');
  (r.detail || []).forEach((d, i) => {
    const row = el('div', 'card res-row ' + (d.correct ? 'ok' : 'bad'));
    row.innerHTML = `
      <div class="res-top">
        <span class="badge">Câu ${i + 1}</span>
        <span class="badge ${d.correct ? 'ok' : 'bad'}">${d.correct ? 'Đúng' : 'Sai'}</span>
      </div>
      <p class="tiny">Bạn trả lời: <b>${esc(d.given || '(bỏ trống)')}</b>
        · Đáp án: <b>${esc(d.expected)}</b></p>
      ${d.confidence && d.confidence !== 'single-pass'
        ? `<p class="tiny">nguồn đáp án: ${esc(d.confidence)}</p>` : ''}`;
    list.appendChild(row);
  });
  root.appendChild(list);

  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Đề khác');
  again.addEventListener('click', () => { S.paper = null; route('papers'); });
  act.appendChild(again);
  root.appendChild(act);
}

/* ─────────────────────────────────────────────────────── 7. arena */

async function viewArena(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Đấu trường</h2><span class="sub">10 câu · 4 phút 10 · xếp hạng theo điểm</span>'));

  if (S.sprint) { renderSprint(root); return; }

  const card = el('section', 'card arena-intro');
  card.innerHTML = `
    <p>Mỗi lượt 10 câu, lấy từ ngân hàng ${S.meta ? '1.095' : ''} câu. Điểm =
      <b>độ chính xác</b> cộng thưởng tốc độ tối đa 20, trừ 5 mỗi câu sai.
      Điểm được ghi vào bảng đấu trường và cộng vào điểm mastery (trần 240/ngày vẫn áp dụng).</p>`;
  root.appendChild(card);

  const bar = el('div', 'filters');
  const sel = el('select', 'sel');
  sel.innerHTML = '<option value="">Tất cả môn</option>' +
    (S.meta?.subjects || []).map((s) =>
      `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  bar.appendChild(sel);

  // Chapter picker: "học xong bài nào thì đua luôn bài đó" becomes one extra click.
  const topicSel = el('select', 'sel');
  topicSel.innerHTML = '<option value="">Cả môn</option>';
  const fillTopics = async (subject) => {
    topicSel.innerHTML = '<option value="">Cả môn</option>';
    if (!subject) return;
    try {
      const r = await api('/api/study/topics?subject=' + encodeURIComponent(subject));
      (r.topics || []).forEach((row) => {
        const o = document.createElement('option');
        o.value = row.topic;
        o.textContent = row.topic.length > 34 ? row.topic.slice(0, 32) + '\u2026' : row.topic;
        topicSel.appendChild(o);
      });
    } catch { /* the subject still works without chapters */ }
  };
  sel.addEventListener('change', () => fillTopics(sel.value));
  bar.appendChild(topicSel);

  const go = el('button', 'btn primary', 'Bắt đầu');
  go.addEventListener('click', () => startSprint(sel.value, topicSel.value, go));
  bar.appendChild(go);
  root.appendChild(bar);

  const board = el('section', 'card');
  board.innerHTML = '<div class="card-h"><h3>Bảng đấu trường</h3></div>';
  const seg = el('div', 'seg');
  [['today', 'Hôm nay'], ['all', 'Mọi lúc']].forEach(([v, label]) => {
    const b = el('button', 'seg-b' + (v === 'today' ? ' active' : ''), label);
    b.addEventListener('click', () => {
      $$('.seg-b', seg).forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      loadArenaBoard(v, box);
    });
    seg.appendChild(b);
  });
  board.appendChild(seg);
  const box = el('div', 'board');
  box.innerHTML = '<div class="skel" style="height:80px"></div>';
  board.appendChild(box);
  root.appendChild(board);
  loadArenaBoard('today', box);
}

async function loadArenaBoard(scope, box) {
  try {
    const r = await api('/api/arena/board?scope=' + scope);
    box.innerHTML = '';
    if (!(r.rows || []).length) {
      box.innerHTML = '<p class="tiny">Chưa có lượt nào. Người đầu tiên mở bảng.</p>';
      return;
    }
    (r.rows || []).forEach((row) => {
      const n = el('div', 'row' + (row.is_me ? ' me' : ''));
      n.innerHTML = `
        <span class="row-rank">${row.rank}</span>
        <span class="row-av">${esc((row.display_name || '?').charAt(0).toUpperCase())}</span>
        <span class="row-name">${esc(row.display_name)}</span>
        <span class="row-meta">${row.correct}/${row.total} · ${fmtSeconds(row.elapsed)}</span>
        <span class="row-pts">${row.score}</span>`;
      box.appendChild(n);
    });
  } catch {
    box.innerHTML = '<p class="tiny">Không tải được bảng đấu trường.</p>';
  }
}

async function startSprint(subject, topic, btn) {
  btn.disabled = true;
  btn.textContent = 'Đang mở…';
  try {
    const qs = new URLSearchParams();
    if (subject) qs.set('subject', subject);
    if (topic) qs.set('topic', topic);
    const s = await api('/api/arena/start?' + qs.toString());
    S.sprint = s;
    S.sprintAnswers = {};
    S.sprintStartedAt = Date.now();
    S.sprintLeft = s.seconds;
    route('arena');
  } catch (e) {
    if (e.message === 'maintenance') return;
    toast(e.message, 'bad');
    btn.disabled = false;
    btn.textContent = 'Bắt đầu';
  }
}

function renderSprint(root) {
  const s = S.sprint;
  const head = el('section', 'card paper-head');
  head.innerHTML = `
    <div class="card-h"><h3>Đang thi đấu</h3><span class="spacer"></span>
      <span class="q-timer" id="sprint-timer">${fmtSeconds(S.sprintLeft)}</span></div>
    ${s.topic ? `<p class="tiny" style="margin:0 0 8px">${'$'}{esc(s.topic)}</p>` : ''}
    <div class="bar"><i id="sprint-progress" style="transform:scaleX(0)"></i></div>`;
  root.appendChild(head);

  const list = el('div', 'grid');
  s.questions.forEach((q, i) => {
    const item = el('section', 'card pq');
    const top = el('div', 'pq-top');
    top.innerHTML = `<span class="badge">Câu ${i + 1}</span>`;
    item.appendChild(top);
    const stem = el('div', 'stem');
    stem.textContent = q.stem;
    item.appendChild(stem);

    if (q.type === 'mcq') {
      const opts = el('div', 'opts');
      Object.keys(q.options || {}).sort().forEach((k) => {
        const b = el('button', 'opt');
        b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
        const t = el('span', 'opt-txt');
        t.textContent = q.options[k];
        b.appendChild(t);
        b.addEventListener('click', () => {
          S.sprintAnswers[q.id] = k;
          $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
          b.classList.add('picked');
          updateSprintProgress();
        });
        opts.appendChild(b);
      });
      item.appendChild(opts);
    } else if (q.type === 'true_false') {
      const tl = el('div', 'tf-list');
      const marks = {};
      (q.statements || []).forEach((st) => {
        const row = el('div', 'tf-row');
        const t = el('span', 'itxt');
        t.innerHTML = `<b>${esc(st.key)})</b> `;
        const body = document.createElement('span');
        body.textContent = st.text;
        t.appendChild(body);
        row.appendChild(t);
        const tg = el('div', 'tf-toggle');
        ['D', 'S'].forEach((v) => {
          const b = el('button', 'tf-b');
          b.dataset.v = v;
          b.textContent = v === 'D' ? 'Đúng' : 'Sai';
          b.addEventListener('click', () => {
            marks[st.key] = v;
            $$('.tf-b', tg).forEach((n) => n.classList.remove('on'));
            b.classList.add('on');
            const order = (q.statements || []).map((x) => {
              const m = marks[x.key];
              return m === 'D' ? 'Đ' : m === 'S' ? 'S' : '?';
            });
            S.sprintAnswers[q.id] = order.join('');
            updateSprintProgress();
          });
          tg.appendChild(b);
        });
        row.appendChild(tg);
        tl.appendChild(row);
      });
      item.appendChild(tl);
    } else {
      const inp = el('input', 'short-in');
      inp.placeholder = 'Nhập đáp án…';
      inp.addEventListener('input', () => {
        S.sprintAnswers[q.id] = inp.value.trim();
        updateSprintProgress();
      });
      item.appendChild(inp);
    }

    list.appendChild(item);
    typeset(item);
  });
  root.appendChild(list);

  const foot = el('div', 'paper-submit');
  foot.innerHTML = '<span class="tiny" id="sprint-count">0/' + s.questions.length + ' câu</span>';
  const back = el('button', 'btn ghost', 'Bỏ lượt');
  back.addEventListener('click', () => {
    clearInterval(window.__sprintTimer);
    S.sprint = null;
    route('arena');
  });
  const go = el('button', 'btn primary', 'Nộp lượt');
  go.addEventListener('click', () => finishSprint(go));
  foot.appendChild(back);
  foot.appendChild(go);
  root.appendChild(foot);

  clearInterval(window.__sprintTimer);
  window.__sprintTimer = setInterval(() => {
    const left = S.sprintLeft - Math.round((Date.now() - S.sprintStartedAt) / 1000);
    const t = $('#sprint-timer');
    if (t) t.textContent = fmtSeconds(Math.max(0, left));
    if (left <= 0) {
      clearInterval(window.__sprintTimer);
      finishSprint(null);
    }
  }, 500);
  updateSprintProgress();
}

function updateSprintProgress() {
  const qs = S.sprint?.questions || [];
  const done = qs.filter((q) => {
    const a = S.sprintAnswers[q.id];
    return a && !a.includes('?') && a.length > 0;
  }).length;
  const c = $('#sprint-count');
  if (c) c.textContent = `${done}/${qs.length} câu`;
  const p = $('#sprint-progress');
  if (p) p.style.transform = `scaleX(${qs.length ? done / qs.length : 0})`;
}

async function finishSprint(btn) {
  if (!S.sprint) return;
  clearInterval(window.__sprintTimer);
  if (btn) { btn.disabled = true; btn.textContent = 'Đang chấm…'; }
  const answers = Object.entries(S.sprintAnswers);
  const seconds = Math.min(
    S.sprint.seconds,
    Math.round((Date.now() - S.sprintStartedAt) / 1000),
  );
  try {
    const r = await api('/api/arena/submit', {
      method: 'POST',
      body: { subject: S.sprint.subject, answers, seconds },
    });
    S.sprint = null;
    renderSprintResult(r);
  } catch (e) {
    toast(e.message, 'bad');
    S.sprint = null;
    route('arena');
  }
}

function renderSprintResult(r) {
  const root = $('#view');
  if (!root) return;
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả lượt đấu</h2>'));

  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${r.score}<span>đ</span></div>
    <div class="result-meta">
      <p><b>${r.correct}/${r.total}</b> câu đúng · ${fmtSeconds(r.elapsed)}</p>
      <p class="tiny">Hạng hôm nay: <b>#${r.rank_today}</b> · mọi lúc: <b>#${r.rank_all}</b></p>
      <p class="tiny">Kỷ lục hôm nay của bạn: ${r.best_today}</p>
      ${r.points_awarded > 0 ? `<p class="tiny">+${r.points_awarded} điểm mastery</p>` : ''}
    </div>`;
  root.appendChild(head);

  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Xem bảng');
  again.addEventListener('click', () => route('arena'));
  act.appendChild(again);
  root.appendChild(act);
  loadSummary();
}

/* ─────────────────────────────────────────────────────── 8. english */

async function viewEnglish(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiếng Anh</h2><span class="sub">từ vựng A2–C2 · ngữ pháp 55 điểm</span>'));

  const seg = el('div', 'seg');
  const tabs = [['vocab', 'Từ vựng'], ['quiz', 'Kiểm tra từ'], ['grammar', 'Ngữ pháp']];
  tabs.forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (S.enTab === id ? ' active' : ''), label);
    b.addEventListener('click', () => { S.enTab = id; route('english'); });
    seg.appendChild(b);
  });
  root.appendChild(seg);

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:200px"></div>';
  root.appendChild(box);

  if (S.enTab === 'vocab') return renderVocab(box);
  if (S.enTab === 'quiz') return renderVocabQuiz(box);
  return renderGrammar(box);
}

async function renderVocab(box) {
  const bar = el('div', 'filters');
  const lv = el('select', 'sel');
  lv.innerHTML = '<option value="">Mọi trình độ</option>' +
    ['A2', 'B1', 'B2', 'C1', 'C2'].map((x) =>
      `<option value="${x}"${S.enLevel === x ? ' selected' : ''}>${x}</option>`).join('');
  lv.addEventListener('change', (e) => { S.enLevel = e.target.value; S.enPage = 0; route('english'); });

  const tp = el('select', 'sel');
  const topics = ['education', 'society', 'culture', 'travel', 'work',
                  'health', 'technology', 'environment', 'sports', 'science'];
  tp.innerHTML = '<option value="">Mọi chủ đề</option>' +
    topics.map((x) => `<option value="${x}"${S.enTopic === x ? ' selected' : ''}>${x}</option>`).join('');
  tp.addEventListener('change', (e) => { S.enTopic = e.target.value; S.enPage = 0; route('english'); });

  bar.appendChild(lv);
  bar.appendChild(tp);
  box.appendChild(bar);

  const list = el('div');
  list.innerHTML = '<div class="skel" style="height:120px"></div>';
  box.appendChild(list);

  try {
    const qs = new URLSearchParams({ page: String(S.enPage), per: '50' });
    if (S.enLevel) qs.set('level', S.enLevel);
    if (S.enTopic) qs.set('topic', S.enTopic);
    const r = await api('/api/en/vocab?' + qs.toString());
    list.innerHTML = '';
    if (!r.total) {
      list.innerHTML = '<div class="empty"><h3>Không có từ phù hợp</h3></div>';
      return;
    }
    list.appendChild(el('p', 'tiny', `${r.total} từ · trang ${r.page + 1}`));

    const grid = el('div', 'vocab-grid');
    (r.rows || []).forEach((w) => {
      const card = el('div', 'vocab');
      card.innerHTML = `
        <div class="vocab-top">
          <b>${esc(w.word)}</b>
          <span class="badge">${esc(w.level)}</span>
        </div>
        <div class="vocab-ipa">${esc(w.ipa)} <span class="tiny">${esc(w.pos)}</span></div>
        <div class="vocab-mean">${esc(w.meaning)}</div>
        ${w.collocations?.length
          ? `<div class="vocab-coll">${w.collocations.map((c) => `<span>${esc(c)}</span>`).join('')}</div>`
          : ''}
        <p class="vocab-ex">${esc(w.example)}</p>`;
      grid.appendChild(card);
    });
    list.appendChild(grid);

    const pager = el('div', 'q-actions');
    if (S.enPage > 0) {
      const prev = el('button', 'btn ghost', '← Trước');
      prev.addEventListener('click', () => { S.enPage -= 1; route('english'); });
      pager.appendChild(prev);
    }
    if ((S.enPage + 1) * 50 < r.total) {
      const next = el('button', 'btn ghost', 'Sau →');
      next.addEventListener('click', () => { S.enPage += 1; route('english'); });
      pager.appendChild(next);
    }
    list.appendChild(pager);
  } catch (e) {
    if (e.message !== 'maintenance') {
      list.innerHTML = `<div class="empty"><h3>Không tải được</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

async function renderVocabQuiz(box) {
  const bar = el('div', 'filters');
  const lv = el('select', 'sel');
  lv.innerHTML = '<option value="">Mọi trình độ</option>' +
    ['A2', 'B1', 'B2', 'C1', 'C2'].map((x) =>
      `<option value="${x}"${S.enLevel === x ? ' selected' : ''}>${x}</option>`).join('');
  lv.addEventListener('change', (e) => { S.enLevel = e.target.value; });
  bar.appendChild(lv);
  const go = el('button', 'btn primary', 'Câu mới');
  go.addEventListener('click', () => loadVocabQuiz(lv.value, box));
  bar.appendChild(go);
  box.appendChild(bar);

  const area = el('div');
  area.id = 'quiz-area';
  box.appendChild(area);

  if (S.enQuiz) renderVocabQuizCard(area, S.enQuiz);
  else loadVocabQuiz(lv.value, box);
}

async function loadVocabQuiz(level, box) {
  const area = $('#quiz-area');
  if (!area) return;
  area.innerHTML = '<div class="skel" style="height:160px"></div>';
  try {
    const qs = new URLSearchParams({ n: '1' });
    if (level) qs.set('level', level);
    const r = await api('/api/en/quiz?' + qs.toString());
    S.enQuiz = (r.questions || [])[0];
    S.enQuizState = { picked: null, revealed: false };
    renderVocabQuizCard(area, S.enQuiz);
  } catch (e) {
    if (e.message !== 'maintenance') {
      area.innerHTML = `<div class="empty"><h3>Không tạo được câu</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

function renderVocabQuizCard(area, q) {
  if (!q || !area) return;
  area.innerHTML = '';
  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top">
      <span class="badge acc">${esc(q.level)}</span>
      <span class="badge">${esc(q.topic)}</span>
      <span class="badge">${esc(q.pos)}</span>
    </div>
    <div class="stem quiz-word">${esc(q.word)}</div>
    <p class="tiny quiz-ipa">${esc(q.ipa)}</p>`;
  area.appendChild(card);

  const opts = el('div', 'opts');
  Object.keys(q.options || {}).sort().forEach((k) => {
    const b = el('button', 'opt');
    b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
    const t = el('span', 'opt-txt');
    t.textContent = q.options[k];
    b.appendChild(t);
    b.addEventListener('click', () => {
      if (S.enQuizState.revealed) return;
      S.enQuizState.picked = k;
      S.enQuizState.revealed = true;
      $$('.opt', opts).forEach((n) => {
        const kk = $('.opt-key', n).textContent.trim();
        n.disabled = true;
        if (kk === q.answer) n.classList.add('right');
        else if (kk === k) n.classList.add('wrong');
      });
      const fb = el('div', 'feedback ' + (k === q.answer ? 'ok' : 'bad'));
      fb.innerHTML = `<h4>${k === q.answer ? '✓ Đúng' : '✕ Sai — đáp án ' + esc(q.answer)}</h4>
        <p>${esc(q.example)}</p>`;
      card.appendChild(fb);
    });
    opts.appendChild(b);
  });
  card.appendChild(opts);
}

async function renderGrammar(box) {
  const bar = el('div', 'filters');
  const grp = el('select', 'sel');
  grp.innerHTML = '<option value="">Mọi nhóm</option>' +
    ['clause', 'compare', 'condition', 'modal', 'nonfinite', 'speech',
     'special', 'tense', 'voice', 'word']
      .map((g) => `<option value="${g}"${S.grammarGroup === g ? ' selected' : ''}>${g}</option>`).join('');
  grp.addEventListener('change', (e) => { S.grammarGroup = e.target.value; });
  bar.appendChild(grp);
  const go = el('button', 'btn primary', 'Câu mới');
  go.addEventListener('click', () => loadGrammar(grp.value, box));
  bar.appendChild(go);
  box.appendChild(bar);

  const area = el('div');
  area.id = 'grammar-area';
  box.appendChild(area);

  if (S.grammarItem) renderGrammarCard(area, S.grammarItem);
  else loadGrammar(grp.value, box);
}

async function loadGrammar(group, box) {
  const area = $('#grammar-area');
  if (!area) return;
  area.innerHTML = '<div class="skel" style="height:180px"></div>';
  try {
    const qs = new URLSearchParams();
    if (group) qs.set('group', group);
    const g = await api('/api/en/grammar/random?' + qs.toString());
    S.grammarItem = g;
    S.grammarState = { picked: null, revealed: false };
    renderGrammarCard(area, g);
  } catch (e) {
    if (e.message !== 'maintenance') {
      area.innerHTML = `<div class="empty"><h3>Không tải được câu</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

function renderGrammarCard(area, g) {
  if (!g || !area) return;
  area.innerHTML = '';
  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top">
      <span class="badge acc">${esc(g.point)}</span>
      <span class="badge">${esc(g.group)}</span>
      <span class="badge">${esc(g.shell)}</span>
    </div>`;

  const stem = el('div', 'stem');
  stem.textContent = g.stem;
  card.appendChild(stem);

  const reveal = () => {
    const fb = el('div', 'feedback ok');
    fb.innerHTML = `<h4>Đáp án: ${esc(g.answer)}</h4><p>${esc(g.explain)}</p>`;
    card.appendChild(fb);
  };

  if (g.shell === 'mcq' && g.options) {
    const opts = el('div', 'opts');
    Object.keys(g.options).sort().forEach((k) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
      const t = el('span', 'opt-txt');
      t.textContent = g.options[k];
      b.appendChild(t);
      b.addEventListener('click', () => {
        if (S.grammarState.revealed) return;
        S.grammarState.revealed = true;
        $$('.opt', opts).forEach((n) => {
          const kk = $('.opt-key', n).textContent.trim();
          n.disabled = true;
          if (kk === g.answer) n.classList.add('right');
          else if (kk === k) n.classList.add('wrong');
        });
        reveal();
      });
      opts.appendChild(b);
    });
    card.appendChild(opts);
  } else if (g.shell === 'error' && g.parts) {
    const opts = el('div', 'opts');
    Object.keys(g.parts).sort().forEach((k) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
      const t = el('span', 'opt-txt');
      t.textContent = g.parts[k];
      b.appendChild(t);
      b.addEventListener('click', () => {
        if (S.grammarState.revealed) return;
        S.grammarState.revealed = true;
        $$('.opt', opts).forEach((n) => {
          const kk = $('.opt-key', n).textContent.trim();
          n.disabled = true;
          if (kk === g.answer) n.classList.add('right');
          else if (kk === k) n.classList.add('wrong');
        });
        reveal();
      });
      opts.appendChild(b);
    });
    card.appendChild(opts);
  } else {
    if (g.cue) {
      card.appendChild(el('p', 'tiny', `Từ gợi ý: <b>${esc(g.cue)}</b>`));
    }
    const inp = el('input', 'short-in');
    inp.placeholder = 'Viết câu trả lời…';
    card.appendChild(inp);
    const act = el('div', 'q-actions');
    const go = el('button', 'btn primary', 'Xem đáp án');
    go.addEventListener('click', () => {
      if (S.grammarState.revealed) return;
      S.grammarState.revealed = true;
      reveal();
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    act.appendChild(go);
    card.appendChild(act);
  }

  area.appendChild(card);
}

/* ─────────────────────────────────────────────────────── 9. board, events */

async function viewBoard(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Bảng vinh danh</h2><span class="sub">điểm tích luỹ · mastery · chuỗi ngày</span>'));

  const seg = el('div', 'seg');
  ['today', 'week', 'all'].forEach((sc) => {
    const b = el('button', 'seg-b' + (S.boardScope === sc ? ' active' : ''),
      sc === 'today' ? 'Hôm nay' : sc === 'week' ? 'Tuần' : 'Tất cả');
    b.addEventListener('click', () => { S.boardScope = sc; route('board'); });
    seg.appendChild(b);
  });
  root.appendChild(seg);

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:280px"></div>';
  root.appendChild(box);

  try {
    const r = await api(`/api/board?scope=${S.boardScope}`);
    const rows = r.rows || [];
    box.innerHTML = '';
    if (!rows.length) {
      box.innerHTML = '<div class="empty"><h3>Chưa có điểm</h3><p>Làm vài câu để mở bảng.</p></div>';
      return;
    }
    if (rows.length >= 3) {
      const p = el('div', 'podium');
      [rows[1], rows[0], rows[2]].forEach((row, i) => {
        const cls = ['p2', 'p1', 'p3'][i];
        const medal = ['2', '1', '3'][i];
        const n = el('div', 'pod ' + cls);
        n.innerHTML = `
          <span class="pod-medal">${medal}</span>
          <div class="pod-av">${esc((row.display_name || '?').charAt(0).toUpperCase())}</div>
          <div class="pod-name">${esc(row.display_name)}</div>
          <div class="pod-pts">${row.points}</div>
          <div class="pod-sub">${Math.round(row.mastery)}% mastery</div>`;
        p.appendChild(n);
      });
      box.appendChild(p);
    }
    const list = el('div', 'board');
    rows.forEach((row) => {
      const me = S.me?.user_id === row.user_id ? ' me' : '';
      const n = el('div', 'row' + me);
      n.innerHTML = `
        <span class="row-rank">${row.rank}</span>
        <span class="row-av">${esc((row.display_name || '?').charAt(0).toUpperCase())}</span>
        <span class="row-name">${esc(row.display_name)}
          ${row.top_subject ? `<span class="tiny"> · ${esc(row.top_subject)}</span>` : ''}</span>
        <span class="row-meta">${row.streak ? row.streak + ' ngày' : ''}</span>
        <span class="row-pts">${row.points}</span>`;
      list.appendChild(n);
    });
    box.appendChild(list);
  } catch (e) {
    if (e.message !== 'maintenance') {
      box.innerHTML = `<div class="empty"><h3>Không tải được bảng</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

async function viewEvents(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Event mỗi ngày</h2><span class="sub">1–2 event, cộng điểm một lần</span>'));

  const note = el('section', 'card flat');
  note.innerHTML = `<p class="tiny">Event do quản trị viên đặt mỗi ngày. Nhận đúng một
    lần, cộng thẳng vào điểm tuần và điểm tổng. Trần ${S.meta?.daily_ceiling || 240}
    điểm/ngày vẫn áp dụng, nên farm cả đêm không vượt được người học đều.</p>`;
  root.appendChild(note);

  const box = el('div', 'grid');
  box.innerHTML = '<div class="skel" style="height:120px"></div>';
  root.appendChild(box);

  try {
    const r = await api('/api/study/events');
    const evs = r.events || [];
    box.innerHTML = '';
    if (!evs.length) {
      box.innerHTML = '<div class="empty"><h3>Hôm nay chưa có event</h3><p>Quay lại ngày mai.</p></div>';
      return;
    }
    evs.forEach((ev) => {
      const n = el('div', 'event' + (ev.done ? ' done' : ''));
      n.innerHTML = `
        <h4>${esc(ev.title)} <span class="event-bonus">+${ev.bonus} điểm</span></h4>
        <p>${esc(ev.body)}</p>
        ${ev.subject ? `<span class="badge">${esc(subjectName(ev.subject))}</span>` : ''}`;
      if (!ev.done) {
        const b = el('button', 'btn primary sm', 'Nhận điểm');
        b.style.marginTop = '10px';
        b.addEventListener('click', () => claimEvent(ev.id, () => route('events')));
        n.appendChild(b);
      }
      box.appendChild(n);
    });
  } catch (e) {
    if (e.message !== 'maintenance') {
      box.innerHTML = `<div class="empty"><h3>Không tải được</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

/* ─────────────────────────────────────────────────────── 10. admin */

async function viewAdmin(root) {
  if (!S.me?.is_admin) {
    root.innerHTML = '<div class="empty"><h3>Cần quyền quản trị</h3></div>';
    return;
  }
  root.appendChild(el('div', 'sect-title',
    '<h2>Quản trị</h2><span class="sub">tổng quan · người dùng · câu hỏi · event · bảo trì</span>'));

  const seg = el('div', 'seg');
  const tabs = [['overview', 'Tổng quan'], ['users', 'Người dùng'],
                ['questions', 'Câu hỏi'], ['manage', 'Event & thông báo'],
                ['system', 'Hệ thống']];
  tabs.forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (S.adminTab === id ? ' active' : ''), label);
    b.addEventListener('click', () => { S.adminTab = id; route('admin'); });
    seg.appendChild(b);
  });
  root.appendChild(seg);

  const box = el('div');
  box.innerHTML = '<div class="skel" style="height:220px"></div>';
  root.appendChild(box);

  try {
    if (S.adminTab === 'overview') {
      const o = await api('/api/admin/overview');
      box.innerHTML = '';
      const g = el('div', 'stat-grid');
      [['Người dùng', o.users, ''], ['Học sinh', o.students, 'ok'],
       ['Câu đã làm', o.attempts, ''], ['Đúng', o.correct, 'ok'],
       ['Hôm nay', o.today_attempts, ''], ['Điểm hôm nay', o.points_today, ''],
       ['Tín hiệu nghi', o.suspicious, 'warn']].forEach(([label, val, cls]) => {
        const n = el('div', 'stat ' + (cls || ''));
        n.innerHTML = `<b>${val ?? 0}</b><span>${label}</span>`;
        g.appendChild(n);
      });
      box.appendChild(g);
    }
    if (S.adminTab === 'users') {
      const r = await api('/api/admin/users');
      box.innerHTML = '';
      const w = el('div', 'tbl-wrap');
      const t = el('table', 'tbl');
      t.innerHTML = `<thead><tr><th>Tên</th><th>Vai trò</th><th>Điểm</th>
        <th>Câu</th><th></th></tr></thead><tbody></tbody>`;
      const tb = $('tbody', t);
      (r.users || []).forEach((u) => {
        const tr = el('tr');
        tr.innerHTML = `
          <td>${esc(u.display_name)} <span class="tiny">@${esc(u.username)}</span></td>
          <td>${esc(u.role)}${u.banned ? ' · <span style="color:var(--bad)">khoá</span>' : ''}</td>
          <td class="mono">${u.points}</td>
          <td class="mono">${u.attempts}</td>
          <td></td>`;
        const b = el('button', 'btn sm' + (u.banned ? '' : ' danger'),
          u.banned ? 'Mở khoá' : 'Khoá');
        b.addEventListener('click', async () => {
          await api(`/api/admin/user/${u.id}/ban`, {
            method: 'POST', body: { banned: !u.banned, reason: '' },
          });
          route('admin');
        });
        tr.lastElementChild.appendChild(b);
        tb.appendChild(tr);
      });
      w.appendChild(t);
      box.appendChild(w);
    }
    if (S.adminTab === 'questions') {
      const r = await api('/api/admin/questions?page=0');
      box.innerHTML = '';
      const w = el('div', 'tbl-wrap');
      const t = el('table', 'tbl');
      t.innerHTML = `<thead><tr><th>Môn</th><th>Loại</th><th>Đề</th><th>Đáp án</th></tr></thead><tbody></tbody>`;
      const tb = $('tbody', t);
      (r.rows || []).forEach((q) => {
        const tr = el('tr');
        tr.innerHTML = `
          <td>${esc(subjectName(q.subject))}</td>
          <td class="tiny">${esc(q.type)}</td>
          <td>${esc((q.stem || '').slice(0, 96))}</td>
          <td class="mono">${esc(q.answer)}</td>`;
        tb.appendChild(tr);
      });
      w.appendChild(t);
      box.appendChild(w);
    }
    if (S.adminTab === 'manage') {
      const [evs, anns] = await Promise.all([
        api('/api/admin/events'), api('/api/admin/announcements'),
      ]);
      box.innerHTML = '';

      const form = el('section', 'card');
      form.innerHTML = `<div class="card-h"><h3>Thêm event hôm nay</h3></div>
        <div class="grid cols-2">
          <label class="fld"><span>Tiêu đề</span><input id="ev-title" placeholder="Thử thách 20 câu Hoá"></label>
          <label class="fld"><span>Điểm thưởng</span><input id="ev-bonus" type="number" value="30"></label>
        </div>
        <label class="fld"><span>Nội dung</span><textarea id="ev-body" placeholder="Làm 20 câu Hoá hôm nay để nhận thưởng."></textarea></label>
        <button class="btn primary" id="ev-add">Thêm event</button>`;
      box.appendChild(form);
      $('#ev-add', form).addEventListener('click', async () => {
        await api('/api/admin/events', {
          method: 'POST',
          body: {
            title: $('#ev-title', form).value || 'Sự kiện hôm nay',
            body: $('#ev-body', form).value,
            bonus: Number($('#ev-bonus', form).value) || 30,
          },
        });
        toast('Đã thêm event', 'ok');
        route('admin');
      });

      const list = el('section', 'card');
      list.innerHTML = '<div class="card-h"><h3>Event đã đặt</h3></div>';
      const lb = el('div', 'grid');
      (evs.events || []).forEach((e) => {
        const n = el('div', 'event');
        n.innerHTML = `<h4>${esc(e.title)} <span class="event-bonus">+${e.bonus}</span></h4>
          <p class="tiny">${esc(e.day)} · ${esc(e.body || '')}</p>`;
        const d = el('button', 'btn sm danger', 'Xoá');
        d.addEventListener('click', async () => {
          await api(`/api/admin/events/${e.id}`, { method: 'DELETE' });
          route('admin');
        });
        n.appendChild(d);
        lb.appendChild(n);
      });
      list.appendChild(lb);
      box.appendChild(list);

      const annForm = el('section', 'card');
      annForm.innerHTML = `<div class="card-h"><h3>Thông báo lớn</h3></div>
        <div class="grid cols-2">
          <label class="fld"><span>Tiêu đề</span><input id="an-title" placeholder="Khai giảng học kỳ 2"></label>
          <label class="fld"><span>Mức độ</span>
            <select id="an-sev"><option value="info">Thông tin</option>
              <option value="warn">Quan trọng</option>
              <option value="bad">Khẩn</option></select></label>
        </div>
        <label class="fld"><span>Nội dung</span><textarea id="an-body"></textarea></label>
        <button class="btn primary" id="an-add">Đăng thông báo</button>`;
      box.appendChild(annForm);
      $('#an-add', annForm).addEventListener('click', async () => {
        await api('/api/admin/announcements', {
          method: 'POST',
          body: {
            title: $('#an-title', annForm).value,
            body: $('#an-body', annForm).value,
            severity: $('#an-sev', annForm).value,
          },
        });
        toast('Đã đăng', 'ok');
        boot();
      });

      const annList = el('section', 'card');
      annList.innerHTML = '<div class="card-h"><h3>Đang hiện</h3></div>';
      (anns.announcements || []).forEach((a) => {
        const n = el('div', 'row');
        n.innerHTML = `<span class="row-name"><b>${esc(a.title)}</b>
          <span class="tiny">${esc(a.severity)} · ${a.active ? 'đang bật' : 'tắt'}</span></span>`;
        annList.appendChild(n);
      });
      box.appendChild(annList);
    }
    if (S.adminTab === 'system') {
      const [st, gm] = await Promise.all([
        api('/api/admin/settings'), api('/api/admin/gemini'),
      ]);
      box.innerHTML = '';

      const maint = el('section', 'card');
      maint.innerHTML = `<div class="card-h"><h3>Bảo trì</h3></div>
        <label class="switch"><span>Bật chế độ bảo trì</span>
          <input type="checkbox" id="mt-on" ${st.maintenance === '1' ? 'checked' : ''}></label>
        <label class="fld"><span>Tiêu đề lớn</span>
          <input id="mt-title" value="${esc(st.maintenance_title || '')}"></label>
        <label class="fld"><span>Nội dung hiển thị</span>
          <textarea id="mt-body">${esc(st.maintenance_body || '')}</textarea></label>
        <button class="btn primary" id="mt-save">Lưu</button>`;
      box.appendChild(maint);
      $('#mt-save', maint).addEventListener('click', async () => {
        await api('/api/admin/maintenance', {
          method: 'POST',
          body: {
            on: $('#mt-on', maint).checked,
            title: $('#mt-title', maint).value,
            body: $('#mt-body', maint).value,
          },
        });
        toast('Đã lưu', 'ok');
      });

      const reg = el('section', 'card');
      reg.innerHTML = `<div class="card-h"><h3>Đăng ký</h3></div>
        <label class="switch"><span>Cho phép tạo tài khoản mới</span>
          <input type="checkbox" id="rg-open" ${st.registration_open === '1' ? 'checked' : ''}></label>`;
      box.appendChild(reg);
      $('#rg-open', reg).addEventListener('change', async (e) => {
        await api('/api/admin/settings', {
          method: 'POST', body: { registration_open: e.target.checked ? '1' : '0' },
        });
        toast('Đã lưu', 'ok');
      });

      const keys = el('section', 'card');
      keys.innerHTML = `<div class="card-h"><h3>Gemini keys</h3></div>
        <p class="tiny">Model ${esc(gm.model)} ·
          ${gm.keys.filter((k) => !k.retired).length}/${gm.keys.length} key còn sống</p>
        <div class="grid" style="margin-top:10px">
          ${gm.keys.map((k) => `<div class="row"><span class="row-name">key ${k.index}</span>
            <span class="badge ${k.retired ? 'bad' : 'ok'}">${k.retired ? 'hết quota' : 'sẵn sàng'}</span></div>`).join('')}
        </div>`;
      box.appendChild(keys);
    }
  } catch (e) {
    if (e.message !== 'maintenance') {
      box.innerHTML = `<div class="empty"><h3>Lỗi tải dữ liệu</h3><p>${esc(e.message)}</p></div>`;
    }
  }
}

/* ─────────────────────────────────────────────────────── 11. auth */

function openAuth(pane) {
  const s = $('#sheet-auth');
  if (!s) return;
  s.hidden = false;
  if (pane) switchAuth(pane);
  const signed = !!S.me?.signed_in;
  const out = $('#logout-btn');
  if (out) out.hidden = !signed;
  const msg = $('#auth-msg');
  if (msg) msg.hidden = true;
}

function closeAuth() {
  const s = $('#sheet-auth');
  if (s) s.hidden = true;
}

function switchAuth(pane) {
  $$('#auth-seg .seg-b').forEach((b) => b.classList.toggle('active', b.dataset.auth === pane));
  ['guest', 'login', 'register'].forEach((p) => {
    const n = $('#auth-' + p);
    if (n) n.hidden = p !== pane;
  });
  const t = $('#auth-title');
  if (t) {
    t.textContent = pane === 'login' ? 'Đăng nhập'
      : pane === 'register' ? 'Tạo tài khoản' : 'Học ngay';
  }
}

function authMsg(text) {
  const m = $('#auth-msg');
  if (!m) return;
  m.textContent = text;
  m.hidden = !text;
}

$$('#auth-seg .seg-b').forEach((b) => b.addEventListener('click', () => switchAuth(b.dataset.auth)));
const avatarBtn = $('#avatar-btn');
if (avatarBtn) avatarBtn.addEventListener('click', () => openAuth('guest'));
$$('[data-close]').forEach((b) => b.addEventListener('click', closeAuth));

const gGo = $('#g-go');
if (gGo) gGo.addEventListener('click', async () => {
  try {
    await api('/api/auth/guest', {
      method: 'POST',
      body: { device_id: deviceId(), display_name: $('#g-name').value.trim() },
    });
    closeAuth();
    await boot();
  } catch (e) { authMsg(e.message); }
});

const lGo = $('#l-go');
if (lGo) lGo.addEventListener('click', async () => {
  try {
    await api('/api/auth/login', {
      method: 'POST',
      body: {
        username: $('#l-user').value.trim(),
        password: $('#l-pass').value,
        device_id: deviceId(),
      },
    });
    closeAuth();
    await boot();
  } catch (e) { authMsg(e.message); }
});

const rGo = $('#r-go');
if (rGo) rGo.addEventListener('click', async () => {
  try {
    await api('/api/auth/register', {
      method: 'POST',
      body: {
        username: $('#r-user').value.trim(),
        password: $('#r-pass').value,
        display_name: $('#r-name').value.trim(),
        device_id: deviceId(),
      },
    });
    closeAuth();
    await boot();
  } catch (e) { authMsg(e.message); }
});

const logoutBtn = $('#logout-btn');
if (logoutBtn) logoutBtn.addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  closeAuth();
  localStorage.removeItem(DEVICE_KEY);
  await boot();
});

/* ─────────────────────────────────────────────────────── start */

initProctoring();
boot();
checkMaintenance();
setInterval(checkMaintenance, 60000);
