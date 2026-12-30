/**
 * Bảng quản trị Hcung — nói rõ nó đọc dữ liệu từ đâu.
 *
 * ## Hai máy chủ, không phải một
 *
 *   hcung.github.io/Web-Hoc-Tap-Hcung       web học tập, tĩnh, không server
 *   sh12-license-server.onrender.com        máy chủ khoá & đăng nhập (repo riêng)
 *   exam-server/ (máy thầy)                 bảng quản trị + nhận góp ý
 *
 * Trang này chạy trên Render cùng repo `sh12-license-server`, nên nó gọi API **cùng tên
 * miền**. Đó là lý do `fetch('/api/admin/...')` đúng mà không cần cấu hình địa chỉ.
 *
 * ## Điều phải hiểu trước khi đọc số
 *
 * Máy chủ kia chỉ lưu những gì client gửi lên: `events[]` là danh sách sự kiện thô, không
 * có trường `suspicion`. Nếu trang này đọc thẳng `s.suspicion` thì cột AI luôn bằng 0 —
 * tức là nó khẳng định "không ai dùng trợ giúp" trong khi thực tế không đo gì cả.
 *
 * Nên trang này tự chấm từ `events[]` bằng đúng bảng trọng số đã chốt, và ghi rõ trên
 * giao diện là số đó do trang tự tính, không phải máy chủ lưu sẵn.
 */
'use strict';

/* ═══════════════════════════════════════════════════ trạng thái ══ */

const S = {
  token: '',
  view: 'live',
  sessions: [],
  users: [],
  devices: [],
  keys: [],
  feedback: [],
  logs: [],
  config: null,
  overview: null,
  known: new Set(),
  q: { live: '', people: '', devices: '', keys: '', feedback: '' },
  busy: false,
  lastLoad: 0,
  fails: 0,
  history: { sessions: [], ai: [], points: [], lessons: [], papers: [], feedback: [] },
};

const KPI = [
  { id: 'sessions', label: 'Đang học', cls: 'k-info' },
  { id: 'ai', label: 'Cảnh báo AI', cls: 'k-bad' },
  { id: 'points', label: 'Điểm hôm nay', cls: 'k-good' },
  { id: 'lessons', label: 'Bài đã xong', cls: 'k-neutral' },
  { id: 'papers', label: 'Đề đã nộp', cls: 'k-neutral' },
  { id: 'feedback', label: 'Góp ý', cls: 'k-warn' },
];

const MAXLEN = 24;

/* ═════════════════════════════════════════════ tín hiệu AI ══
 *
 * Cùng bảng trọng số với `src/streams/proctorStream.js` bên exam-server. Chép sang đây vì
 * trang này chạy trên Render, không import được từ thư mục máy thầy.
 *
 * Nếu sửa trọng số, sửa cả hai chỗ — đây là điểm dễ lệch nhất giữa hai bản.
 */

const AW = {
  hiddenFirst: 0.18, hiddenEach: 0.12, hiddenCap: 0.55,
  blurEach: 0.05, blurCap: 0.20,
  fullscreen: 0.15,
  copyEach: 0.10, copyCap: 0.30,
  pasteEach: 0.12, pasteCap: 0.36,
  automation: 0.50,
  clockSkew: 0.25,
};

function tally(events) {
  const c = {
    hidden: 0, blur: 0, fullscreen: 0, copy: 0, paste: 0,
    automation: false, clock: false, repeated: 0, fast: 0,
    seconds: 0, chars: 0,
  };

  for (const ev of Array.isArray(events) ? events.slice(0, 40) : []) {
    if (!ev) continue;
    const a = String(ev.action || ev.kind || ev.type || '').toLowerCase();

    if (/hidden|tab|visibility/.test(a)) c.hidden += 1;
    else if (/blur|focus/.test(a)) c.blur += 1;
    else if (/fullscreen/.test(a)) c.fullscreen += 1;
    else if (/copy|cut/.test(a)) c.copy += 1;
    else if (/paste/.test(a)) c.paste += 1;
    else if (/webdriver|automation/.test(a)) c.automation = true;
    else if (/clock|skew/.test(a)) c.clock = true;
    else if (/repeat/.test(a)) c.repeated += 1;
    else if (/fast|speed/.test(a)) c.fast += 1;

    if (Number.isFinite(Number(ev.seconds))) c.seconds = Number(ev.seconds);
    if (Number.isFinite(Number(ev.chars))) c.chars = Number(ev.chars);
  }

  return c;
}

/** Mức nghi ngờ và trần mastery cho một phiên. */
function scoreSession(s) {
  const c = tally(s?.events || s?.signals || []);
  const why = [];
  let env = 0;

  if (c.hidden > 0) {
    env += Math.min(AW.hiddenFirst + AW.hiddenEach * Math.max(0, c.hidden - 1), AW.hiddenCap);
    why.push(`rời tab ${c.hidden} lần`);
  }
  if (c.blur > 2) {
    env += Math.min(AW.blurEach * (c.blur - 2), AW.blurCap);
    why.push(`mất focus ${c.blur} lần`);
  }
  if (c.fullscreen > 0) { env += AW.fullscreen; why.push('thoát toàn màn hình'); }
  if (c.copy > 0) { env += Math.min(AW.copyEach * c.copy, AW.copyCap); why.push(`copy ${c.copy} lần`); }
  if (c.paste > 0) { env += Math.min(AW.pasteEach * c.paste, AW.pasteCap); why.push(`dán ${c.paste} lần`); }
  if (c.automation) { env += AW.automation; why.push('trình duyệt tự động hoá'); }
  if (c.clock) { env += AW.clockSkew; why.push('đồng hồ bị chỉnh'); }
  env = Math.min(1, env);

  let rhythm = 0;
  if (c.seconds > 0 && c.seconds < 2.5 && c.chars > 60) { rhythm += 0.30; why.push('nhanh hơn cả đọc đề'); }
  if (c.seconds > 0 && c.chars > 120 && c.seconds / Math.max(20, c.chars) < 0.02) {
    rhythm += 0.25;
    why.push('tốc độ đọc bất thường');
  }
  if (c.fast >= 5) { rhythm += Math.min(0.10 * (c.fast - 4), 0.45); why.push(`${c.fast} câu quá nhanh`); }
  rhythm = Math.min(1, rhythm);

  let content = 0;
  if (c.repeated > 0) { content += Math.min(0.25 * c.repeated, 0.75); why.push(`lặp ${c.repeated} lần`); }
  content = Math.min(1, content);

  const raw = 0.35 * env + 0.30 * rhythm + 0.35 * content;
  const suspicion = Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
  const cap = Math.max(45, Math.round((100 - 45 * suspicion) * 10) / 10);

  /* Máy chủ có thể đã lưu sẵn; lấy mức cao hơn giữa hai nguồn. */
  const stored = Number(s?.suspicion) || 0;
  const finalS = Math.max(suspicion, stored);
  const finalCap = Math.min(cap, Number(s?.aiCap) || 100);

  return {
    suspicion: finalS,
    cap: Math.round(Math.max(45, finalCap) * 10) / 10,
    reasons: why.slice(0, 4),
    silent: finalS < 0.15,
    source: stored > 0 ? 'server' : suspicion > 0 ? 'tính từ sự kiện' : '—',
  };
}

/* ═══════════════════════════════════════════════════ gọi máy chủ ══ */

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': S.token,
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  if (res.status === 401) { gate('Sai token, hoặc phiên đã hết.'); throw new Error('unauthorized'); }
  if (res.status === 429) throw new Error('Sai quá nhiều lần — đợi vài phút.');

  if (!res.ok) {
    let msg = 'lỗi ' + res.status;
    try { const j = await res.json(); if (j.error) msg = j.error; } catch { /* giữ msg */ }
    throw new Error(msg);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

/* ═══════════════════════════════════════════════════════ tiện ích ══ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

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
    t.style.transition = 'opacity 180ms, transform 180ms';
    t.style.opacity = '0';
    t.style.transform = 'translateX(10px)';
    setTimeout(() => t.remove(), 200);
  }, 2800);
}

function ago(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '—';
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 0) return '0s';
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}

function when(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '—';
  return new Date(t).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function hhmmss(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '--:--:--';
  return new Date(t).toLocaleTimeString('vi-VN', { hour12: false });
}

function mmss(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '--:--';
  return new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function minsLeft(until) {
  if (!until || until <= 0) return 0;
  return Math.max(0, Math.ceil((until - Date.now()) / 60000));
}

function asArray(obj, names) {
  if (Array.isArray(obj)) return obj;
  if (!obj || typeof obj !== 'object') return [];
  for (const n of names) {
    const v = obj[n];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') return Object.values(v);
  }
  return [];
}

/* ═══════════════════════════════════════════════════════ cổng vào ══ */

function storedToken() {
  try { return sessionStorage.getItem('hcung_admin_token') || ''; } catch { return ''; }
}

function saveToken(t) {
  try { sessionStorage.setItem('hcung_admin_token', t); } catch { /* không sao */ }
}

function gate(msg) {
  S.token = '';
  try { sessionStorage.removeItem('hcung_admin_token'); } catch { /* không sao */ }
  $('#app').hidden = true;
  $('#login').hidden = false;
  const m = $('#login-msg');
  m.textContent = msg || '';
  m.hidden = !msg;
  const inp = $('#login-token');
  if (inp) { inp.value = ''; inp.focus(); }
  clearInterval(pollTimer);
}

async function connect() {
  const btn = $('#login-go');
  const token = $('#login-token').value.trim();
  if (!token) {
    const m = $('#login-msg');
    m.textContent = 'Nhập token quản trị.';
    m.hidden = false;
    return;
  }

  btn.disabled = true;
  btn.textContent = 'ĐANG KẾT NỐI…';
  S.token = token;

  try {
    await api('/api/admin/overview');
    saveToken(token);
    $('#login').hidden = true;
    $('#app').hidden = false;
    buildStrip();
    await loadAll(true);
    startClock();
  } catch (e) {
    S.token = '';
    const m = $('#login-msg');
    m.textContent = e.message === 'unauthorized' ? 'Token không đúng.' : e.message;
    m.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'KẾT NỐI';
  }
}

/* ═══════════════════════════════════════════════════════ dải KPI ══ */

function buildStrip() {
  const strip = $('#strip');
  strip.innerHTML = '';
  KPI.forEach((k) => {
    const cell = el('div', 'kpi ' + k.cls);
    cell.dataset.kpi = k.id;
    cell.innerHTML = `
      <span class="kpi-label">${esc(k.label)}</span>
      <span class="kpi-val"><b data-num>0</b><em class="kpi-delta" data-delta></em></span>
      <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true">
        <polygon class="spark-fill" points=""></polygon>
        <polyline class="spark-line" points=""></polyline>
        <circle class="spark-dot" cx="-10" cy="-10"></circle>
      </svg>`;
    strip.appendChild(cell);
  });
}

function drawSpark(cell, series) {
  const line = $('.spark-line', cell);
  const fill = $('.spark-fill', cell);
  const dot = $('.spark-dot', cell);
  if (!line || !series.length) return;

  const max = Math.max(...series);
  const min = Math.min(...series);
  const span = max - min || 1;
  const n = series.length;

  const pts = series.map((v, i) => {
    const x = n === 1 ? 100 : (i / (n - 1)) * 100;
    const y = 20 - ((v - min) / span) * 17;
    return [x, y];
  });

  line.setAttribute('points', pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
  fill.setAttribute('points',
    `0,22 ${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} 100,22`);

  const [lx, ly] = pts[pts.length - 1];
  dot.setAttribute('cx', lx.toFixed(1));
  dot.setAttribute('cy', ly.toFixed(1));
}

function pushKpi(id, value, deltaText) {
  const cell = $(`.kpi[data-kpi="${id}"]`);
  if (!cell) return;

  const arr = S.history[id];
  arr.push(Number(value) || 0);
  if (arr.length > MAXLEN) arr.shift();

  const num = $('[data-num]', cell);
  const prev = Number(num.textContent) || 0;
  num.textContent = String(value);

  if (prev !== Number(value) && prev !== 0) {
    num.classList.remove('changed');
    void num.offsetWidth;
    num.classList.add('changed');
  }

  const d = $('[data-delta]', cell);
  if (deltaText !== undefined) {
    d.textContent = deltaText;
  } else if (arr.length > 1) {
    const diff = Number(value) - prev;
    d.textContent = diff === 0 ? '' : (diff > 0 ? '+' : '') + diff;
    d.className = 'kpi-delta' + (diff > 0 ? ' up' : diff < 0 ? ' down' : '');
  }

  drawSpark(cell, arr);
}

function paintStrip() {
  const now = Date.now();
  const active = S.sessions.filter((s) => {
    const seen = typeof s.lastSeen === 'number' ? s.lastSeen : Date.parse(s.lastSeen);
    return Number.isFinite(seen) && now - seen < 15 * 60 * 1000;
  }).length;

  const flagged = S.sessions.filter((s) => scoreSession(s).suspicion >= 0.15).length;

  const lessons = S.sessions.reduce((n, s) => n + (Number(s.lessonsDone) || 0), 0);
  const papers = S.sessions.reduce((n, s) => n + (Number(s.papersDone) || 0), 0);
  const points = Number(S.overview?.pointsToday ?? 0)
    || S.sessions.reduce((n, s) => n + (Number(s.pointsToday) || 0), 0);
  const fb24 = S.feedback.filter((f) => {
    const t = Date.parse(f.at);
    return Number.isFinite(t) && now - t < 24 * 3600 * 1000;
  }).length;

  pushKpi('sessions', S.sessions.length, active + ' hoạt động');
  pushKpi('ai', flagged, flagged ? 'cần xem' : 'sạch');
  pushKpi('points', Math.round(points * 100) / 100);
  pushKpi('lessons', lessons);
  pushKpi('papers', papers);
  pushKpi('feedback', S.feedback.length, fb24 + ' / 24h');
}

/* ═══════════════════════════════════════════════════════ tải dữ liệu ══ */

async function loadAll(first) {
  if (S.busy) return;
  S.busy = true;
  $('#pulse').className = 'pulse';

  try {
    const [ov, keys, devices, users, fb] = await Promise.all([
      api('/api/admin/overview').catch(() => null),
      api('/api/admin/keys').catch(() => null),
      api('/api/admin/devices').catch(() => null),
      api('/api/admin/users').catch(() => null),
      api('/api/admin/feedback').catch(() => null),
    ]);

    S.overview = ov;
    S.keys = asArray(keys, ['keys', 'rows']);
    S.devices = asArray(devices, ['devices', 'rows']);
    S.users = asArray(users, ['users', 'rows']);
    S.feedback = asArray(fb, ['rows', 'feedback']);
    S.sessions = ov?.quizSessions ? Object.values(ov.quizSessions) : [];
    S.logs = ov?.quizLogs || [];
    S.config = await api('/api/quiz/config').catch(() => null);

    S.fails = 0;
    S.lastLoad = Date.now();
    $('#pulse').className = 'pulse on';
    $('#pulse-txt').textContent = 'trực tiếp · 15s';

    paintStrip();
    route(S.view);
    paintFoot();
  } catch (e) {
    S.fails += 1;
    $('#pulse').className = 'pulse ' + (S.fails > 2 ? 'off' : 'stale');
    $('#pulse-txt').textContent = S.fails > 2 ? 'mất kết nối' : 'chậm';
    if (e.message !== 'unauthorized') $('#ticker').textContent = 'lỗi: ' + e.message;
  }

  S.busy = false;
  if (first) $('#ticker').textContent = 'đã kết nối · ' + hhmmss(S.lastLoad);
}

function paintFoot() {
  const flagged = S.sessions.filter((s) => scoreSession(s).suspicion >= 0.15).length;
  $('#foot-sessions').textContent = S.sessions.length + ' phiên';
  $('#foot-ai').textContent = flagged + ' cảnh báo AI';
  $('#foot-read').textContent = hhmmss(S.lastLoad);
}

/* ═══════════════════════════════════════════════════════ hành động ══ */

async function quizOp(op, extra, note) {
  try {
    const r = await api('/api/admin/quiz', { method: 'POST', body: { op, ...extra } });
    toast(note || 'Đã thực hiện', 'ok');
    if (r && typeof r.updated === 'number') toast(`${r.updated} mục đã đổi`, 'ok');
    $('#ticker').textContent = (note || op) + ' · ' + hhmmss(Date.now());
    await loadAll();
    return r;
  } catch (e) {
    toast(e.message, 'bad');
    return null;
  }
}

async function deviceOp(op, deviceId, extra, note) {
  try {
    await api('/api/admin/devices', { method: 'POST', body: { op, deviceId, ...(extra || {}) } });
    toast(note || 'Đã thực hiện', 'ok');
    $('#ticker').textContent = (note || op) + ' · ' + hhmmss(Date.now());
    await loadAll();
  } catch (e) {
    toast(e.message, 'bad');
  }
}

/* ═══════════════════════════════════════════════════════ điều hướng ══ */

const VIEWS = {};

function route(view) {
  S.view = VIEWS[view] ? view : 'live';
  $$('.nav').forEach((n) => n.classList.toggle('on', n.dataset.go === S.view));
  const grid = $('#view');
  grid.dataset.view = S.view;
  grid.innerHTML = '';
  VIEWS[S.view](grid);
}

/* ═══════════════════════════════════════════════════════ khung phụ ══ */

function panel(title, count, cls, tools) {
  const p = el('section', 'panel' + (cls ? ' ' + cls : ''));
  const head = el('div', 'p-head');
  head.innerHTML = `<h3>${esc(title)}</h3>` +
    (count !== undefined ? `<span class="p-count">${esc(String(count))}</span>` : '') +
    '<span class="p-tools"></span>';
  p.appendChild(head);
  if (tools) tools($('.p-tools', head));
  const body = el('div', 'p-body');
  p.appendChild(body);
  return { panel: p, body };
}

function zero(title, note) {
  return el('div', 'zero', `<b>${esc(title)}</b><span>${esc(note)}</span>`);
}

function filterInput(placeholder, onInput) {
  const inp = el('input', 'inp');
  inp.type = 'search';
  inp.placeholder = placeholder;
  let t = null;
  inp.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => onInput(inp.value), 140);
  });
  return inp;
}

/* ═══════════════════════════════════════════════════════ LIVE ══ */

VIEWS.live = function (grid) {
  const { panel: p1, body: b1 } = panel('Phiên đang học', S.sessions.length, 'p-sessions',
    (tools) => tools.appendChild(filterInput('lọc tên…', (q) => paintSessions(b1, q))));
  grid.appendChild(p1);
  paintSessions(b1, '');

  const scored = S.sessions
    .map((s) => ({ s, v: scoreSession(s) }))
    .filter((x) => x.v.suspicion >= 0.15)
    .sort((a, b) => b.v.suspicion - a.v.suspicion);

  const { panel: p2, body: b2 } = panel('Cảnh báo AI', scored.length);
  if (!scored.length) {
    b2.appendChild(zero('Không có cảnh báo',
      'Chưa phiên nào có sự kiện đủ để tính là dùng trợ giúp.'));
  } else {
    const feed = el('div', 'feed');
    scored.forEach(({ s, v }) => {
      const row = el('div', 'event ' + (v.suspicion >= 0.35 ? 'k-bad' : 'k-warn'));
      row.innerHTML = `<time>${mmss(s.lastSeen)}</time>
        <div class="what"><b>${esc(s.displayName || s.name || '—')}</b>
          — ${(v.suspicion * 100).toFixed(0)}%, trần ${v.cap}%
          <div class="tiny">${esc(v.reasons.join(' · ') || 'không rõ nguồn')}</div></div>`;
      feed.appendChild(row);
    });
    b2.appendChild(feed);
  }
  grid.appendChild(p2);

  const logs = S.logs.slice(-150).reverse();
  const { panel: p3, body: b3 } = panel('Nhật ký', logs.length);
  if (!logs.length) {
    b3.appendChild(zero('Chưa có sự kiện',
      'Nhật ký ghi lại đăng nhập, nộp bài và thay đổi cấu hình.'));
  } else {
    const feed = el('div', 'feed');
    logs.forEach((l) => {
      const action = l.action || l.kind || '';
      const kind = /ban|kick|error/i.test(action) ? 'k-bad'
        : /timeout|warn/i.test(action) ? 'k-warn'
        : /login|active|ok/i.test(action) ? 'k-ok' : '';
      const row = el('div', 'event ' + kind);
      row.innerHTML = `<time>${hhmmss(l.ts || l.at)}</time>
        <div class="what"><b>${esc(l.displayName || 'ai đó')}</b>
          ${esc(action)}${l.detail ? ' · ' + esc(String(l.detail).slice(0, 80)) : ''}</div>`;
      feed.appendChild(row);
    });
    b3.appendChild(feed);
  }
  grid.appendChild(p3);
};

function paintSessions(host, filter) {
  host.innerHTML = '';
  const q = (filter || '').toLowerCase();
  const rows = S.sessions.filter((s) => {
    if (!q) return true;
    return `${s.displayName || ''} ${s.name || ''} ${s.subject || ''} ${s.accessKey || ''}`
      .toLowerCase().includes(q);
  });

  if (!rows.length) {
    host.appendChild(zero(
      S.sessions.length ? 'Không khớp bộ lọc' : 'Chưa có ai đang học',
      S.sessions.length ? 'Thử từ khoá khác.' : 'Phiên hiện ra khi học sinh đăng nhập trên web.',
    ));
    return;
  }

  const t = el('table', 'tape');
  t.innerHTML = `<thead><tr>
    <th>TÊN</th><th>MÔN</th><th>CÂU</th><th>VÀO</th><th>HĐ</th>
    <th style="min-width:92px">AI</th><th>TRẠNG THÁI</th><th></th>
  </tr></thead><tbody></tbody>`;
  const tb = $('tbody', t);

  rows.forEach((s) => {
    const id = s.sessionId || s.id || '';
    const name = s.displayName || s.name || '—';
    const v = scoreSession(s);
    const left = minsLeft(s.timeoutUntil);

    const st = s.banned ? ['BAN', 'bad']
      : left > 0 ? [`${left}′`, 'warn']
      : s.kicked ? ['KICK', 'bad']
      : ['HỌC', 'on'];

    const tr = el('tr', (s.banned || s.kicked) ? 'dim' : '');
    const key = 's:' + id;
    if (!S.known.has(key)) { tr.classList.add('fresh'); S.known.add(key); }

    const aiCls = v.suspicion >= 0.35 ? ' bad' : v.suspicion >= 0.15 ? ' warn' : '';
    tr.innerHTML = `
      <td><b>${esc(name)}</b></td>
      <td class="tiny">${esc(s.subject || '—')}</td>
      <td class="mono">${s.currentQuestion ? esc(String(s.currentQuestion)) : '—'}</td>
      <td class="mono tiny">${ago(s.loginAt)}</td>
      <td class="mono tiny">${ago(s.lastSeen)}</td>
      <td title="${esc(v.reasons.join(' · ') || 'không có sự kiện')}">
        <div class="ai-cell">
          <span class="ai-bar${aiCls}"><i style="transform:scaleX(${Math.min(1, v.suspicion)})"></i></span>
          <span class="ai-num">${(v.suspicion * 100).toFixed(0)}%</span>
        </div>
      </td>
      <td><span class="tag ${st[1]}">${st[0]}</span></td>
      <td class="acts"></td>`;

    const acts = $('.acts', tr);
    const mk = (label, cls, fn, title) => {
      const b = el('button', 'btn xs ' + (cls || 'ghost'), label);
      if (title) b.title = title;
      b.addEventListener('click', fn);
      acts.appendChild(b);
      return b;
    };

    mk('15′', '', () => quizOp('timeout', { sessionId: id, minutes: 15 }, `Timeout 15′: ${name}`),
      'Cho nghỉ 15 phút');
    mk('KICK', '', () => quizOp('kick', { sessionId: id }, `Đã kick: ${name}`),
      'Đẩy ra khỏi phiên ngay');
    mk(s.banned ? 'GỠ' : 'BAN', s.banned ? '' : 'danger',
      () => quizOp(s.banned ? 'unban' : 'ban', { sessionId: id },
        s.banned ? `Bỏ ban: ${name}` : `Đã ban: ${name}`),
      s.banned ? 'Cho vào lại' : 'Chặn vào lại');

    tb.appendChild(tr);
  });

  host.appendChild(t);
}

/* ═══════════════════════════════════════════════════════ NGƯỜI DÙNG ══ */

VIEWS.people = function (grid) {
  const { panel: p1, body: b1 } = panel('Tài khoản', S.users.length, '',
    (tools) => tools.appendChild(filterInput('lọc…', (q) => paintUsers(b1, q))));
  grid.appendChild(p1);
  paintUsers(b1, '');

  const { panel: p2, body: b2 } = panel('Thiết bị', S.devices.length, '',
    (tools) => tools.appendChild(filterInput('lọc…', (q) => paintDevices(b2, q))));
  grid.appendChild(p2);
  paintDevices(b2, '');
};

function paintUsers(host, filter) {
  host.innerHTML = '';
  const q = (filter || '').toLowerCase();
  const rows = S.users.filter((u) => !q || JSON.stringify(u).toLowerCase().includes(q));

  if (!rows.length) {
    host.appendChild(zero(S.users.length ? 'Không khớp' : 'Chưa có tài khoản',
      S.users.length ? 'Thử từ khoá khác.' : 'Tài khoản hiện ra sau lần đăng nhập đầu.'));
    return;
  }

  const t = el('table', 'tape');
  t.innerHTML = `<thead><tr>
    <th>TÊN ĐĂNG NHẬP</th><th>HIỂN THỊ</th><th>VAI TRÒ</th><th>VÀO CUỐI</th>
  </tr></thead><tbody></tbody>`;
  const tb = $('tbody', t);

  rows.forEach((u) => {
    const tr = el('tr', u.banned ? 'dim' : '');
    const key = 'u:' + (u.username || u.user);
    if (!S.known.has(key)) { tr.classList.add('fresh'); S.known.add(key); }

    tr.innerHTML = `
      <td class="mono"><b>${esc(u.username || u.user || '—')}</b></td>
      <td class="tiny">${esc(u.displayName || u.name || '—')}</td>
      <td>${u.banned ? '<span class="tag bad">BAN</span>'
        : `<span class="tag idle">${esc(u.role || 'học sinh')}</span>`}</td>
      <td class="mono tiny">${ago(u.lastLogin || u.lastSeen)}</td>`;
    tb.appendChild(tr);
  });

  host.appendChild(t);
}

function paintDevices(host, filter) {
  host.innerHTML = '';
  const q = (filter || '').toLowerCase();
  const rows = S.devices.filter((d) => !q || JSON.stringify(d).toLowerCase().includes(q));

  if (!rows.length) {
    host.appendChild(zero(S.devices.length ? 'Không khớp' : 'Chưa có thiết bị',
      S.devices.length ? 'Thử từ khoá khác.' : 'Thiết bị hiện ra khi học sinh đăng nhập.'));
    return;
  }

  const t = el('table', 'tape');
  t.innerHTML = `<thead><tr>
    <th>MÃ MÁY</th><th>HĐH</th><th>TRÌNH DUYỆT</th><th>CUỐI</th><th>TRẠNG THÁI</th><th></th>
  </tr></thead><tbody></tbody>`;
  const tb = $('tbody', t);

  rows.forEach((d) => {
    const id = d.deviceId || d.id || '';
    const left = minsLeft(d.timeoutUntil);
    const st = d.banned ? ['BAN', 'bad'] : left > 0 ? [`${left}′`, 'warn'] : ['OK', 'on'];

    const tr = el('tr', d.banned ? 'dim' : '');
    tr.innerHTML = `
      <td class="mono">${esc(String(id).slice(0, 12))}…</td>
      <td class="tiny">${esc(d.os || d.platform || '—')}</td>
      <td class="tiny">${esc(d.browser || '—')}</td>
      <td class="mono tiny">${ago(d.lastSeen || d.lastCheck)}</td>
      <td><span class="tag ${st[1]}">${st[0]}</span></td>
      <td class="acts"></td>`;

    const acts = $('.acts', tr);
    const mk = (label, cls, fn) => {
      const b = el('button', 'btn xs ' + (cls || 'ghost'), label);
      b.addEventListener('click', fn);
      acts.appendChild(b);
    };

    mk('15′', '', () => deviceOp('timeout', id, { minutes: 15 }, 'Đã timeout 15′'));
    mk('GỠ', '', () => deviceOp('clear_state', id, {}, 'Đã gỡ ban và timeout'));
    mk(d.banned ? 'BỎ' : 'BAN', d.banned ? '' : 'danger',
      () => deviceOp(d.banned ? 'unban' : 'ban', id, {}, d.banned ? 'Đã bỏ ban' : 'Đã ban'));

    tb.appendChild(tr);
  });

  host.appendChild(t);
}

/* ═══════════════════════════════════════════════════════ KHOÁ ══ */

VIEWS.keys = function (grid) {
  const { panel: p, body: b } = panel('Khoá API', S.keys.length, '',
    (tools) => tools.appendChild(filterInput('lọc…', (q) => paintKeys(b, q))));
  p.style.gridColumn = '1 / -1';
  grid.appendChild(p);
  paintKeys(b, '');
};

function paintKeys(host, filter) {
  host.innerHTML = '';
  const q = (filter || '').toLowerCase();
  const rows = S.keys.filter((k) => !q || JSON.stringify(k).toLowerCase().includes(q));

  if (!rows.length) {
    host.appendChild(zero(S.keys.length ? 'Không khớp' : 'Chưa có khoá',
      S.keys.length ? 'Thử từ khoá khác.' : 'Khoá được tạo khi người dùng kích hoạt.'));
    return;
  }

  const t = el('table', 'tape');
  t.innerHTML = `<thead><tr>
    <th>KHOÁ</th><th>NGƯỜI DÙNG</th><th>HẠN</th><th class="r">THIẾT BỊ</th>
    <th>TRẠNG THÁI</th><th></th>
  </tr></thead><tbody></tbody>`;
  const tb = $('tbody', t);

  rows.forEach((k) => {
    const key = k.key || k.apiKey || k.id || '';
    const expired = k.expiresAt && Date.parse(k.expiresAt) < Date.now();
    const st = k.revoked ? ['KHOÁ', 'bad'] : expired ? ['HẾT HẠN', 'warn'] : ['SỐNG', 'on'];

    const tr = el('tr');
    tr.innerHTML = `
      <td class="mono">${esc(String(key).slice(0, 14))}…</td>
      <td>${esc(k.user || k.username || k.owner || '—')}</td>
      <td class="tiny">${esc(k.expiresAt ? when(k.expiresAt) : 'không hạn')}</td>
      <td class="mono r">${esc(String(k.devices ?? k.deviceCount ?? '—'))}</td>
      <td><span class="tag ${st[1]}">${st[0]}</span></td>
      <td class="acts"></td>`;

    const copy = el('button', 'btn xs ghost', 'CHÉP');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(String(key));
        toast('Đã chép khoá', 'ok');
      } catch {
        toast('Trình duyệt không cho chép', 'bad');
      }
    });
    $('.acts', tr).appendChild(copy);

    tb.appendChild(tr);
  });

  host.appendChild(t);
}

/* ═══════════════════════════════════════════════════════ GÓP Ý ══ */

VIEWS.feedback = function (grid) {
  const { panel: p1, body: b1 } = panel('Góp ý', S.feedback.length, '',
    (tools) => tools.appendChild(filterInput('tìm…', (q) => paintFeedback(b1, q))));
  grid.appendChild(p1);
  paintFeedback(b1, '');

  const bugs = S.feedback.filter((f) => f.kind === 'baoloi');
  const { panel: p2, body: b2 } = panel('Phân loại', S.feedback.length);

  const bySev = { nhe: 0, vua: 0, nang: 0 };
  S.feedback.forEach((f) => { if (f.severity) bySev[f.severity] = (bySev[f.severity] || 0) + 1; });

  const feed = el('div', 'feed');
  [
    ['Góp ý', S.feedback.length - bugs.length, 'ok'],
    ['Báo lỗi', bugs.length, 'bad'],
    ['Nhẹ', bySev.nhe, ''],
    ['Vừa', bySev.vua, 'warn'],
    ['Nặng', bySev.nang, 'bad'],
  ].forEach(([label, n, cls]) => {
    const row = el('div', 'event ' + (cls ? 'k-' + cls : ''));
    row.innerHTML = `<time></time><div class="what"><b>${n}</b> ${esc(label)}</div>`;
    feed.appendChild(row);
  });
  b2.appendChild(feed);

  if (bugs.length) {
    b2.appendChild(el('div', 'fb-meta', 'Mới nhất: ' + when(bugs[0].at)));
  }

  grid.appendChild(p2);
};

function paintFeedback(host, filter) {
  host.innerHTML = '';
  const q = (filter || '').toLowerCase();
  const rows = S.feedback.filter((f) => !q || JSON.stringify(f).toLowerCase().includes(q));

  if (!rows.length) {
    host.appendChild(zero(S.feedback.length ? 'Không khớp' : 'Chưa có góp ý',
      S.feedback.length ? 'Thử từ khoá khác.' : 'Học sinh gửi từ tab Góp ý trên web.'));
    return;
  }

  rows.forEach((f) => {
    const isBug = f.kind === 'baoloi';
    const box = el('div', 'fb');

    const top = el('div', 'fb-top');
    top.innerHTML = `
      <span class="tag ${isBug ? 'bad' : 'info'}">${isBug ? 'LỖI' : 'GÓP Ý'}</span>
      ${f.severity ? `<span class="tag warn">${esc(f.severity)}</span>` : ''}
      <span class="fb-time">${esc(when(f.at))}</span>`;
    box.appendChild(top);

    const text = el('p', 'fb-text');
    text.textContent = f.text;
    box.appendChild(text);

    const meta = [];
    if (f.env) meta.push(f.env);
    if (f.page) meta.push(f.page);
    if (meta.length) box.appendChild(el('p', 'fb-meta', meta.join(' · ')));

    if (f.files && f.files.length) {
      const files = el('div', 'fb-files');
      let any = false;
      f.files.forEach((file) => {
        if (!file.disk) return;
        if (!/\.(png|jpe?g|gif|webp)$/i.test(file.disk)) return;
        const href = '/api/admin/feedback-file?name=' + encodeURIComponent(file.disk);
        const a = document.createElement('a');
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener';
        const img = document.createElement('img');
        img.src = href;
        img.alt = file.name || 'ảnh';
        img.loading = 'lazy';
        a.appendChild(img);
        files.appendChild(a);
        any = true;
      });
      if (any) box.appendChild(files);
    }

    host.appendChild(box);
  });
}

/* ═══════════════════════════════════════════════════════ CẤU HÌNH ══ */

VIEWS.config = function (grid) {
  const c = S.config || {};

  const { panel: p1, body: b1 } = panel('Thông báo và khoá');
  const form = el('div');
  form.style.padding = '14px';
  form.innerHTML = `
    <label class="fld"><span>NỘI DUNG THÔNG BÁO</span>
      <textarea id="cf-ann" rows="3">${esc(c.announcement || '')}</textarea></label>
    <label class="fld"><span>MỨC ĐỘ</span>
      <select id="cf-type">
        <option value="info"${c.announcementType === 'info' ? ' selected' : ''}>Thông tin</option>
        <option value="warning"${c.announcementType === 'warning' ? ' selected' : ''}>Quan trọng</option>
        <option value="urgent"${c.announcementType === 'urgent' ? ' selected' : ''}>Khẩn</option>
      </select></label>
    <label class="switch"><span>Yêu cầu khoá khi dùng</span>
      <input type="checkbox" id="cf-req"${c.requireKey ? ' checked' : ''}></label>
    <button class="btn primary wide" id="cf-save" style="margin-top:14px">LƯU CẤU HÌNH</button>
    <p class="tiny" id="cf-msg" style="margin-top:10px"></p>`;
  b1.appendChild(form);

  $('#cf-save', form).addEventListener('click', async () => {
    const msg = $('#cf-msg', form);
    try {
      await api('/api/admin/quiz', {
        method: 'POST',
        body: {
          op: 'update_settings',
          announcement: $('#cf-ann', form).value,
          announcementType: $('#cf-type', form).value,
          requireKey: $('#cf-req', form).checked,
        },
      });
      msg.textContent = 'Đã lưu';
      msg.style.color = 'var(--green)';
      toast('Đã lưu cấu hình', 'ok');
      await loadAll();
    } catch (e) {
      msg.textContent = e.message;
      msg.style.color = 'var(--red)';
    }
  });
  grid.appendChild(p1);

  const { panel: p2, body: b2 } = panel('Dọn dữ liệu');
  const danger = el('div');
  danger.style.padding = '14px';

  const row = (title, note, label, fn) => {
    const r = el('div');
    r.style.cssText = 'padding:10px 0;border-bottom:1px solid var(--line)';
    r.innerHTML = `<div style="font-size:12.5px;margin-bottom:3px">${esc(title)}</div>
      <div class="tiny" style="margin-bottom:8px">${esc(note)}</div>`;
    const b = el('button', 'btn danger', label);
    b.addEventListener('click', fn);
    r.appendChild(b);
    return r;
  };

  danger.appendChild(row('Bỏ ban tất cả',
    'Xoá ban và timeout cho mọi phiên và thiết bị. Không xoá dữ liệu học tập.',
    'BỎ BAN TẤT CẢ', async () => {
      if (!confirm('Bỏ ban và timeout cho mọi phiên?')) return;
      await quizOp('unban_all', {}, 'Đã bỏ ban tất cả');
    }));

  danger.appendChild(row('Xoá phiên và log',
    'Xoá toàn bộ phiên đang học và nhật ký quiz. Không hoàn tác được.',
    'XOÁ PHIÊN VÀ LOG', async () => {
      if (!confirm('Xoá toàn bộ phiên và log? Không hoàn tác được.')) return;
      await quizOp('clear_all', {}, 'Đã xoá phiên và log');
    }));

  b2.appendChild(danger);
  grid.appendChild(p2);
};

/* ═══════════════════════════════════════════════════════ đồng hồ ══ */

let clockTimer = null;
let pollTimer = null;

function startClock() {
  clearInterval(clockTimer);
  const tick = () => {
    const t = $('#clock');
    if (t) t.textContent = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  };
  tick();
  clockTimer = setInterval(tick, 1000);

  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (S.token) loadAll(); }, 15000);
}

/* ═══════════════════════════════════════════════════════ khởi động ══ */

$$('.nav').forEach((n) => n.addEventListener('click', () => route(n.dataset.go)));

$('#login-go').addEventListener('click', connect);
$('#login-token').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(); });
$('#logout').addEventListener('click', () => gate(''));
$('#refresh').addEventListener('click', () => loadAll());

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const map = { 1: 'live', 2: 'people', 3: 'keys', 4: 'feedback', 5: 'config' };
  if (map[e.key]) { route(map[e.key]); return; }
  if (e.key === 'r') loadAll();
  if (e.key === '/') {
    const inp = $('.p-head .inp');
    if (inp) { e.preventDefault(); inp.focus(); }
  }
});

(function boot() {
  const t = storedToken();
  if (!t) { $('#login').hidden = false; return; }
  S.token = t;
  $('#login').hidden = true;
  $('#app').hidden = false;
  buildStrip();
  loadAll(true);
  startClock();
})();
