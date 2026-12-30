/*
  Hcung · Web Học Tập

  Một tệp, không thư viện, không bước build. Chạy từ GitHub Pages hoặc từ file:// — dữ liệu
  nạp bằng thẻ <script> trong data/, không gọi mạng.

  Luồng ba tầng:

      khối  →  môn  →  bước
      Ôn HK2 · Tổng hợp 10–12 · Đề tốt nghiệp     Bài giảng · Ôn chương · Đề cơ bản · Đề nâng cao

  Mỗi tầng là một trạng thái trong `Nav`; đổi tầng thì ghi vào hash để tải lại vẫn đúng chỗ.
*/
'use strict';

/* ─────────────────────────────────────────────── trạng thái */

const Nav = {
  tab: 'home',    // 'home' | 'board' | 'arena' | 'english' | 'progress'
  track: '',      // '' | 'hk2' | 'tonghop' | 'tn'
  subject: '',    // 'hoa' | 'sinh' | ...
  stage: '',      // '' | 'lesson' | 'chapter' | 'basic' | 'advanced'
};

const State = {
  question: null,
  answered: false,
  started: 0,
  exam: null,       // { paper, answers, started }
  examRandom: false,
  sprint: null,
  sprintAnswers: {}, sprintStarted: 0,
  genCount: 20,
  genShuffle: true,
  arenaSubject: 'toan',
};

const TRACKS = {
  hk1: {
    name: 'Ôn tập HK1',
    num: '01',
    tone: '#a78bfa',
    desc: 'Học kỳ 1: bài giảng theo chương, ôn tập chương, rồi đề cơ bản và nâng cao.',
    subjects: ['hoa', 'sinh', 'toan', 'vatly', 'su', 'dia'],
    term: 'hk1',
  },
  hk2: {
    name: 'Ôn tập HK2',
    num: '02',
    tone: '#4ade80',
    desc: 'Học kỳ 2. Chỉ những câu đã xác định được thuộc HK2 mới vào đây.',
    subjects: ['hoa', 'sinh', 'toan', 'vatly', 'su', 'dia'],
    term: 'hk2',
  },
  tonghop: {
    name: 'Tổng hợp 10–12',
    num: '03',
    tone: '#60a5fa',
    desc: 'Toàn bộ ngân hàng, gồm cả câu chưa xác định được học kỳ. Ôn lại nền trước khi vào đề.',
    subjects: ['toan', 'vatly', 'hoa', 'sinh', 'anh', 'su', 'dia'],
    term: '',
  },
  tn: {
    name: 'Đề tốt nghiệp',
    num: '04',
    tone: '#ffb454',
    desc: 'Tạo đề ngẫu nhiên từ toàn bộ ngân hàng, đảo vị trí đáp án, chấm và tính điểm đua top.',
    subjects: ['hoa', 'sinh', 'toan', 'vatly'],
    term: '',
  },
};

const SUBJ = {
  toan: ['Toán', '#60a5fa'], vatly: ['Vật lí', '#a78bfa'], hoa: ['Hoá học', '#f472b6'],
  sinh: ['Sinh học', '#4ade80'], anh: ['Tiếng Anh', '#fbbf24'], van: ['Ngữ văn', '#fb923c'],
  su: ['Lịch sử', '#f87171'], dia: ['Địa lí', '#38bdf8'],
};
const TERM = { tn: 'Ôn tốt nghiệp', hk2: 'Học kỳ 2', hk1: 'Học kỳ 1', khac: 'Luyện tập' };

function sname(id) { return (SUBJ[id] || [id])[0]; }
function shue(id) { return (SUBJ[id] || ['', '#94a3b8'])[1]; }

/* ─────────────────────────────────────────────── tiện ích */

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
  setTimeout(() => t.remove(), 2800);
}

function typeset(node) {
  if (!node || !window.renderMathInElement) return;
  try {
    window.renderMathInElement(node, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      throwOnError: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
    });
  } catch { /* công thức vẫn đọc được dạng thô */ }
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  return m + ':' + String(Math.max(0, s % 60)).padStart(2, '0');
}

/* ─────────────────────────────────────────────── điều hướng */

function go(track, subject, stage) {
  /* Gia hạn phiên ở mỗi lần chuyển màn: một cái bấm là một bằng chứng người học còn ngồi đó. */
  if (typeof Accounts !== 'undefined' && Accounts.touch) Accounts.touch();
  Nav.tab = 'home';
  Nav.track = track || '';
  Nav.subject = subject || '';
  Nav.stage = stage || '';
  State.exam = null;
  paint();
}

/** Chuyển tab phụ: vinh danh, đấu trường, tiếng Anh, tiến độ. */
function goTab(tab) {
  if (typeof Accounts !== 'undefined' && Accounts.touch) Accounts.touch();
  Nav.tab = tab;
  Nav.track = '';
  Nav.subject = '';
  Nav.stage = '';
  State.exam = null;
  State.sprint = null;
  State.question = null;
  paint();
}

function hashOf() {
  if (Nav.tab !== 'home') return '#' + Nav.tab;
  const p = ['#' + (Nav.track || 'home')];
  if (Nav.subject) p.push(Nav.subject);
  if (Nav.stage) p.push(Nav.stage);
  return p.join('/');
}

/* Các tab phụ mở được bằng hash. `progress` đã bỏ khỏi danh sách này vì nút của nó
   đang ẩn (xem index.html). Muốn bật lại: thêm 'progress' vào đây VÀ bỏ `hidden` ở nút. */
const TABS_HIDDEN = ['progress'];
const TABS = ['board', 'arena', 'english', 'gopy'];

function fromHash() {
  const raw = (location.hash || '#home').replace(/^#/, '');
  const [first, subject, stage] = raw.split('/');

  if (TABS.includes(first)) {
    Nav.tab = first;
    Nav.track = '';
    Nav.subject = '';
    Nav.stage = '';
    return;
  }

  Nav.tab = 'home';
  Nav.track = TRACKS[first] ? first : '';
  Nav.subject = Nav.track && SUBJ[subject] ? subject : '';
  Nav.stage = Nav.subject ? (stage || '') : '';
}

/**
 * Vẽ trang. Bốn tab phụ (vinh danh, đấu trường, tiếng Anh, tiến độ) đi thẳng, không qua
 * lộ trình; tab Học mới đi theo ba tầng khối → môn → bước.
 */
function paint(push = true) {
  const v = $('#view');
  v.innerHTML = '';

  const tab = Nav.tab || 'home';
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.go === tab));
  /* Đang làm đề thì thanh trên thu lại (app.css, `body.exam-mode`): mỗi pixel dành cho
     thanh tab là một pixel lấy của câu hỏi. */
  document.body.classList.toggle('exam-mode', !!State.exam);

  if (tab === 'board') renderBoard(v);
  else if (tab === 'arena') renderArena(v);
  else if (tab === 'english') renderEnglish(v);
  else if (tab === 'progress') renderProgress(v);
  else if (tab === 'gopy') renderFeedback(v);
  else render(v);

  if (push) {
    const want = hashOf();
    if (location.hash !== want) history.replaceState(null, '', want);
  }
  window.scrollTo({ top: 0, behavior: 'auto' });

  /* `paintPoints()` không nhận tham số ở đây: hàm này vẽ lại **toàn bộ** trang, nên không
     có "phần tử vừa tăng điểm" để bắn số bay lên. Truyền một biến `fb` không tồn tại từng
     gây `ReferenceError` ở mỗi lần chuyển tab — tab vẫn đổi (vì `paint` đã vẽ xong trước
     dòng đó), nên lỗi im lặng, chỉ hiện trong console. */
  paintPoints();
}

function crumb(root, parts) {
  const box = el('div', 'crumbs');
  parts.forEach((p, i) => {
    if (i > 0) box.appendChild(el('span', 'sep', '/'));
    if (p.go) {
      const b = document.createElement('button');
      b.textContent = p.text;
      b.addEventListener('click', p.go);
      box.appendChild(b);
    } else {
      box.appendChild(el('span', 'here', esc(p.text)));
    }
  });
  root.appendChild(box);
}

/* ─────────────────────────────────────────────── tầng 1: ba khối */

function render(root) {
  if (!Nav.track) return renderTracks(root);
  if (!Nav.subject) return renderSubjects(root);
  return renderSubject(root);
}

function renderTracks(root) {
  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  /* Tai khoan may chu -> diem may chu cong phan local chua doi xung (id da gui thi
     server khong cong trung, nen cong truoc van an toan). Offline -> diem Progress. */
  const localPts = Progress.state('').points;
  const pts = (me && me.server) ? round2((Number(me.points) || 0) + localPts) : localPts;
  const head = el('div', 'sect-title');
  head.innerHTML = `<h2>Chọn phần để học</h2>
    <span class="sub">${pts.toFixed(2)} điểm · lộ trình mở dần theo điểm thi</span>`;
  root.appendChild(head);

  const box = el('div', 'tracks');
  Object.entries(TRACKS).forEach(([id, t]) => {
    const b = el('button', 'track');
    b.style.setProperty('--tone', t.tone);

    /* con số thật, không phải lời quảng cáo */
    let meta = '';
    if (id === 'tn') {
      const idx = Data.index();
      meta = `<span>${idx.length} đề</span><span>tạo đề ngẫu nhiên</span>`;
    } else {
      const lessons = Object.keys(Progress.load().lessons || {}).length;
      meta = `<span>${t.subjects.length} môn</span><span>${lessons} bài đã học</span>`;
    }

    b.innerHTML = `
      <span class="track-num">${t.num}</span>
      <b>${esc(t.name)}</b>
      <p>${esc(t.desc)}</p>
      <div class="track-meta">${meta}</div>`;
    b.addEventListener('click', () => go(id, '', ''));
    box.appendChild(b);
  });
  root.appendChild(box);
}

/* ─────────────────────────────────────────────── tầng 2: môn */

function renderSubjects(root) {
  const t = TRACKS[Nav.track];
  crumb(root, [
    { text: 'Trang chủ', go: () => go('', '', '') },
    { text: t.name },
  ]);

  root.appendChild(el('div', 'sect-title',
    `<h2>${esc(t.name)}</h2><span class="sub">chọn môn để vào bài</span>`));

  const grid = el('div', 'subj-grid');
  t.subjects.forEach((id) => {
    const s = Progress.state(id);
    /*
     * Đếm theo học kỳ, không đếm toàn bộ. Trước đây ô môn ghi "12 bài" trong khi lộ trình
     * HK2 chỉ có 0 câu HK2 — con số đó chỉ đúng khi mở Tổng hợp, còn ở HK1/HK2 nó nói dối.
     */
    const counts = Data.termCounts(id);
    const inTerm = t.term ? (t.term === 'hk1' ? counts.hk1 : counts.hk2) : counts.hk1 + counts.hk2 + counts.none;
    const lessons = t.term ? Data.topicsOfTerm(id, t.term).length : Data.topicsOf(id).length;

    const b = el('button', 'subj');
    const warn = (t.term && inTerm === 0)
      ? '<span class="subj-warn">chưa có câu cho học kỳ này</span>'
      : '';
    b.innerHTML = `
      <i class="shine"></i>
      <div class="subj-top">
        <span class="subj-dot" style="background:${shue(id)}22;color:${shue(id)}">${esc(sname(id)[0])}</span>
        <span class="subj-name">${esc(sname(id))}</span>
      </div>
      <div class="subj-meta">${inTerm} câu · ${lessons} chủ đề · ${s.best.toFixed(2)}/10</div>
      ${warn}
      <div class="bar"><i style="width:${Math.min(100, (s.best / 8.5) * 100)}%"></i></div>`;
    b.addEventListener('click', () => go(Nav.track, id, Nav.track === 'tn' ? 'basic' : 'lesson'));
    grid.appendChild(b);
  });
  root.appendChild(grid);
}

/* ─────────────────────────────────────────────── tầng 3: bốn bước */

function stagesFor(track) {
  if (track === 'tn') {
    return [
      { id: 'basic', name: 'Đề tổng hợp', note: 'tạo ngẫu nhiên từ ngân hàng' },
      { id: 'advanced', name: 'Đề nâng cao', note: 'cần 8,5/10 để mở' },
    ];
  }
  return [
    { id: 'lesson', name: 'Bài giảng', note: 'học từng câu theo bài' },
    { id: 'chapter', name: 'Ôn tập chương', note: 'gom câu của một chương' },
    { id: 'basic', name: 'Đề cơ bản', note: 'đề có sẵn, không tính giờ' },
    { id: 'advanced', name: 'Đề nâng cao', note: 'cần 8,5/10 để mở' },
  ];
}

function renderSubject(root) {
  const t = TRACKS[Nav.track];
  const subj = Nav.subject;
  const st = Progress.state(subj);

  crumb(root, [
    { text: 'Trang chủ', go: () => go('', '', '') },
    { text: t.name, go: () => go(Nav.track, '', '') },
    { text: sname(subj) },
  ]);

  const head = el('div', 'sect-title');
  head.innerHTML = `<h2>${esc(sname(subj))} · ${esc(t.name)}</h2>
    <span class="sub">${st.points.toFixed(2)} điểm · ${st.lessons} bài · cao nhất ${st.best.toFixed(2)}/10</span>`;
  root.appendChild(head);

  /* bốn bước */
  const stages = stagesFor(Nav.track);
  const bar = el('div', 'stages');
  stages.forEach((s) => {
    const locked = s.id === 'advanced' && !st.advancedOpen;
    const b = el('button', 'stage' + (Nav.stage === s.id ? ' on' : '') + (locked ? ' locked' : ''));
    b.innerHTML = `<i class="shine"></i><b>${esc(s.name)}</b><span>${locked
      ? 'còn thiếu ' + st.need.toFixed(2) + ' điểm'
      : esc(s.note)}</span>`;
    b.addEventListener('click', () => {
      if (locked) {
        toast('Chưa mở. Đạt 8,5/10 ở một đề cơ bản trước.', 'bad');
        return;
      }
      go(Nav.track, subj, s.id);
    });
    bar.appendChild(b);
  });
  root.appendChild(bar);

  /* Khi đang làm một câu, màn hình chỉ còn câu đó. Các lựa chọn thuộc màn trước — để
     chúng lại phía trên là thứ làm trang rối. */
  if (State.question && State.question.subject === subj
      && (Nav.stage === 'lesson' || Nav.stage === 'chapter')) {
    return renderLessonFocus(root, subj, Nav.stage);
  }

  /* nội dung của bước đang chọn */
  const box = el('div');
  root.appendChild(box);

  if (!Nav.stage) return renderStagePicker(box);
  if (Nav.stage === 'lesson' || Nav.stage === 'chapter') return renderLessonStage(box, subj, Nav.stage);
  return renderExamStage(box, subj, Nav.stage);
}

/**
 * Màn hình đang học: một câu, một thanh trên, một đường quay lại.
 *
 * Không có bốn bước, không có danh sách bài. Muốn chọn bài khác thì quay lại — một lần
 * bấm, và nó đưa về đúng chỗ cũ.
 */
function renderLessonFocus(root, subj, stage) {
  const me = State.question;

  const head = el('div', 'focus-head');
  const back = el('button', 'btn ghost sm', '← ' + (stage === 'lesson' ? 'Danh sách bài' : 'Danh sách chương'));
  back.addEventListener('click', () => {
    State.question = null;
    paint(false);
  });
  head.appendChild(back);

  const title = el('span', 'focus-title');
  title.textContent = me.topic || sname(subj);
  head.appendChild(title);

  const next = el('button', 'btn sm', 'Câu khác');
  next.addEventListener('click', () => openLesson(subj, me.topic));
  head.appendChild(next);
  root.appendChild(head);

  const card = el('section', 'card');
  card.id = 'q-card';
  root.appendChild(card);
  renderQuestion(card, me);
}

function renderStagePicker(box) {
  box.appendChild(el('div', 'empty',
    '<h3>Chọn một bước ở trên</h3><p>Bài giảng → ôn chương → đề cơ bản → đề nâng cao.</p>'));
}

/* ─────────────────────────────────────────────── bài giảng / ôn chương */

function renderLessonStage(box, subj, stage) {
  /*
   * Lọc theo học kỳ của lộ trình đang mở.
   *
   * Trong HK1/HK2 chỉ hiện chương có câu thuộc học kỳ đó — đây là chỗ sửa đúng cái người
   * dùng báo: "bài này tôi thi HK1 rồi mà nó nằm trong HK2". Trong Tổng hợp và Đề tốt
   * nghiệp thì hiện tất cả, vì hai lộ trình đó cố ý gom cả ba năm.
   */
  const track = TRACKS[Nav.track] || {};
  const term = track.term || '';
  const topics = term ? Data.topicsOfTerm(subj, term) : Data.topicsOf(subj);

  if (!topics.length) {
    const counts = Data.termCounts(subj);
    box.appendChild(el('div', 'empty',
      `<h3>Môn ${esc(sname(subj))} chưa có câu cho ${esc(track.name || 'lộ trình này')}</h3>
       <p>Ngân hàng hiện có ${counts.hk1} câu HK1, ${counts.hk2} câu HK2 và ${counts.none} câu chưa xác định được học kỳ.
       Mở lộ trình Tổng hợp để làm toàn bộ, hoặc chờ thầy phân loại thêm.</p>`));
    return;
  }

  const card = el('section', 'card');
  const wrongN = Progress.wrongCount();
  card.innerHTML = `<div class="card-h"><h3>${stage === 'lesson' ? 'Bài' : 'Chương'} · ${topics.length}</h3>
    <span class="spacer"></span>
    ${wrongN ? `<button class="btn sm" id="wrong-btn">Câu sai (${wrongN})</button>` : ''}
    <span class="tiny">bấm một dòng để làm câu hỏi của bài đó</span></div>`;

  /* Nút "Câu sai": gom mọi câu đã làm sai trong môn này, làm lại từ đầu. Đây là thứ
     bản lưu trữ có mà bản này thiếu — học sinh không tự nhớ mình yếu chỗ nào. */
  const wrongBtn = card.querySelector('#wrong-btn');
  if (wrongBtn) {
    wrongBtn.addEventListener('click', () => openWrongReview(subj));
  }

  const list = el('div', 'topic-list');
  topics.forEach((t, i) => {
    const done = Progress.lessonDone(subj, t.topic);
    const row = el('button', 'topic-row');
    row.innerHTML = `
      <span class="n">${i + 1}</span>
      <span class="txt"><b>${esc(t.topic)}</b><span>${t.n} câu${done ? ' · đã học' : ''}</span></span>
      <span class="arrow">${done ? '✓' : '›'}</span>`;
    row.addEventListener('click', () => openLesson(subj, t.topic));
    list.appendChild(row);
  });
  card.appendChild(list);
  box.appendChild(card);

}

/**
 * Ôn câu sai của một môn: lấy câu sai trong sổ, làm lại từng câu.
 *
 * Không mở đề mới. Mục đích là gặp lại đúng câu đã sai, vì đó là chỗ kiến thức còn hụt —
 * làm đề mới chỉ lướt qua chỗ yếu chứ không bắt nó đứng lại. Câu làm đúng sẽ tự gỡ khỏi sổ.
 */
function openWrongReview(subj) {
  const list = Progress.wrongList().filter((w) => w.subject === subj);
  if (!list.length) {
    toast('Chưa có câu sai nào ở môn này', 'ok');
    return;
  }

  /* Lấy lại câu thật từ ngân hàng theo id; bỏ những id không còn trong ngân hàng
     (đề đã sửa, câu đã xoá). */
  const bank = Data.bank();
  const byId = new Map(bank.map((q) => [q.id, q]));
  const pool = list.map((w) => byId.get(w.id)).filter(Boolean);
  if (!pool.length) {
    toast('Câu sai đã cũ, ngân hàng không còn câu đó', 'bad');
    return;
  }

  const q = pool[0];
  State.question = q;
  State.answered = false;
  State.started = Date.now();
  State.wrongMode = true;
  paint(false);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function openLesson(subj, topic) {
  /*
   * Chọn câu trong **đúng học kỳ** của lộ trình đang mở. Thiếu bước lọc này thì mở bài từ
   * HK1 vẫn có thể bốc trúng câu HK2 cùng tên chủ đề — và người học nhận câu chưa học.
   */
  const track = TRACKS[Nav.track] || {};
  const term = track.term || '';
  const pool = Data.bank().filter((x) =>
    x.subject === subj && x.topic === topic && (!term || x.term === term)
  );
  if (!pool.length) { toast('Bài này chưa có câu cho học kỳ đang chọn', 'bad'); return; }

  const q = pool[Math.floor(Math.random() * pool.length)];
  State.question = q;
  State.answered = false;
  State.started = Date.now();

  paint(false);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

  /*
   * Hình của câu hỏi — và một cái bẫy trong dữ liệu.
   *
   * `figure` có hai hình dạng khác nhau tuỳ tệp sinh ra nó:
   *   exam-toan.js / exam-vatly.js   `figure: true`  — chỉ là CỜ báo "câu này có hình"
   *   bank.js và các tệp đã làm tay  `figure: "<div>…</div>"` — HTML thật
   *
   * Bản trước gán thẳng `fig.innerHTML = q.figure`, nên với cờ `true` trình duyệt in ra
   * đúng chữ "true" giữa đề bài. Đó là thứ người dùng thấy, và nó tệ hơn không có hình.
   *
   * Giờ: chuỗi thì vẽ, cờ thì đi tìm HTML thật trong BANK theo id; không tìm được nữa thì
   * nói thật là thiếu hình — nhưng chỉ khi đề bài thật sự có nhắc tới hình.
   */
  const FIG_MENTION = /hình vẽ|hình bên|hình dưới|hình sau|đồ thị|biểu đồ|bảng số|bảng sau|sơ đồ/i;

  function figureIsMarkup(v) {
    return typeof v === 'string' && v.trim() !== '' && v.trim() !== 'true' && v.trim() !== 'false';
  }

  /** Tìm HTML hình thật cho một câu: ưu tiên id, rồi tới đề bài giống nhau. */
  function lookupFigure(q) {
    const bank = (typeof window !== 'undefined' && Array.isArray(window.BANK)) ? window.BANK : [];
    if (!bank.length) return "";
    const byId = bank.find((b) => b && b.id === q.id && figureIsMarkup(b.figure));
    if (byId) return byId.figure;
    const key = String(q.stem || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key) return "";
    const byStem = bank.find((b) => b && figureIsMarkup(b.figure)
      && String(b.stem || '').replace(/\s+/g, ' ').trim().toLowerCase() === key);
    return byStem ? byStem.figure : "";
  }

  /** Đề bài có nhắc tới hình không? Chỉ khi có mới báo thiếu. */
  function stemNeedsFigure(q) {
    return FIG_MENTION.test(String(q.stem || ''));
  }

  /** Vẽ hình (hoặc báo thiếu) vào `host`. Một chỗ duy nhất cho cả ba màn. */
  function mountFigure(host, q) {
    let html = "";
    /* Bảng đã dựng lại tay cho những câu mà bản trích PDF làm phẳng mất bảng.
       Đặt trước mọi nguồn khác: đây là bản đã đối chiếu với đề gốc. */
    if (typeof window !== 'undefined' && window.TABLE_FIX && window.TABLE_FIX[q.id]) {
      const box = el('div', 'q-figure');
      box.innerHTML = window.TABLE_FIX[q.id];
      host.appendChild(box);
      return;
    }
    if (figureIsMarkup(q.figure)) html = q.figure;
    else if (q.figure === true) html = lookupFigure(q);
    if (html) {
      const fig = el('div', 'q-figure');
      fig.innerHTML = html;
      host.appendChild(fig);
      typeset(fig);
      return;
    }
    /* Bảng mất ô: nói rõ mất gì, thay vì để người học đoán. */
    if (typeof window !== 'undefined' && window.TABLE_NOTE && window.TABLE_NOTE[q.id]) {
      host.appendChild(el('p', 'tiny q-nofig', window.TABLE_NOTE[q.id]));
      return;
    }
    if (q.needsFigure || (q.figure === true && stemNeedsFigure(q))) {
      host.appendChild(el('p', 'tiny q-nofig',
        'Câu này cần hình nhưng nguồn chưa kèm được hình.'));
    }
  }

function renderQuestion(card, q) {
  const label = { mcq: 'Trắc nghiệm', true_false: 'Đúng / Sai', short_answer: 'Trả lời ngắn' }[q.type] || q.type;
  card.innerHTML = `
    <div class="q-top">
      <span class="badge acc">${esc(sname(q.subject))}</span>
      <span class="badge">${esc(label)}</span>
      ${q.topic ? `<span class="badge">${esc(String(q.topic).slice(0, 28))}</span>` : ''}
      <span class="q-timer" id="q-timer">0s</span>
    </div>`;

  const stem = el('div', 'stem');
  stem.textContent = q.stem;
  card.appendChild(stem);

  /* Hình của câu hỏi. Đặt trên các lựa chọn vì đề đọc theo thứ tự: đề → hình → đáp án.
     `figure` là HTML đã dựng sẵn từ bộ sinh ngân hàng: <svg> nhúng thẳng, hoặc <img>
     trỏ vào docs/fig/. */
  mountFigure(card, q);

  if (q.type === 'mcq') {
    const opts = el('div', 'opts');
    Object.keys(q.options || {}).sort().forEach((k) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
      const t = el('span', 'opt-txt');
      t.textContent = q.options[k];
      b.appendChild(t);
      b.addEventListener('click', () => answer(k));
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
        b.textContent = v === 'D' ? 'Đúng' : 'Sai';
        b.addEventListener('click', () => {
          marks[s.key] = v === 'D' ? 'Đ' : 'S';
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
    const goBtn = el('button', 'btn primary', 'Trả lời');
    goBtn.addEventListener('click', () => {
      const order = (q.statements || []).map((s) => marks[s.key] || '?');
      if (order.some((x) => x === '?')) { toast('Chọn đủ 4 mệnh đề', 'bad'); return; }
      answer(order.join(''));
    });
    act.appendChild(goBtn);
    card.appendChild(act);
  } else {
    const inp = el('input', 'short-in');
    inp.placeholder = 'Nhập đáp án…';
    inp.type = 'text';
    inp.inputMode = 'text';
    card.appendChild(inp);
    const act = el('div', 'q-actions');
    const goBtn = el('button', 'btn primary', 'Trả lời');
    goBtn.addEventListener('click', () => {
      if (!inp.value.trim()) { toast('Chưa nhập đáp án', 'bad'); return; }
      answer(inp.value.trim());
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') goBtn.click(); });
    act.appendChild(goBtn);
    card.appendChild(act);
  }

  typeset(card);

  clearInterval(window.__qt);
  window.__qt = setInterval(() => {
    const t = $('#q-timer');
    if (!t || State.answered) { clearInterval(window.__qt); return; }
    t.textContent = Math.round((Date.now() - State.started) / 1000) + 's';
  }, 500);
}

function answer(given) {
  if (State.answered || !State.question) return;
  if (typeof Accounts !== 'undefined' && Accounts.touch) Accounts.touch();
  State.answered = true;
  clearInterval(window.__qt);

  const q = State.question;
  const ok = Grade.check(q.type, q.answer, given);
  const card = $('#q-card');

  if (q.type === 'mcq') {
    $$('.opt', card).forEach((n) => {
      const k = $('.opt-key', n).textContent.trim();
      n.disabled = true;
      if (k === q.answer) n.classList.add('right');
      else if (k === given) n.classList.add('wrong');
    });
  }

  const fb = el('div', 'feedback ' + (ok ? 'ok' : 'bad'));
  fb.innerHTML = `<h4>${ok ? '✓ Chính xác' : '✕ Chưa đúng — đáp án ' + esc(q.answer)}</h4>`;
  if (q.formula) {
    const f = el('div', 'formula');
    f.textContent = q.formula;
    fb.appendChild(f);
  }
  if (q.explain) {
    const p = document.createElement('p');
    p.textContent = q.explain;
    fb.appendChild(p);
  }
  card.appendChild(fb);
  typeset(fb);

  const got = Progress.finishLesson(q.subject, q.topic, ok);
  /* Sổ câu sai: ghi khi sai, gỡ khi đã làm đúng lại. Không ghi gì cho câu làm đúng
     ngay lần đầu — sổ chỉ để dành cho câu còn yếu. */
  if (ok) Progress.clearWrong(q.id, q.subject, q.topic);
  else Progress.markWrong(q, q.subject, q.topic);
  if (got > 0) {
    toast('+' + got.toFixed(2) + ' điểm mastery · xong bài', 'ok');
    /* Đẩy lên máy chủ với id ổn định: cùng một bài luôn sinh cùng một id, nên gửi lại sau
       khi mất mạng không cộng hai lần. */
    ServerSync.push({
      id: 'lesson:' + q.subject + ':' + q.topic,
      kind: 'lesson',
      subject: q.subject,
      value: got,
    });
  }

  const act = el('div', 'q-actions');
  /* Đang ôn câu sai: nút kế tiếp phải lấy câu sai tiếp theo, không nhảy sang câu mới
     cùng bài — nếu không thì bấm "Câu khác" là thoát khỏi chế độ ôn mà không biết. */
  if (State.wrongMode) {
    const more = Progress.wrongList().filter((w) => w.subject === q.subject && w.id !== q.id);
    const nextWrong = el('button', 'btn primary',
      more.length ? `Câu sai tiếp (${more.length})` : 'Xong câu sai');
    nextWrong.addEventListener('click', () => {
      if (!more.length) {
        State.wrongMode = false;
        State.question = null;
        toast('Đã làm hết câu sai của môn này', 'ok');
        paint(false);
        return;
      }
      const bank = Data.bank();
      const byId = new Map(bank.map((x) => [x.id, x]));
      const nextQ = more.map((w) => byId.get(w.id)).find(Boolean);
      if (!nextQ) { State.wrongMode = false; State.question = null; paint(false); return; }
      State.question = nextQ;
      State.answered = false;
      State.started = Date.now();
      paint(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
    act.appendChild(nextWrong);

    const back = el('button', 'btn ghost', 'Thoát ôn câu sai');
    back.addEventListener('click', () => {
      State.wrongMode = false;
      State.question = null;
      paint(false);
    });
    act.appendChild(back);
    card.appendChild(act);
    paintPoints(fb);
    return;
  }

  const next = el('button', 'btn primary', 'Câu khác cùng bài');
  next.addEventListener('click', () => openLesson(q.subject, q.topic));
  const other = el('button', 'btn ghost', 'Bài khác');
  other.addEventListener('click', () => {
    State.question = null;
    paint(false);
  });
  act.appendChild(next);
  act.appendChild(other);
  card.appendChild(act);

  paintPoints(fb);
}

/* ─────────────────────────────────────────────── đề thi */

function renderExamStage(box, subj, stage) {
  if (State.exam) return renderExamPaper(box, subj);

  if (Nav.track === 'tn') return renderExamGenerator(box, subj, stage);

  /* HK2 và tổng hợp: chọn đề có sẵn */
  const listBox = el('div');
  listBox.innerHTML = '<div class="skel" style="height:120px"></div>';

  /* Học kỳ bằng nút, không dùng `select`: chỉ có hai ba lựa chọn, hiện hết thì nhanh hơn. */
  box.appendChild(el('div', 'pick-head', 'Học kỳ của đề'));
  const row = el('div', 'pick-row');
  let curTerm = '';

  const opts = [['', 'Tất cả']].concat(Object.entries(TERM));
  const btns = [];
  opts.forEach(([k, label]) => {
    const b = el('button', 'pick pick-sm' + (curTerm === k ? ' on' : ''), esc(label));
    b.addEventListener('click', () => {
      curTerm = k;
      btns.forEach((x) => x.classList.toggle('on', x === b));
      loadPapers(listBox, subj, stage, curTerm);
    });
    btns.push(b);
    row.appendChild(b);
  });
  box.appendChild(row);

  box.appendChild(listBox);
  loadPapers(listBox, subj, stage, '');
}

async function loadPapers(box, subj, stage, term) {
  box.innerHTML = '<div class="skel" style="height:120px"></div>';
  let papers;
  try {
    papers = await Data.loadPapers(subj);
  } catch (e) {
    box.innerHTML = `<div class="empty"><h3>Không tải được đề</h3><p>${esc(e.message)}</p></div>`;
    return;
  }

  let rows = papers.filter((p) => p.tier === stage);
  if (term) rows = rows.filter((p) => p.term === term);

  const st = Progress.state(subj);
  if (stage === 'advanced' && !st.advancedOpen) {
    box.innerHTML = `<div class="empty">
      <h3>Chưa mở đề nâng cao</h3>
      <p>Đạt 8,5/10 ở một đề cơ bản môn ${esc(sname(subj))} để mở.
        Hiện tại ${st.best.toFixed(2)}/10, còn thiếu ${st.need.toFixed(2)}.</p></div>`;
    return;
  }

  box.innerHTML = '';
  if (!rows.length) {
    box.appendChild(el('div', 'empty',
      `<h3>Không có ${stage === 'advanced' ? 'đề nâng cao' : 'đề cơ bản'} phù hợp</h3>
       <p>Thử bỏ bộ lọc học kỳ, hoặc chuyển sang phần Đề tốt nghiệp để tạo đề ngẫu nhiên.</p>`));
    return;
  }

  box.appendChild(el('p', 'tiny', rows.length + ' đề'));
  const grid = el('div', 'paper-grid');
  rows.slice(0, 60).forEach((p) => {
    const done = Progress.load().papers[p.id];
    const c = el('button', 'paper');
    c.innerHTML = `
      <div class="paper-top">
        <span class="subj-dot sm" style="background:${shue(p.subject)}22;color:${shue(p.subject)}">
          ${esc(sname(p.subject)[0])}</span>
        <span class="badge">${esc(TERM[p.term] || p.term)}</span>
        <span class="badge ${p.tier === 'advanced' ? 'acc' : ''}">
          ${p.tier === 'advanced' ? 'Nâng cao' : 'Cơ bản'}</span>
      </div>
      <h4>${esc(p.title)}</h4>
      <p class="tiny">${esc(p.author || p.topic || '')}</p>
      <div class="paper-foot">
        <span>${p.questions.length} câu</span>
        <span>${done ? 'đã làm · ' + done.score.toFixed(2) + '/10' : 'chưa làm'}</span>
      </div>`;
    c.addEventListener('click', () => startExam(p));
    grid.appendChild(c);
  });
  box.appendChild(grid);
}

/* ── tạo đề ngẫu nhiên cho phần Đề tốt nghiệp ────────────────── */

function renderExamGenerator(box, subj, stage) {
  const st = Progress.state(subj);

  if (stage === 'advanced' && !st.advancedOpen) {
    box.appendChild(el('div', 'empty',
      `<h3>Chưa mở đề nâng cao</h3>
       <p>Đạt 8,5/10 ở một đề cơ bản môn ${esc(sname(subj))} để mở.
         Hiện tại ${st.best.toFixed(2)}/10, còn thiếu ${st.need.toFixed(2)}.</p>`));
    return;
  }

  const bar = el('div', 'gen-bar');
  bar.innerHTML = `
    <span class="tiny" style="flex:1 1 100%">
      Đề sinh tự động: lấy câu từ ngân hàng, đảo vị trí đáp án mỗi lần tạo, nên hai lần
      làm cùng một đề sẽ khác thứ tự lựa chọn.
    </span>`;

  /* Số câu và đảo đáp án bằng nút — đồng bộ với ba tab còn lại. */
  const cRow = el('div', 'pick-row');
  cRow.style.margin = '10px 0 0';
  [10, 20, 30, 40].forEach((n) => {
    const b = el('button', 'pick pick-sm' + (State.genCount === n ? ' on' : ''), `${n} câu`);
    b.addEventListener('click', () => {
      State.genCount = n;
      $$('.pick', cRow).forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
    });
    cRow.appendChild(b);
  });
  bar.appendChild(cRow);

  const sRow = el('div', 'pick-row');
  sRow.style.margin = '8px 0 0';
  const shOn = State.genShuffle !== false;
  [['1', 'Đảo đáp án', shOn], ['0', 'Giữ nguyên', !shOn]].forEach(([v, label, on]) => {
    const b = el('button', 'pick pick-sm' + (on ? ' on' : ''), label);
    b.addEventListener('click', () => {
      State.genShuffle = v === '1';
      $$('.pick', sRow).forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
    });
    sRow.appendChild(b);
  });
  bar.appendChild(sRow);

  const goBtn = el('button', 'btn primary', 'Tạo đề');
  goBtn.style.marginTop = '10px';
  goBtn.addEventListener('click', () => generateExam(subj, stage));
  bar.appendChild(goBtn);
  box.appendChild(bar);

  const info = el('section', 'card');
  const pool = Data.bank().filter((q) => q.subject === subj);
  info.innerHTML = `<div class="card-h"><h3>Sẵn có</h3></div>
    <p class="tiny">${pool.length} câu môn ${esc(sname(subj))} trong ngân hàng.
      ${stage === 'advanced' ? 'Đề nâng cao ưu tiên câu đúng/sai và trả lời ngắn.'
        : 'Đề tổng hợp lấy đều các dạng.'}</p>`;
  box.appendChild(info);

  /* đề có sẵn cùng môn, để người học chuyển sang khi cần */
  const alt = el('section', 'card');
  alt.style.marginTop = '12px';
  alt.innerHTML = `<div class="card-h"><h3>Hoặc dùng đề có sẵn</h3></div>
    <p class="tiny">${esc(sname(subj))} có đề thật đã phân loại trong mục Ôn tập HK2 và Tổng hợp.</p>`;
  const btn = el('button', 'btn', 'Xem đề có sẵn');
  btn.addEventListener('click', () => go(Nav.track === 'hk2' ? 'hk2' : 'tonghop', subj, 'basic'));
  alt.appendChild(btn);
  box.appendChild(alt);
}

/**
 * Sinh đề ngẫu nhiên.
 *
 * Hai việc phải làm đúng:
 *   1. đảo vị trí đáp án — nếu không, học sinh nhớ "câu này B" chứ không nhớ kiến thức
 *   2. không lặp câu trong cùng một đề — một đề có hai câu giống nhau là lỗi rõ ràng
 */
function generateExam(subj, tier) {
  let pool = Data.bank().filter((q) => q.subject === subj);

  if (tier === 'advanced') {
    /* đề nâng cao: ưu tiên dạng khó, nhưng vẫn cần đủ mcq để không vỡ bố cục */
    const hard = pool.filter((q) => q.type !== 'mcq');
    const easy = pool.filter((q) => q.type === 'mcq');
    const want = State.genCount;
    const nHard = Math.min(hard.length, Math.round(want * 0.5));
    pool = pick(hard, nHard).concat(pick(easy, want - nHard));
  }

  if (pool.length < State.genCount) {
    toast(`Môn này chỉ có ${pool.length} câu, không đủ ${State.genCount}. Giảm số câu.`, 'bad');
    return;
  }

  const chosen = pick(pool, State.genCount);
  const questions = chosen.map((q) => prepareForExam(q, State.genShuffle));

  startExam({
    id: 'gen-' + subj + '-' + Date.now(),
    title: `Đề tạo tự động · ${sname(subj)} · ${questions.length} câu`,
    subject: subj,
    term: 'tn',
    tier,
    author: 'Tạo tự động',
    questions,
    generated: true,
  });
}

/** Chọn ngẫu nhiên n phần tử, không lặp. */
function pick(arr, n) {
  const copy = arr.slice();
  const out = [];
  while (out.length < n && copy.length) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  return out;
}

/**
 * Chuẩn bị một câu để đưa vào đề.
 *
 * Với trắc nghiệm: đảo thứ tự các lựa chọn và cập nhật đáp án theo vị trí mới. Đây là chỗ
 * dễ sai nhất — nếu chỉ đổi thứ tự mà không đổi `answer` thì đề chấm sai toàn bộ.
 */
function prepareForExam(q, shuffle) {
  const copy = JSON.parse(JSON.stringify(q));

  if (copy.type === 'mcq' && shuffle && copy.options) {
    const keys = Object.keys(copy.options).sort();
    const vals = keys.map((k) => copy.options[k]);
    const oldAnswerText = copy.options[copy.answer];

    /* Fisher-Yates trên mảng giá trị */
    for (let i = vals.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [vals[i], vals[j]] = [vals[j], vals[i]];
    }

    const options = {};
    keys.forEach((k, i) => { options[k] = vals[i]; });
    copy.options = options;

    /* đáp án mới là khoá có giá trị trùng với đáp án cũ */
    const newKey = keys.find((k) => options[k] === oldAnswerText);
    if (newKey) copy.answer = newKey;
  }

  return copy;
}

/* ── làm bài ─────────────────────────────────────────────────── */

function startExam(paper) {
  State.exam = { paper, answers: {}, started: Date.now() };
  Proctor.reset();
  paint(false);
}

function renderExamPaper(box, subj) {
  const { paper } = State.exam;
  const qs = paper.questions || [];

  const head = el('section', 'card paper-head');
  head.innerHTML = `
    <div class="card-h"><h3>${esc(paper.title)}</h3><span class="spacer"></span>
      <button class="btn sm" id="a4-btn">In đề A4</button>
      <span class="q-timer" id="exam-timer">0:00</span></div>
    <p class="tiny">${esc(sname(paper.subject))} · ${qs.length} câu
      ${paper.generated ? ' · tạo tự động' : ' · ' + esc(TERM[paper.term] || paper.term)}</p>`;
  box.appendChild(head);

  /* Nút in: dựng bản A4 vào vùng riêng ngoài `#view`, vì `#view` bị thay nội dung mỗi
     lần đổi tab và bị ẩn khi in. Vùng in nằm trực tiếp dưới `body`. */
  const a4Btn = head.querySelector('#a4-btn');
  if (a4Btn) {
    a4Btn.addEventListener('click', () => {
      if (typeof PaperA4 === 'undefined' || !PaperA4.ready()) {
        toast('Chưa có đề để in', 'bad');
        return;
      }
      let area = document.getElementById('paper-print-area');
      if (!area) {
        area = el('div');
        area.id = 'paper-print-area';
        document.body.appendChild(area);
      }
      area.innerHTML = PaperA4.render(paper, {
        subject: sname(paper.subject),
        title: paper.title,
      });
      PaperA4.print();
      toast('Đang mở hộp thoại in — chọn "Lưu thành PDF" nếu muốn giữ', 'ok');
    });
  }

  const body = el('div', 'paper-body');
  qs.forEach((q, i) => {
    const item = el('section', 'card pq');
    item.innerHTML = `<div class="pq-top"><span class="badge">Câu ${i + 1}</span>
      <span class="badge">${{ mcq: 'Trắc nghiệm', true_false: 'Đúng/Sai', short_answer: 'Ngắn' }[q.type] || q.type}</span></div>`;
    const stem = el('div', 'stem');
    stem.textContent = q.stem;
    item.appendChild(stem);

    /*
     * Hình của câu hỏi — Đấu trường cũng phải vẽ.
     *
     * Bản trước bỏ qua `q.figure` ở đây, nên một câu Toán có đồ thị hiện ra chỉ có đề bài:
     * "Cho hàm số có bảng xét dấu đạo hàm như hình bên" mà không có hình. Học sinh không
     * làm được, và tệ hơn là không biết mình đang thiếu gì.
     *
     * Dùng đúng cùng một khối `q-figure` như `renderQuestion` — một chỗ định nghĩa cách vẽ
     * hình, không có hai đường xử lý khác nhau cho cùng một việc.
     */
    mountFigure(item, q);

    if (q.type === 'mcq') {
      const opts = el('div', 'opts');
      Object.keys(q.options || {}).sort().forEach((k) => {
        const b = el('button', 'opt');
        b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
        const t = el('span', 'opt-txt');
        t.textContent = q.options[k];
        b.appendChild(t);
        b.addEventListener('click', () => {
          State.exam.answers[q.id] = k;
          $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
          b.classList.add('picked');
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
        const body2 = document.createElement('span');
        body2.textContent = s.text;
        t.appendChild(body2);
        row.appendChild(t);
        const tg = el('div', 'tf-toggle');
        ['D', 'S'].forEach((v) => {
          const b = el('button', 'tf-b');
          b.textContent = v === 'D' ? 'Đúng' : 'Sai';
          b.addEventListener('click', () => {
            marks[s.key] = v === 'D' ? 'Đ' : 'S';
            $$('.tf-b', tg).forEach((n) => n.classList.remove('on'));
            b.classList.add('on');
            State.exam.answers[q.id] = (q.statements || [])
              .map((x) => marks[x.key] || '?').join('');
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
      inp.type = 'text';
      inp.addEventListener('input', () => { State.exam.answers[q.id] = inp.value.trim(); });
      item.appendChild(inp);
    }
    body.appendChild(item);
    typeset(item);
  });
  box.appendChild(body);

  const foot = el('div', 'paper-submit');
  foot.innerHTML = '<span class="tiny">Nộp xong mới biết điểm. Điểm lưu trên máy này.</span>';
  /* Số câu đã trả lời, cạnh nút Nộp. Trước đây con số này chỉ hiện SAU khi nộp, nên
     trong lúc làm bài không biết mình đi được bao nhiêu câu. Đồng hồ 1 giây bên dưới
     cập nhật lại, không phải vẽ lại cả đề mỗi lần bấm đáp án. */
  foot.appendChild(el('span', 'submit-count', '0/' + qs.length + ' câu')).id = 'live-count';
  const back = el('button', 'btn ghost', 'Quay lại');
  back.addEventListener('click', () => { State.exam = null; paint(false); });
  const goBtn = el('button', 'btn primary', 'Nộp bài');
  goBtn.addEventListener('click', () => submitExam(goBtn));
  foot.appendChild(back);
  foot.appendChild(goBtn);
  box.appendChild(foot);

  clearInterval(window.__et);
  window.__et = setInterval(() => {
    const t = $('#exam-timer');
    if (!t) { clearInterval(window.__et); return; }
    t.textContent = fmtTime(Math.round((Date.now() - State.exam.started) / 1000));
    const lc = document.getElementById('live-count');
    if (lc && State.exam) {
      const ans = State.exam.answers || {};
      const done = qs.filter((q) => ans[q.id] && !String(ans[q.id]).includes('?')).length;
      lc.textContent = done + '/' + qs.length + ' câu';
    }
    /* Gia hạn phiên khi đang làm đề. Người học có thể ngồi nghĩ 10 phút một câu mà không
       bấm gì — đá ra giữa bài là mất cả lượt làm. Đồng hồ đã chạy mỗi giây nên không tốn
       thêm gì để gọi ở đây. */
    if (typeof Accounts !== 'undefined' && Accounts.touch) Accounts.touch();
  }, 1000);
}

function submitExam(btn) {
  const { paper, answers } = State.exam;
  const qs = paper.questions || [];

  const unanswered = qs.filter((q) => !answers[q.id] || String(answers[q.id]).includes('?')).length;
  if (unanswered > 0 && !confirm(`Còn ${unanswered} câu chưa trả lời. Vẫn nộp?`)) return;

  btn.disabled = true;
  clearInterval(window.__et);

  let score = 0, max = 0, correct = 0;
  const detail = [];
  for (const q of qs) {
    const w = q.type === 'true_false' ? 1 : q.type === 'short_answer' ? 0.75 : 0.5;
    max += w;
    const given = answers[q.id] || '';
    const ok = Grade.check(q.type, q.answer, given);
    if (ok) { score += w; correct += 1; }
    detail.push({ q, given, ok });
  }

  const raw = max > 0 ? (score / max) * 10 : 0;
  const ai = Proctor.flagged();
  const { outOf10, deducted } = Progress.recordPaper(
    paper.id, paper.subject, paper.tier, raw, ai,
  );
  const pct = Math.round(Math.max(0, Math.min(10, outOf10)) * 10);
  const got = Progress.finishPaper(paper.id, outOf10);
  const st = Progress.state(paper.subject);

  /* điểm vinh danh / mastery: cùng tỉ lệ % của 10đ (vd 6,5/10 → +0,65) */
  if (got > 0) Progress.addBoardPoints(paper.subject, outOf10);

  /* Một đề chỉ được tính một lần lên bảng của máy chủ, dù làm lại bao nhiêu lượt: id gắn
     với `paper.id`, không với lượt làm. Làm lại để lấy điểm cao hơn là chuyện bình thường;
     cày điểm bằng cách làm đi làm lại một đề thì không. */
  if (got > 0) {
    ServerSync.push({
      id: 'paper:' + paper.id,
      kind: 'paper',
      subject: paper.subject,
      value: got,
    }, { best: st.best });
  } else {
    /* Vẫn cập nhật mốc điểm cao nhất môn nếu học sinh làm lại để mở đề nâng cao. */
    ServerSync.push({
      id: 'paper:' + paper.id,
      kind: 'paper',
      subject: paper.subject,
      value: 0,
    }, { best: st.best });
  }

  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả</h2>'));

  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${outOf10.toFixed(2)}<span>/10</span></div>
    <div class="result-meta">
      <p><b>${correct}/${qs.length}</b> câu đúng (${pct}% của 10đ)</p>
      ${ai ? `<p class="tiny" style="color:var(--bad)">Trừ 40% do tín hiệu AI:
        ${esc(Proctor.reason() || 'bị đánh dấu')} · mất ${deducted.toFixed(2)} điểm</p>` : ''}
      ${got > 0 ? `<p class="tiny" style="color:var(--ok)">+${got.toFixed(2)} điểm mastery (${pct}% của 10đ)</p>`
        : '<p class="tiny">Đề này đã tính mastery trước đó</p>'}
      <p class="tiny">Cao nhất môn này trên đề cơ bản: ${st.best.toFixed(2)}/10
        ${st.advancedOpen ? '· đề nâng cao đã mở' : '· còn thiếu ' + st.need.toFixed(2)}</p>
    </div>`;
  root.appendChild(head);

  const list = el('div', 'grid');
  list.style.marginTop = '12px';
  detail.slice(0, 80).forEach((d, i) => {
    const row = el('div', 'card res-row ' + (d.ok ? 'ok' : 'bad'));
    row.innerHTML = `
      <div class="res-top"><span class="badge">Câu ${i + 1}</span>
        <span class="badge ${d.ok ? 'ok' : 'bad'}">${d.ok ? 'Đúng' : 'Sai'}</span></div>
      <p class="tiny">Bạn trả lời: <b>${esc(d.given || '(bỏ trống)')}</b>
        · Đáp án: <b>${esc(d.q.answer)}</b></p>`;
    /* Lời giải sau khi nộp. Trước đây màn kết quả chỉ nói đúng/sai và đáp án — học sinh
       biết mình sai mà không biết vì sao, và đó là lý do rời web sang chỗ có thầy chữa.
       Mọi câu trong ngân hàng đều có `explain`, nên chỗ này chỉ là chưa hiển thị.
       Đóng sẵn, bấm mới mở: mở hết 80 câu một lúc thì trang kết quả dài vô tận và
       đọc lời giải của câu 1 khó hơn. */
    if (d.q.explain) {
      const det = el('details', 'res-explain');
      det.innerHTML = `<summary>Lời giải</summary>`;
      const body = document.createElement('p');
      body.textContent = d.q.explain;
      det.appendChild(body);
      if (d.q.formula) {
        const f = el('div', 'formula');
        f.textContent = d.q.formula;
        det.appendChild(f);
      }
      row.appendChild(det);
      typeset(det);
    }
    list.appendChild(row);
  });
  root.appendChild(list);

  const act = el('div', 'paper-submit');
  /* Số câu đã trả lời, đứng trước nút Nộp. Trên điện thoại thanh này chỉ cao 56px nên
     chỉ đủ chỗ cho một con số — và đây là con số duy nhất học sinh cần trước khi bấm. */
  const answered = qs.filter((q) => answers[q.id] && !String(answers[q.id]).includes('?')).length;
  act.appendChild(el('span', 'submit-count', answered + '/' + qs.length + ' câu'));
  const again = el('button', 'btn primary', 'Đề khác');
  again.addEventListener('click', () => { State.exam = null; paint(false); });
  const board = el('button', 'btn', 'Bảng vinh danh');
  board.addEventListener('click', () => { State.exam = null; goTab('board'); });
  act.appendChild(again);
  act.appendChild(board);
  root.appendChild(act);

  /* `head` là khối vừa hiện điểm — dùng nó làm mốc cho số bay lên, thay vì biến `fb`
     không tồn tại ở scope này. */
  paintPoints(head);
}

/* ─────────────────────────────────────────────── bảng vinh danh */

function renderBoard(root) {
  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  const myClass = me ? Accounts.classOf(me) : null;

  root.appendChild(el('div', 'sect-title board-title',
    '<h2>Bảng vinh danh</h2><span class="sub">xếp theo điểm tích luỹ</span>'));

  /* Offline không có nghĩa là không có gì để xem. Bảng lần đọc được gần nhất vẫn nằm trong
     localStorage — hiện nó kèm nhãn thời gian, thay vì một khung trống. Người học cần thấy
     mình đứng đâu, kể cả khi máy chủ đang ngủ. */
  const offline = typeof Accounts === 'undefined' || Accounts.offline;
  if (offline) {
    root.appendChild(el('div', 'board-offline',
      '<b>Đang dùng bản lưu trên máy</b>' +
      '<span>Máy chủ chưa trả lời — điểm vẫn được giữ và sẽ gửi lên khi có mạng.</span>'));
  }

  const tabs = [];
  if (myClass) tabs.push(['class', 'Lớp ' + myClass.name]);
  tabs.push(['all', 'Toàn bộ']);

  const seg = el('div', 'seg board-seg');
  const box = el('div', 'board-wrap');
  let current = tabs[0][0];

  /* Số chạy lên. Không chạy khi người dùng đã tắt hiệu ứng chuyển động — một con số tự nhảy
     là thứ khó chịu nhất trong trường hợp đó, còn số đứng yên thì vẫn đọc được. */
  const countUp = (node, to) => {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !isFinite(to)) { node.textContent = Number(to || 0).toFixed(2); return; }
    const t0 = performance.now(), dur = 900;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      node.textContent = (to * e).toFixed(2);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const paintRows = async () => {
    box.innerHTML = '';
    box.appendChild(el('div', 'board-loading',
      '<span class="skel"></span><span class="skel"></span><span class="skel"></span>'));

    const cacheKey = 'hcung.board.' + current;
    let rows = current === 'class'
      ? await Accounts.boardOfClass(me ? me.cls : '')
      : await Accounts.boardAll();

    /* Render ngủ sau 15 phút, và mỗi lần ngủ thì bảng về rỗng — người học mở tab Vinh danh
     * thấy trống, tưởng không ai có điểm. Đệm bảng lần đọc được gần nhất vào localStorage
     * và dùng nó khi máy chủ không trả lời; nhãn dưới bảng nói rõ số liệu này cũ từ lúc nào. */
    let stale = null;
    if (!rows.length) {
      try {
        const raw = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (raw && Array.isArray(raw.rows) && raw.rows.length) {
          rows = raw.rows;
          stale = raw.at || '';
        }
      } catch { /* bộ nhớ đệm hỏng: coi như chưa từng có */ }
    } else {
      try {
        localStorage.setItem(cacheKey,
          JSON.stringify({ at: new Date().toISOString(), rows }));
      } catch { /* trình duyệt chặn ghi: bảng vẫn hiện, chỉ không đệm được */ }
    }

    box.innerHTML = '';

    if (!rows.length) {
      /* Không có mạng thì vẫn dựng được bảng: tài khoản lưu trên máy này có `points` và
       * `best`, và `Progress` có điểm offline. Đây là dữ liệu thật, không phải số bịa —
       * chỉ là nó chỉ biết những người đã từng đăng nhập trên chính máy này.
       *
       * Bục trống là thứ tệ nhất trong ba lựa chọn: người học mở tab Vinh danh và không
       * thấy gì. Một bảng một người, ghi rõ "chỉ dữ liệu máy này", vẫn nói được điều gì đó.
       */
      const localRows = [];
      try {
        const db = Accounts.db();
        Object.entries(db.users || {}).forEach(([u, rec]) => {
          const disp = rec.display || u;
          localRows.push({
            username: u, display: disp, cls: rec.cls || '',
            points: Number(rec.points) || 0,
            best: Number(rec.best) || 0,
            lessons: Number(rec.lessons) || 0,
            rank: 0,
          });
        });
      } catch { /* không đọc được sổ tài khoản máy: để trống */ }

      /* Điểm offline của chính máy này cũng là điểm thật — cộng vào người đang đăng nhập,
         nếu có. `Progress` giữ phần chưa gửi lên máy chủ. */
      const localPts = Progress.state('').points;
      if (me) {
        const mine = localRows.find((r) => r.username === me.username);
        if (mine) mine.points += localPts;
        else localRows.push({ username: me.username, display: me.display || me.username,
          cls: me.cls || '', points: localPts, best: 0, lessons: 0, rank: 0 });
      }

      if (!localRows.length) {
        box.appendChild(el('div', 'empty',
          '<h3>Chưa đọc được bảng</h3><p>Máy chủ đang khởi động lại, và máy này chưa có tài khoản nào được lưu. ' +
          'Điểm của em vẫn được giữ.</p>'));
        return;
      }

      localRows.sort((a, b) => b.points - a.points);
      localRows.forEach((r, i) => { r.rank = i + 1; });
      rows = localRows;
      stale = 'local';
    }

    const bestPts = Math.max(1e-6, ...rows.map((r) => Number(r.points) || 0));
    const sumPts = rows.reduce((s, r) => s + (Number(r.points) || 0), 0);

    /* dòng số liệu: đếm được, không phải lời khen */
    const stat = el('div', 'board-stat');
    stat.innerHTML =
      `<span><b>${rows.length}</b> người</span>` +
      `<span><b>${sumPts.toFixed(2)}</b> điểm tổng</span>` +
      `<span><b>${(Number(rows[0].points) || 0).toFixed(2)}</b> dẫn đầu</span>`;
    box.appendChild(stat);

    /* ── bục vinh danh: nhất ở giữa, nhì bên trái, ba bên phải ──
     * Thứ tự DOM là [nhì, nhất, ba] để mắt đọc từ trái sang và dừng lại ở người cao nhất.
     * Bục có chiều cao khác nhau — đó là thứ duy nhất nói "hạng" mà không cần đọc số.
     */
    const top3 = rows.slice(0, 3);
    const podium = el('div', 'podium');
    const SLOT = [1, 0, 2];
    SLOT.forEach((idx, slot) => {
      const r = top3[idx];
      const place = idx + 1;
      if (!r) {
        const ghost = el('div', 'pod pod-' + place + ' pod-empty');
        ghost.style.setProperty('--slot', slot);
        ghost.innerHTML = '<div class="pod-card"><div class="pod-av"><span>?</span></div>' +
          '<div class="pod-name">chưa có ai</div></div><div class="pod-base"></div>';
        podium.appendChild(ghost);
        return;
      }
      const mine = me && r.username === me.username;
      const pod = el('div', 'pod pod-' + place + (mine ? ' me' : ''));
      pod.style.setProperty('--slot', slot);
      pod.innerHTML = `
        ${place === 1 ? '<div class="pod-crown">👑</div>' : ''}
        <div class="pod-sparks"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="pod-card">
          <div class="pod-av">
            <span>${esc((r.display || '?').charAt(0).toUpperCase())}</span>
            <em class="pod-medal">${place}</em>
          </div>
          <div class="pod-name">${esc(r.display)}${mine ? '<i class="pod-you">bạn</i>' : ''}</div>
          <div class="pod-meta">${r.lessons ? r.lessons + ' bài · ' : ''}${((r.best || 0)).toFixed(2)}/10</div>
          <div class="pod-pts"><b>0.00</b><i>điểm</i></div>
        </div>
        <div class="pod-base">
          <span class="pod-rank">${r.rank || place}</span>
          <span class="pod-shine"></span>
        </div>`;
      podium.appendChild(pod);
    });
    box.appendChild(podium);

    /* đếm điểm sau khi đã vào DOM — phần tử phải còn sống thì requestAnimationFrame mới chạy */
    const ptNodes = $$('.pod-pts b', podium);
    ptNodes.forEach((b, i) => {
      const r = top3[SLOT[i]];
      if (r) countUp(b, Number(r.points) || 0);
    });

    /* ── từ hạng 4 trở xuống ── */
    const rest = rows.slice(3);
    if (rest.length) {
      const list = el('div', 'board');
      rest.forEach((r, i) => {
        const mine = me && r.username === me.username ? ' me' : '';
        const row = el('div', 'row' + mine);
        row.style.setProperty('--i', i);
        /* Thanh tỷ lệ dùng căn bậc hai, không tuyến tính. Dữ liệu thật của lớp lệch rất mạnh:
           người dẫn đầu 8.50, phần còn lại 0.00-0.36 — tuyến tính thì mọi thanh đều 2% và
           không phân biệt được ai hơn ai. Căn hai nén khoảng cách lại để thứ tự vẫn đọc được.
           Con số điểm thật vẫn in nguyên bên cạnh, nên thanh không nói dối về độ lớn. */
        row.style.setProperty('--p',
          Math.max(3, Math.sqrt((Number(r.points) || 0) / bestPts) * 100).toFixed(1) + '%');
        row.innerHTML = `
          <span class="row-rank">${r.rank || i + 4}</span>
          <span class="row-av">${esc((r.display || '?').charAt(0).toUpperCase())}</span>
          <span class="row-name">${esc(r.display)}${mine ? '<i class="row-you">bạn</i>' : ''}</span>
          <span class="row-meta">${r.lessons ? r.lessons + ' bài · ' : ''}${((r.best || 0)).toFixed(2)}/10</span>
          <span class="row-pts">${(Number(r.points) || 0).toFixed(2)}</span>
          <span class="row-bar"></span>`;
        list.appendChild(row);
      });
      box.appendChild(list);
    }

    if (!me) {
      box.appendChild(el('p', 'tiny',
        'Chưa đăng nhập. Đăng nhập để thấy thứ hạng của em và để lượt làm bài được tính.'));
    }
    if (stale) {
      const local = stale === 'local';
      const when = local ? null : new Date(stale);
      const label = (when && !isNaN(when))
        ? when.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '';
      box.appendChild(el('p', 'tiny board-stale',
        local
          ? 'Bảng dựng từ tài khoản lưu trên máy này — máy chủ chưa trả lời nên chưa gộp được cả lớp.'
          : `Bảng đang hiện bản lưu lúc ${label} — máy chủ chưa trả lời.`));
    }
  };

  tabs.forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (id === current ? ' active' : ''), label);
    b.addEventListener('click', () => {
      current = id;
      $$('.seg-b', seg).forEach((x) => x.classList.toggle('active', x === b));
      paintRows();
    });
    seg.appendChild(b);
  });
  if (tabs.length > 1) root.appendChild(seg);
  root.appendChild(box);
  paintRows();
}

/* ─────────────────────────────────────────────── đấu trường */

function renderArena(root) {
  if (State.sprint) return renderSprint(root);

  root.appendChild(el('div', 'sect-title',
    '<h2>Đấu trường</h2><span class="sub">10 câu · 4 phút · kỷ lục lưu trên máy</span>'));

  /* Môn của lượt đấu bằng nút — đồng bộ toàn web. */
  root.appendChild(el('div', 'pick-head', 'Môn'));
  const row = el('div', 'pick-row');
  let cur = State.arenaSubject || 'toan';
  const subs = ['hoa', 'sinh', 'toan', 'vatly'];

  const btns = [];
  subs.forEach((s) => {
    const b = el('button', 'pick' + (cur === s ? ' on' : ''));
    b.innerHTML = `<b>${esc(sname(s))}</b><span>${Data.bank().filter((q) => q.subject === s).length} câu</span>`;
    b.addEventListener('click', () => {
      cur = s;
      State.arenaSubject = s;
      btns.forEach((x) => x.classList.toggle('on', x === b));
    });
    btns.push(b);
    row.appendChild(b);
  });
  root.appendChild(row);

  const act = el('div', 'q-actions');
  const goBtn = el('button', 'btn primary', 'Bắt đầu');
  goBtn.style.marginTop = '12px';
  goBtn.addEventListener('click', () => startSprint(cur));
  act.appendChild(goBtn);
  root.appendChild(act);

  const hist = Progress.load().sprints || [];
  const box = el('div', 'board');
  if (!hist.length) {
    box.innerHTML = '<div class="row"><span class="row-name tiny">Chưa có lượt nào.</span></div>';
  } else {
    hist.slice().reverse().slice(0, 12).forEach((h, i) => {
      const row = el('div', 'row');
      row.innerHTML = `<span class="row-rank">${i + 1}</span>
        <span class="row-av">${esc(sname(h.subject)[0])}</span>
        <span class="row-name">${esc(sname(h.subject))}</span>
        <span class="row-meta">${h.correct}/${h.total} · ${fmtTime(h.elapsed)}</span>
        <span class="row-pts">${h.score}</span>`;
      box.appendChild(row);
    });
  }
  root.appendChild(box);
}

function startSprint(subject) {
  const pool = Data.bank().filter((q) => q.subject === subject && q.type !== 'true_false');
  if (pool.length < 10) { toast('Môn này chưa đủ câu', 'bad'); return; }

  State.sprint = { subject, questions: pick(pool, 10).map((q) => prepareForExam(q, true)), seconds: 250 };
  State.sprintAnswers = {};
  State.sprintStarted = Date.now();
  Proctor.reset();
  paint(false);
}

function renderSprint(root) {
  const s = State.sprint;
  const head = el('section', 'card paper-head');
  head.innerHTML = `<div class="card-h"><h3>Đang thi đấu · ${esc(sname(s.subject))}</h3>
    <span class="spacer"></span><span class="q-timer" id="sprint-timer">4:10</span></div>`;
  root.appendChild(head);

  const body = el('div', 'paper-body');
  s.questions.forEach((q, i) => {
    const item = el('section', 'card pq');
    item.innerHTML = `<div class="pq-top"><span class="badge">Câu ${i + 1}</span></div>`;
    const stem = el('div', 'stem');
    stem.textContent = q.stem;
    item.appendChild(stem);

    /*
     * Hình của câu hỏi — Đấu trường cũng phải vẽ.
     *
     * Bản trước bỏ qua `q.figure` ở đây, nên một câu Toán có đồ thị hiện ra chỉ có đề bài:
     * "Cho hàm số có bảng xét dấu đạo hàm như hình bên" mà không có hình. Học sinh không
     * làm được, và tệ hơn là không biết mình đang thiếu gì.
     *
     * Dùng đúng cùng một khối `q-figure` như `renderQuestion` — một chỗ định nghĩa cách vẽ
     * hình, không có hai đường xử lý khác nhau cho cùng một việc.
     */
    mountFigure(item, q);

    if (q.type === 'mcq') {
      const opts = el('div', 'opts');
      Object.keys(q.options || {}).sort().forEach((k) => {
        const b = el('button', 'opt');
        b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
        const t = el('span', 'opt-txt');
        t.textContent = q.options[k];
        b.appendChild(t);
        b.addEventListener('click', () => {
          State.sprintAnswers[q.id] = k;
          $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
          b.classList.add('picked');
        });
        opts.appendChild(b);
      });
      item.appendChild(opts);
    } else {
      const inp = el('input', 'short-in');
      inp.placeholder = 'Nhập đáp án…';
      inp.type = 'text';
      inp.addEventListener('input', () => { State.sprintAnswers[q.id] = inp.value.trim(); });
      item.appendChild(inp);
    }
    body.appendChild(item);
    typeset(item);
  });
  root.appendChild(body);

  const foot = el('div', 'paper-submit');
  const stop = el('button', 'btn ghost', 'Bỏ lượt');
  stop.addEventListener('click', () => { clearInterval(window.__st); State.sprint = null; paint(false); });
  const goBtn = el('button', 'btn primary', 'Nộp lượt');
  goBtn.addEventListener('click', finishSprint);
  foot.appendChild(stop);
  foot.appendChild(goBtn);
  root.appendChild(foot);

  clearInterval(window.__st);
  window.__st = setInterval(() => {
    const left = s.seconds - Math.round((Date.now() - State.sprintStarted) / 1000);
    const t = $('#sprint-timer');
    if (t) t.textContent = fmtTime(Math.max(0, left));
    if (left <= 0) { clearInterval(window.__st); finishSprint(); }
  }, 500);
}

function finishSprint() {
  if (!State.sprint) return;
  clearInterval(window.__st);
  const s = State.sprint;
  const elapsed = Math.min(s.seconds, Math.round((Date.now() - State.sprintStarted) / 1000));

  let correct = 0, wrong = 0, weighted = 0, earned = 0;
  for (const q of s.questions) {
    const w = q.type === 'short_answer' ? 0.75 : 0.5;
    weighted += w;
    const ok = Grade.check(q.type, q.answer, State.sprintAnswers[q.id] || '');
    if (ok) { correct += 1; earned += w; } else { wrong += 1; }
  }

  const base = weighted > 0 ? (earned / weighted) * 100 : 0;
  const speed = Math.max(0, Math.min(20, 20 * (1 - elapsed / s.seconds)));
  const score = Math.max(0, Math.min(120, Math.round(base + speed - 5 * wrong)));

  const p = Progress.load();
  p.sprints = p.sprints || [];
  p.sprints.push({ subject: s.subject, score, correct, total: s.questions.length,
    elapsed, at: new Date().toISOString() });
  Progress.save();

  State.sprint = null;
  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả lượt đấu</h2>'));
  const head = el('section', 'card result-head');
  head.innerHTML = `<div class="result-score">${score}<span>đ</span></div>
    <div class="result-meta">
      <p><b>${correct}/${s.questions.length}</b> câu đúng · ${fmtTime(elapsed)}</p>
      <p class="tiny">${typeof Accounts !== 'undefined' && !Accounts.offline
        ? 'Đã gửi điểm lần đấu lên máy chủ.' : 'Lưu trên máy này, không gửi đi đâu.'}</p>
    </div>`;
  root.appendChild(head);

  /* điểm mastery cho lượt đấu: tỉ lệ làm đúng trên thang 10 (% của 10đ → +mastery) */
  const outOf10 = weighted > 0 ? (earned / weighted) * 10 : 0;
  const pct = Math.round(Math.max(0, Math.min(10, outOf10)) * 10);
  const gain = Progress.finishSprint(outOf10);
  if (gain > 0) {
    Progress.addBoardPoints(s.subject, outOf10);
    root.appendChild(el('p', 'tiny', `+${gain.toFixed(2)} điểm mastery (${pct}% của 10đ)`));
  }

  /* Lượt đấu cũng được tính, nhưng id có `at` nên mỗi lượt là một sự kiện riêng — cày
     đấu trường vẫn cộng điểm, đó là thiết kế của đấu trường, không phải lỗi. */
  if (gain > 0) {
    ServerSync.push({
      id: 'sprint:' + s.subject + ':' + (p.sprints[p.sprints.length - 1].at || Date.now()),
      kind: 'sprint',
      subject: s.subject,
      value: gain,
    });
  }

  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Xem bảng');
  again.addEventListener('click', () => paint(false));
  act.appendChild(again);
  root.appendChild(act);
}

/* ─────────────────────────────────────────────── Tiếng Anh */

const enState = { tab: 'vocab', level: '', bucket: '', topic: '', page: 0, quiz: null, quizLevel: '', picked: null, gram: null, gramGroup: '' };

/*
 * Tiếng Anh — bốn tầng lựa chọn, không dùng `select`.
 *
 * ## Vì sao bỏ danh sách kéo
 *
 * Người dùng phải mở một hộp, đọc năm dòng, chọn một dòng, rồi hộp đóng lại. Trên điện
 * thoại việc đó nặng hơn nhiều so với nhìn thấy cả năm lựa chọn và chạm một cái. Và một
 * danh sách kéo giấu mất thứ tự tăng dần của trình độ — thứ mà người học cần thấy để biết
 * mình đang ở đâu.
 *
 * ## Bốn tầng
 *
 *   trình độ   A2 / B1 / B2 / C1 / C2 — mỗi ô có số từ và thanh tiến độ
 *   mục         Cơ bản / Nâng cao / Tiếng thông dụng / Bản ngữ / Hay gặp trong thi
 *   chủ đề      education / society / travel…
 *   danh sách   thẻ từ, có phân trang
 *
 * Tầng "mục" là cách gom theo **độ khó thực dụng**, không phải theo CEFR thuần: người ôn
 * thi cần "hay gặp trong tốt nghiệp" hơn là "B2".
 */

const EN_BUCKETS = [
  { id: 'co-ban', name: 'Cơ bản', levels: ['A2'], tone: '#4ade80',
    desc: 'Nền tảng: từ thông dụng nhất, dùng được ngay trong câu đơn giản.' },
  { id: 'nang-cao', name: 'Nâng cao', levels: ['C1', 'C2'], tone: '#a78bfa',
    desc: 'Từ học thuật và ít gặp: đọc hiểu văn bản dài, viết luận.' },
  { id: 'thong-dung', name: 'Tiếng thông dụng', levels: ['B1', 'B2'], tone: '#60a5fa',
    desc: 'Giao tiếp hằng ngày và công việc: phần lớn đề thi nằm ở đây.' },
  { id: 'ban-ngu', name: 'Bản ngữ', levels: ['C1', 'C2'], tone: '#f472b6',
    desc: 'Cách người bản ngữ thật sự dùng: collocation, thành ngữ, sắc thái.' },
  { id: 'thi', name: 'Hay gặp trong thi', levels: [], tone: '#ffb454',
    desc: 'Từ xuất hiện nhiều trong đề tốt nghiệp và đề cuối kỳ.' },
];

function enBucket(id) {
  return EN_BUCKETS.find((b) => b.id === id) || null;
}

/**
 * Lọc từ vựng theo trình độ + mục + chủ đề.
 *
 * Mục "Hay gặp trong thi" không lọc theo CEFR mà theo **tần suất trong đề**: từ nào có
 * collocation (cụm đi kèm) và nằm trong chủ đề hay ra đề thì được ưu tiên. Đó là cách gần
 * đúng nhất khi ngân hàng không có nhãn "tần suất thi" riêng.
 */
function enFilter({ level = '', bucket = '', topic = '' } = {}) {
  let rows = Data.vocab();
  const b = enBucket(bucket);

  if (level) rows = rows.filter((w) => w.level === level);
  if (topic) rows = rows.filter((w) => w.topic === topic);

  if (b) {
    if (b.id === 'thi') {
      /* Chủ đề hay ra đề + có collocation = từ đáng học cho kỳ thi. */
      const hot = new Set(['education', 'society', 'environment', 'technology', 'work']);
      rows = rows
        .filter((w) => hot.has(w.topic) && (w.collocations || []).length > 0)
        .sort((a, b2) => (b2.collocations || []).length - (a.collocations || []).length);
    } else {
      rows = rows.filter((w) => b.levels.includes(w.level));
    }
  }

  return rows;
}

/** Đếm từ theo từng mục, để hiện số trên nút. */
function enBucketCounts() {
  const out = {};
  EN_BUCKETS.forEach((b) => { out[b.id] = enFilter({ bucket: b.id }).length; });
  return out;
}

function renderEnglish(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiếng Anh</h2><span class="sub">1.969 từ A2–C2 · 806 câu ngữ pháp</span>'));

  const seg = el('div', 'seg');
  [['vocab', 'Từ vựng'], ['quiz', 'Kiểm tra từ'], ['grammar', 'Ngữ pháp']].forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (enState.tab === id ? ' active' : ''), label);
    b.addEventListener('click', () => { enState.tab = id; paint(false); });
    seg.appendChild(b);
  });
  root.appendChild(seg);

  if (enState.tab === 'vocab') return enVocab(root);
  if (enState.tab === 'quiz') return enQuiz(root);
  return enGrammar(root);
}

function enVocab(root) {
  const all = Data.vocab();
  const counts = enBucketCounts();

  /* ── tầng 1: trình độ ── */
  root.appendChild(el('div', 'pick-head', 'Trình độ'));
  const lvRow = el('div', 'pick-row');

  const lvCount = {};
  all.forEach((w) => { lvCount[w.level] = (lvCount[w.level] || 0) + 1; });
  const levels = [['', 'Tất cả', all.length], ...['A2', 'B1', 'B2', 'C1', 'C2']
    .map((x) => [x, x, lvCount[x] || 0])];

  levels.forEach(([val, label, n]) => {
    const b = el('button', 'pick' + (enState.level === val ? ' on' : ''));
    b.innerHTML = `<b>${esc(label)}</b><span>${n} từ</span>`;
    b.addEventListener('click', () => {
      enState.level = val;
      enState.page = 0;
      paint(false);
    });
    lvRow.appendChild(b);
  });
  root.appendChild(lvRow);

  /* ── tầng 2: mục — chỉ hiện khi đã chọn một trình độ ── */
  if (enState.level) {
    root.appendChild(el('div', 'pick-head', 'Mục trong ' + enState.level));
    const bkRow = el('div', 'pick-row');

    EN_BUCKETS.forEach((bk) => {
      const n = enFilter({ level: enState.level, bucket: bk.id }).length;
      const on = enState.bucket === bk.id;
      const b = el('button', 'pick pick-lg' + (on ? ' on' : '') + (n === 0 ? ' dead' : ''));
      b.style.setProperty('--tone', bk.tone);
      b.innerHTML = `<b>${esc(bk.name)}</b><span>${n} từ</span>`;
      /*
       * Nút rỗng vẫn hiện nhưng bị khoá, kèm lời giải thích trong `title`.
       *
       * Ẩn hẳn thì gọn hơn, nhưng người học sẽ không biết mục đó tồn tại — và khi chuyển
       * sang trình độ khác họ không hiểu vì sao có thêm ba nút. Hiện đủ năm, khoá ba, đọc
       * được lý do, là cách nói thật mà vẫn giữ hình dạng ổn định.
       */
      b.title = n === 0
        ? bk.name + ': không có từ nào ở trình độ ' + enState.level +
          '. Mục này gom từ ' + (bk.levels.join(', ') || 'trình độ khác') + '.'
        : bk.desc;
      b.disabled = n === 0;
      b.addEventListener('click', () => {
        enState.bucket = on ? '' : bk.id;
        enState.page = 0;
        paint(false);
      });
      bkRow.appendChild(b);
    });

    /* nút bỏ lọc mục, để quay lại xem cả trình độ */
    const clr = el('button', 'pick pick-sm' + (enState.bucket ? '' : ' on'), 'Mọi mục');
    clr.addEventListener('click', () => { enState.bucket = ''; enState.page = 0; paint(false); });
    bkRow.appendChild(clr);

    root.appendChild(bkRow);

    const desc = enBucket(enState.bucket);
    if (desc) {
      const note = el('p', 'tiny');
      note.style.cssText = 'margin:-4px 0 12px;color:var(--txt-3)';
      note.textContent = desc.desc;
      root.appendChild(note);
    }
  }

  /* ── tầng 3: chủ đề ── */
  root.appendChild(el('div', 'pick-head', 'Chủ đề'));
  const tpRow = el('div', 'pick-row');

  const tCount = {};
  enFilter({ level: enState.level, bucket: enState.bucket })
    .forEach((w) => { tCount[w.topic] = (tCount[w.topic] || 0) + 1; });
  const topics = [...new Set(all.map((w) => w.topic))].sort();

  const allBtn = el('button', 'pick pick-sm' + (enState.topic ? '' : ' on'), 'Tất cả');
  allBtn.addEventListener('click', () => { enState.topic = ''; enState.page = 0; paint(false); });
  tpRow.appendChild(allBtn);

  topics.forEach((x) => {
    const n = tCount[x] || 0;
    const b = el('button', 'pick pick-sm' + (enState.topic === x ? ' on' : '') + (n === 0 ? ' dead' : ''));
    b.innerHTML = `${esc(enLabel(x))}<span>${n}</span>`;
    b.disabled = n === 0;
    b.addEventListener('click', () => { enState.topic = x; enState.page = 0; paint(false); });
    tpRow.appendChild(b);
  });
  root.appendChild(tpRow);

  /* ── tầng 4: danh sách ── */
  const rows = enFilter(enState);
  const per = 40;
  const total = rows.length;
  const maxPage = Math.max(0, Math.ceil(total / per) - 1);
  if (enState.page > maxPage) enState.page = maxPage;
  const page = rows.slice(enState.page * per, (enState.page + 1) * per);

  const head = el('div', 'sect-title list-head');
  head.style.marginTop = '18px';
  head.innerHTML = `<h2>${total} từ</h2>
    <span class="sub">${enState.page + 1} / ${maxPage + 1}</span>`;
  root.appendChild(head);

  if (!total) {
    root.appendChild(el('div', 'empty',
      '<h3>Không có từ nào khớp</h3><p>Thử bỏ một bộ lọc — mục và chủ đề cộng lại có thể rỗng.</p>'));
    return;
  }

  const grid = el('div', 'vocab-grid');
  page.forEach((w) => {
    const c = el('div', 'vocab');
    c.innerHTML = `
      <div class="vocab-top"><b>${esc(w.word)}</b><span class="badge">${esc(w.level)}</span></div>
      <div class="vocab-ipa">${esc(w.ipa)} <span class="tiny">${esc(enLabel(w.pos))}</span></div>
      <div class="vocab-mean">${esc(w.meaning)}</div>
      ${w.collocations?.length
        ? `<div class="vocab-coll">${w.collocations.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      <p class="vocab-ex">${esc(w.example)}</p>`;
    grid.appendChild(c);
  });
  root.appendChild(grid);

  const act = el('div', 'q-actions');
  if (enState.page > 0) {
    const prev = el('button', 'btn ghost', '← Trước');
    prev.addEventListener('click', () => { enState.page -= 1; paint(false); window.scrollTo({ top: 0 }); });
    act.appendChild(prev);
  }
  if (enState.page < maxPage) {
    const next = el('button', 'btn ghost', 'Sau →');
    next.addEventListener('click', () => { enState.page += 1; paint(false); window.scrollTo({ top: 0 }); });
    act.appendChild(next);
  }
  root.appendChild(act);
}

function enQuiz(root) {
  /* Chọn trình độ bằng nút, cùng kiểu với tab Từ vựng — để cả tab chỉ có một cách chọn. */
  root.appendChild(el('div', 'pick-head', 'Trình độ cho câu hỏi'));
  const row = el('div', 'pick-row');

  const all = Data.vocab();
  const c = {};
  all.forEach((w) => { c[w.level] = (c[w.level] || 0) + 1; });

  const cur = enState.quizLevel || '';
  [['', 'Tất cả', all.length], ...['A2', 'B1', 'B2', 'C1', 'C2'].map((x) => [x, x, c[x] || 0])]
    .forEach(([val, label, n]) => {
      const b = el('button', 'pick' + (cur === val ? ' on' : ''));
      b.innerHTML = `<b>${esc(label)}</b><span>${n} từ</span>`;
      b.addEventListener('click', () => {
        enState.quizLevel = val;
        enState.quiz = null;
        enState.picked = null;
        paint(false);
      });
      row.appendChild(b);
    });
  root.appendChild(row);

  const act0 = el('div', 'q-actions');
  const goBtn = el('button', 'btn primary', 'Câu mới');
  goBtn.style.marginTop = '12px';
  goBtn.addEventListener('click', () => {
    enState.quiz = makeVocabQuiz(cur);
    enState.picked = null;
    paint(false);
  });
  act0.appendChild(goBtn);
  root.appendChild(act0);

  if (!enState.quiz) { enState.quiz = makeVocabQuiz(cur); enState.picked = null; }
  const q = enState.quiz;

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top"><span class="badge acc">${esc(q.level)}</span>
      <span class="badge">${esc(enLabel(q.topic))}</span>
      <span class="badge">${esc(enLabel(q.pos))}</span></div>
    <div class="stem quiz-word">${esc(q.word)}</div>
    <p class="tiny quiz-ipa">${esc(q.ipa)}</p>`;

  const opts = el('div', 'opts');
  Object.keys(q.options).sort().forEach((k) => {
    const b = el('button', 'opt');
    b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
    const t = el('span', 'opt-txt');
    t.textContent = q.options[k];
    b.appendChild(t);
    b.addEventListener('click', () => {
      if (enState.picked) return;
      enState.picked = k;
      $$('.opt', opts).forEach((n) => {
        const kk = $('.opt-key', n).textContent.trim();
        n.disabled = true;
        if (kk === q.answer) n.classList.add('right');
        else if (kk === k) n.classList.add('wrong');
      });
      const right = k === q.answer;
      const fb = el('div', 'feedback ' + (right ? 'ok' : 'bad'));
      fb.innerHTML = `<h4>${right ? '✓ Đúng' : '✕ Sai — đáp án ' + esc(q.answer)}</h4>`
        + `<p class="tiny">${esc(q.word)} <b>${esc(q.meaning)}</b></p>`
        + `<p>${esc(q.example)}</p>`;
      card.appendChild(fb);

      /* Điểm chỉ khi đúng VÀ là lần đầu gặp từ này — xem `awardEnglish`. */
      if (right) awardEnglish({ word: q.word }, 'vocab', fb);

      const next = el('button', 'btn ghost', 'Từ khác');
      next.style.marginTop = '10px';
      next.addEventListener('click', () => {
        enState.quiz = makeVocabQuiz(enState.quizLevel || '');
        enState.picked = null;
        paint(false);
      });
      fb.appendChild(next);
    });
    opts.appendChild(b);
  });
  card.appendChild(opts);
  root.appendChild(card);
}

/* ═══════════════════════════════════════════════════ điểm Tiếng Anh ══

/**
 * Điểm mastery cho một câu Tiếng Anh trả lời đúng.
 *
 * ## Vì sao phần Tiếng Anh cần hàm riêng
 *
 * Ba mục Từ vựng / Kiểm tra từ / Ngữ pháp trước đây không cộng điểm gì cả: học sinh làm
 * 50 câu ngữ pháp vẫn đứng nguyên 0,00 trên bảng xếp hạng. Một mục học tập không được
 * tính là một mục không ai học — đó là lý do nó bị bỏ qua.
 *
 * ## Vì sao KHÔNG dùng thang điểm 10 như đề thi
 *
 * Một câu trắc nghiệm không phải một đề. Nếu mỗi câu đúng cộng 0,1 (1/10 của thang đề),
 * làm 10 câu là bằng làm trọn một đề — quá dễ để cày. Nhưng nếu cộng 0,01 thì không ai
 * thấy mình tiến bộ, và mục này lại bị bỏ.
 *
 * Chọn **0,05 mỗi câu đúng**, có trần **2,00 điểm/ngày** cho cả ba mục Tiếng Anh. Con số
 * đó tương đương 20 câu đúng — đủ để một buổi học thật có ý nghĩa, không đủ để leo bảng
 * bằng cách bấm liên tục. Trần tính riêng cho Tiếng Anh để không ăn vào hạn mức 400 điểm
 * của đề thi.
 *
 * ## Chống cày
 *
 * `id` của sự kiện gắn với **nội dung câu** (`g.id` cho ngữ pháp, từ cho từ vựng), không
 * gắn với lượt làm. Gặp lại cùng một câu lần thứ hai không cộng điểm — máy chủ cũng chặn
 * bằng khoá `(username, id)`, nên cả hai tầng đều độc lập chặn.
 */
/* ════════════════════════════════════════════════ nhãn tiếng Việt ══

/**
 * Dịch khoá kỹ thuật sang tiếng Việt trước khi hiện cho người học.
 *
 * ## Vì sao
 *
 * Dữ liệu dùng khoá tiếng Anh (`clause`, `gap`, `nonfinite`) vì đó là cách nhóm chúng
 * trong tệp nguồn. Nhưng học sinh lớp 12 đọc một hàng chip `clause · compare · condition ·
 * modal · nonfinite · special · speech · tense · voice · word` thì không biết mình đang
 * chọn gì — các em phải đoán qua tiếng Anh, trong khi mục đích của trang là học tiếng Anh
 * chứ không phải đọc tên biến.
 *
 * `gap` tệ hơn: đó là tên **shell** trong mã nguồn, không phải một phạm trù ngữ pháp. Hiện
 * nguyên chữ `gap` lên badge là để lộ chi tiết cài đặt cho người dùng.
 *
 * ## Quy tắc
 *
 * Có nhãn thì dùng nhãn; không có thì giữ nguyên khoá. Giữ nguyên là lựa chọn có chủ đích:
 * một khoá mới thêm sau này sẽ hiện ra như chính nó, thay vì biến mất hoặc hiện `undefined`.
 */
const EN_LABEL = {
  /* nhóm ngữ pháp */
  clause: 'mệnh đề',
  compare: 'so sánh',
  condition: 'câu điều kiện',
  modal: 'động từ khuyết thiếu',
  nonfinite: 'động từ không chia',
  special: 'cấu trúc đặc biệt',
  speech: 'câu tường thuật',
  tense: 'thì',
  voice: 'câu bị động',
  word: 'từ loại',

  /* dạng bài */
  gap: 'điền khống',
  mcq: 'trắc nghiệm',
  error: 'tìm lỗi sai',
  transform: 'viết lại câu',

  /* chủ đề từ vựng */
  culture: 'văn hoá',
  education: 'giáo dục',
  environment: 'môi trường',
  health: 'sức khoẻ',
  science: 'khoa học',
  society: 'xã hội',
  sports: 'thể thao',
  technology: 'công nghệ',
  travel: 'du lịch',
  work: 'công việc',

  /* từ loại */
  n: 'danh từ',
  v: 'động từ',
  adj: 'tính từ',
  adv: 'trạng từ',
  prep: 'giới từ',
  pron: 'đại từ',
};

/** Nhãn hiển thị cho một khoá; không có trong bảng thì trả lại chính khoá. */
function enLabel(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  return EN_LABEL[k.toLowerCase()] || k;
}

const EN_POINT_PER_ANSWER = 0.05;
const EN_DAILY_CAP = 2.0;

function enPointKey(kind, id) {
  return 'en_' + kind + ':' + String(id).slice(0, 48);
}

/**
 * Cộng điểm cho một câu Tiếng Anh đúng. Trả số điểm đã cộng (0 nếu đã tính rồi).
 *
 * `kind` là 'grammar' hoặc 'vocab'; `id` là định danh nội dung của câu.
 */
function awardEnglish(item, kind, feedbackNode) {
  const id = enPointKey(kind, item.id || item.word || item.point || 'unknown');
  const p = Progress.load();
  p.enDone = p.enDone || {};
  p.enToday = p.enToday || { day: '', points: 0 };

  const today = new Date().toISOString().slice(0, 10);
  if (p.enToday.day !== today) {
    p.enToday = { day: today, points: 0 };
  }

  if (p.enDone[id]) return 0;                    // câu này đã tính
  if (p.enToday.points >= EN_DAILY_CAP) return 0; // chạm trần ngày

  const gain = round2(Math.min(EN_POINT_PER_ANSWER, EN_DAILY_CAP - p.enToday.points));
  p.enDone[id] = today;
  p.enToday.points = round2(p.enToday.points + gain);
  p.points = round2((Number(p.points) || 0) + gain);
  Progress.save();

  if (feedbackNode) {
    const line = el('p', 'tiny');
    line.style.cssText = 'color:var(--ok);margin-top:6px';
    line.textContent = '+' + gain.toFixed(2) + ' điểm mastery · '
      + round2(EN_DAILY_CAP - p.enToday.points).toFixed(2) + '/2.00 còn lại hôm nay';
    feedbackNode.appendChild(line);
  }

  ServerSync.push({
    id,
    kind: 'english_' + kind,
    subject: 'anh',
    value: gain,
  });

  paintPoints(feedbackNode);
  return gain;
}

function makeVocabQuiz(level) {
  const all = Data.vocab();
  let pool = level ? all.filter((w) => w.level === level) : all;
  if (pool.length < 4) pool = all;

  const head = pool[Math.floor(Math.random() * pool.length)];
  const chosen = [head];
  const seen = new Set([head.meaning.toLowerCase()]);
  let guard = 0;
  while (chosen.length < 4 && guard < 500) {
    guard += 1;
    const c = pool[Math.floor(Math.random() * pool.length)];
    const m = c.meaning.toLowerCase();
    if (seen.has(m)) continue;
    seen.add(m);
    chosen.push(c);
  }
  for (let i = chosen.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }

  const keys = ['A', 'B', 'C', 'D'];
  const options = {};
  let answer = 'A';
  chosen.forEach((w, i) => {
    options[keys[i]] = w.meaning;
    if (w === head) answer = keys[i];
  });

  return { word: head.word, ipa: head.ipa, pos: head.pos, topic: head.topic,
    level: head.level, options, answer, example: head.example, meaning: head.meaning };
}

function enGrammar(root) {
  /* Nhóm ngữ pháp bằng nút — cùng kiểu với hai tab kia. */
  root.appendChild(el('div', 'pick-head', 'Nhóm ngữ pháp'));
  const row = el('div', 'pick-row');

  const all = Data.grammar().filter(grammarUsable);
  const cnt = {};
  all.forEach((g) => { cnt[g.group] = (cnt[g.group] || 0) + 1; });
  const groups = [...new Set(all.map((g) => g.group))].sort();

  const cur = enState.gramGroup || '';

  const allBtn = el('button', 'pick pick-sm' + (cur ? '' : ' on'), 'Tất cả');
  allBtn.innerHTML = `Tất cả<span>${all.length}</span>`;
  allBtn.addEventListener('click', () => {
    enState.gramGroup = '';
    enState.gram = null;
    paint(false);
  });
  row.appendChild(allBtn);

  groups.forEach((g) => {
    const b = el('button', 'pick pick-sm' + (cur === g ? ' on' : ''));
    b.innerHTML = `${esc(enLabel(g))}<span>${cnt[g] || 0}</span>`;
    b.addEventListener('click', () => {
      enState.gramGroup = g;
      enState.gram = null;
      paint(false);
    });
    row.appendChild(b);
  });
  root.appendChild(row);

  const act0 = el('div', 'q-actions');
  const goBtn = el('button', 'btn primary', 'Câu mới');
  goBtn.style.marginTop = '12px';
  goBtn.addEventListener('click', () => { enState.gram = pickGrammar(cur); paint(false); });
  act0.appendChild(goBtn);
  root.appendChild(act0);

  if (!enState.gram) enState.gram = pickGrammar(cur);
  const g = enState.gram;

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top"><span class="badge acc">${esc(g.point)}</span>
      <span class="badge">${esc(enLabel(g.group))}</span>
      <span class="badge">${esc(enLabel(g.shell))}</span></div>`;
  const stem = el('div', 'stem');
  stem.textContent = g.stem;
  card.appendChild(stem);

  /*
   * Hiện đáp án + giải thích. `wasRight` quyết định màu và câu dẫn:
   *   true   đúng  — không nhắc lại đáp án, chỉ khen
   *   false  sai   — nêu đáp án đúng để học sinh sửa ngay
   *   null   bỏ qua — chỉ hiện đáp án
   */
  const reveal = (wasRight) => {
    const fb = el('div', 'feedback ' + (wasRight === false ? 'bad' : 'ok'));
    const head = wasRight === true ? '✓ Chính xác'
      : wasRight === false ? '✕ Chưa đúng — đáp án: ' + esc(g.answer)
      : 'Đáp án: ' + esc(g.answer);
    fb.innerHTML = `<h4>${head}</h4>` +
      (wasRight === true && g.cue ? `<p class="tiny">Từ gợi ý: <b>${esc(g.cue)}</b></p>` : '') +
      `<p>${esc(g.explain)}</p>`;
    card.appendChild(fb);
    return fb;
  };

  const choices = g.shell === 'mcq' ? g.options : g.shell === 'error' ? g.parts : null;

  if (choices) {
    const opts = el('div', 'opts');
    Object.keys(choices).sort().forEach((k) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
      const t = el('span', 'opt-txt');
      t.textContent = choices[k];
      b.appendChild(t);
      b.addEventListener('click', () => {
        $$('.opt', opts).forEach((n) => {
          const kk = $('.opt-key', n).textContent.trim();
          n.disabled = true;
          if (kk === g.answer) n.classList.add('right');
          else if (kk === k) n.classList.add('wrong');
        });
        const ok = String(k).toUpperCase() === String(g.answer).toUpperCase();
        const fb = reveal(ok);
        typeset(fb);
        if (ok) awardEnglish(g, 'grammar', fb);
      });
      opts.appendChild(b);
    });
    card.appendChild(opts);
  } else {
    /*
     * gap / transform: học sinh phải GÕ câu trả lời.
     *
     * Trước đây hai loại này chỉ có nút "Xem đáp án": bấm là thấy đáp án, không gõ gì,
     * không được chấm, không được điểm. Đó là thẻ flashcard, không phải bài tập — và nó
     * chiếm 403/806 câu ngữ pháp.
     *
     * Chấm bằng `Grade.check('short_answer', …)`: cùng bộ so khớp của đề thi (bỏ khoảng
     * trắng thừa, không phân biệt hoa thường, chịu sai số số học). Một chỗ sửa quy tắc
     * là mọi nơi cùng đúng.
     */
    if (g.cue) card.appendChild(el('p', 'tiny', `Từ gợi ý: <b>${esc(g.cue)}</b>`));

    const inp = el('input', 'short-in');
    inp.type = 'text';
    inp.inputMode = 'text';
    inp.placeholder = g.shell === 'transform' ? 'Viết lại câu…' : 'Điền vào chỗ trống…';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Câu trả lời');
    card.appendChild(inp);

    const act = el('div', 'q-actions');
    const submit = el('button', 'btn primary', 'Trả lời');
    const revealBtn = el('button', 'btn ghost', 'Xem đáp án');
    const nextBtn = el('button', 'btn ghost', 'Câu mới');
    nextBtn.hidden = true;

    let answered = false;

    const finish = () => {
      answered = true;
      inp.disabled = true;
      submit.disabled = true;
      revealBtn.disabled = true;
      nextBtn.hidden = false;
    };

    submit.addEventListener('click', () => {
      if (answered) return;
      const given = inp.value.trim();
      if (!given) { toast('Chưa nhập câu trả lời', 'bad'); inp.focus(); return; }
      finish();
      /* Câu viết lại chấm ở mức CÂU (`Grade.sentence`): đúng từ và đúng thứ tự, không phạt
         vì cách đặt dấu phẩy. Câu điền chỗ trống chấm bằng `check` — ở đó dấu câu không
         bao giờ có nghĩa. */
      const ok = g.shell === 'transform'
        ? Grade.sentence(g.answer, given)
        : Grade.check('short_answer', g.answer, given);
      const fb = reveal(ok);
      typeset(fb);
      if (ok) awardEnglish(g, 'grammar', fb);
    });

    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit.click(); });

    /* Bỏ cuộc vẫn xem được đáp án nhưng KHÔNG được điểm — nếu không, đây là đường tắt
       lấy điểm mà không làm gì. */
    revealBtn.addEventListener('click', () => {
      if (answered) return;
      finish();
      reveal(false);
    });

    nextBtn.addEventListener('click', () => {
      enState.gram = pickGrammar(enState.gramGroup || '');
      paint(false);
    });

    act.appendChild(submit);
    act.appendChild(revealBtn);
    act.appendChild(nextBtn);
    card.appendChild(act);

    setTimeout(() => inp.focus(), 60);
  }

  root.appendChild(card);
}

/**
 * Câu ngữ pháp có nội dung dùng được không.
 *
 * Dữ liệu sinh tự động có vài dòng mà mọi trường đều là `"..."` — không đề bài, không
 * lựa chọn, không giải thích. Hiện chúng ra nghĩa là học sinh nhìn thấy một thẻ trống có
 * bốn nút cũng trống, bấm vào thì báo đúng mà chẳng học được gì. Kiểm tra ở đây rẻ hơn
 * sửa dữ liệu, và tự chặn cả những dòng hỏng sinh ra sau này.
 */
function grammarUsable(g) {
  if (!g) return false;
  const stem = String(g.stem || '').trim();
  if (stem.length < 12) return false;
  if (/^\.{3}(\s*\[A\].*)?$/.test(stem)) return false;
  const blank = (s) => String(s || '').trim().replace(/\.{3}/g, '').trim() === '';
  if (g.shell === 'mcq') {
    const vals = Object.values(g.options || {});
    if (vals.length < 2 || vals.some(blank)) return false;
  }
  if (g.shell === 'error') {
    const vals = Object.values(g.parts || {});
    if (vals.length < 2 || vals.some(blank)) return false;
  }
  if (blank(g.answer)) return false;
  return true;
}

function pickGrammar(group) {
  const all = Data.grammar().filter(grammarUsable);
  const pool = group ? all.filter((g) => g.group === group) : all;
  const p = pool.length ? pool : all;
  return p[Math.floor(Math.random() * p.length)];
}

/* ─────────────────────────────────────────────── góp ý & báo lỗi */

/**
 * Một trang, ba phần.
 *
 * Gửi được lên server thì lưu vào admin-data/feedback/ để thầy đọc trong bảng quản trị.
 * Không gửi được thì lưu vào máy học sinh kèm nút sao chép — và nói rõ là chưa gửi, chứ
 * không giả vờ thành công.
 */
function renderFeedback(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Góp ý & báo lỗi</h2><span class="sub">giúp web tốt hơn — đọc hết trong bảng quản trị</span>'));

  const box = el('div', 'grid');

  /* ── phần 1: loại và nội dung ── */
  const s1 = el('section', 'card');
  s1.innerHTML = `
    <div class="card-h"><h3>1. Nội dung góp ý</h3></div>
    <div class="seg" id="fb-kind">
      <button class="seg-b active" data-kind="gopy">Góp ý</button>
      <button class="seg-b" data-kind="baoloi">Báo lỗi</button>
    </div>
    <label class="fld"><span id="fb-label">Bạn muốn góp ý điều gì?</span>
      <textarea id="fb-text" rows="5" maxlength="4000"
        placeholder="Ví dụ: câu 12 phần Hoá chương 3 có đáp án sai, đáng lẽ phải là C."></textarea></label>
    <p class="tiny" id="fb-count">0/4000</p>`;
  box.appendChild(s1);

  const kindSeg = $('#fb-kind', s1);
  const label = $('#fb-label', s1);
  const textarea = $('#fb-text', s1);
  const counter = $('#fb-count', s1);

  $$('.seg-b', kindSeg).forEach((b) => b.addEventListener('click', () => {
    Feedback.kind = b.dataset.kind;
    $$('.seg-b', kindSeg).forEach((x) => x.classList.toggle('active', x === b));
    label.textContent = Feedback.kind === 'baoloi'
      ? 'Lỗi gì, ở đâu, bạn đang làm gì khi gặp lỗi?'
      : 'Bạn muốn góp ý điều gì?';
    textarea.placeholder = Feedback.kind === 'baoloi'
      ? 'Ví dụ: bấm Nộp bài ở đề Hoá thì trang trắng, điện thoại Samsung, Chrome.'
      : 'Ví dụ: câu 12 phần Hoá chương 3 có đáp án sai, đáng lẽ phải là C.';
    s3.hidden = Feedback.kind !== 'baoloi';
  }));

  textarea.addEventListener('input', () => {
    counter.textContent = textarea.value.length + '/4000';
  });

  /* ── phần 2: đính kèm ── */
  const s2 = el('section', 'card');
  s2.innerHTML = `
    <div class="card-h"><h3>2. Hình ảnh / tệp đính kèm</h3>
      <span class="spacer"></span><span class="tiny" id="fb-size">0 / 4 MB</span></div>
    <p class="tiny">Ảnh chụp màn hình, ảnh đề bài, PDF. Tối đa 5 tệp, 4 MB tổng.</p>
    <input type="file" id="fb-file" accept="image/*,.pdf,.txt" multiple hidden>
    <div class="q-actions" style="margin-top:10px">
      <button class="btn" id="fb-pick">Chọn tệp</button>
    </div>
    <div id="fb-files" class="file-list"></div>`;
  box.appendChild(s2);

  const fileInput = $('#fb-file', s2);
  const filesBox = $('#fb-files', s2);
  const sizeLabel = $('#fb-size', s2);

  const paintFiles = () => {
    filesBox.innerHTML = '';
    sizeLabel.textContent = (Feedback.totalSize() / 1024 / 1024).toFixed(1) + ' / 4 MB';
    Feedback.files.forEach((f, i) => {
      const row = el('div', 'file-row');
      if (f.type.startsWith('image/')) {
        const img = document.createElement('img');
        img.src = 'data:' + f.type + ';base64,' + f.data;
        img.alt = f.name;
        row.appendChild(img);
      } else {
        row.appendChild(el('span', 'file-icon', '📄'));
      }
      const name = el('span', 'file-name');
      name.textContent = f.name + ' · ' + (f.size / 1024).toFixed(0) + ' KB';
      row.appendChild(name);

      const del = el('button', 'btn sm ghost', 'Xoá');
      del.addEventListener('click', () => {
        Feedback.removeFile(i);
        paintFiles();
      });
      row.appendChild(del);
      filesBox.appendChild(row);
    });
  };

  $('#fb-pick', s2).addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const errs = await Feedback.addFiles(fileInput.files);
    fileInput.value = '';
    paintFiles();
    errs.forEach((e) => toast(e, 'bad'));
  });

  /* ── phần 3: mức độ, chỉ hiện khi báo lỗi ── */
  const s3 = el('section', 'card');
  s3.hidden = true;
  s3.innerHTML = `
    <div class="card-h"><h3>3. Báo lỗi</h3></div>
    <label class="fld"><span>Mức độ</span>
      <select id="fb-sev" class="sel">
        <option value="nhe">Nhẹ — vẫn dùng được, chỉ khó chịu</option>
        <option value="vua" selected>Vừa — một phần không dùng được</option>
        <option value="nang">Nặng — không làm bài được</option>
      </select></label>
    <label class="fld"><span>Thiết bị và trình duyệt (tự điền, sửa được)</span>
      <input id="fb-env" type="text"></label>`;
  box.appendChild(s3);

  s3.querySelector('#fb-env').value =
    (navigator.userAgentData?.platform || navigator.platform || 'không rõ')
    + ' · ' + (navigator.userAgent.includes('Mobile') ? 'điện thoại' : 'máy tính')
    + ' · ' + (navigator.userAgent.match(/(Chrome|Firefox|Safari|Edge)\/[\d.]+/) || ['trình duyệt khác'])[0];

  /* ── gửi ── */
  const send = el('section', 'card');
  send.innerHTML = `
    <div class="q-actions" style="margin-top:0">
      <button class="btn primary" id="fb-send">Gửi</button>
      <button class="btn ghost" id="fb-copy">Sao chép nội dung</button>
    </div>
    <p class="tiny" id="fb-status" style="margin-top:10px">
      Góp ý được gửi tới máy chủ. Nếu máy chủ không phản hồi, nội dung được lưu trên máy bạn
      và sẽ tự gửi lại khi mở lại trang — hoặc sao chép để gửi qua Zalo.</p>`;
  box.appendChild(send);
  root.appendChild(box);

  const status = $('#fb-status', send);

  $('#fb-copy', send).addEventListener('click', async () => {
    const text = Feedback.asText(textarea.value.trim() || '(chưa viết nội dung)',
      s3.hidden ? '' : s3.querySelector('#fb-sev').value);
    try {
      await navigator.clipboard.writeText(text);
      toast('Đã sao chép — dán vào Zalo hoặc tin nhắn', 'ok');
    } catch {
      toast('Trình duyệt không cho sao chép — bôi đen và Ctrl+C', 'bad');
    }
  });

  $('#fb-send', send).addEventListener('click', async () => {
    const text = textarea.value.trim();
    if (text.length < 8) {
      toast('Viết ít nhất 8 ký tự để thầy hiểu bạn muốn nói gì', 'bad');
      textarea.focus();
      return;
    }
    if (Feedback.sending) return;
    Feedback.sending = true;

    const btn = $('#fb-send', send);
    btn.disabled = true;
    btn.textContent = 'Đang gửi…';

    const payload = {
      kind: Feedback.kind,
      text,
      severity: s3.hidden ? '' : s3.querySelector('#fb-sev').value,
      env: s3.hidden ? '' : s3.querySelector('#fb-env').value,
      page: location.href,
      files: Feedback.files.map((f) => ({ name: f.name, type: f.type, data: f.data })),
      at: new Date().toISOString(),
    };

    const r = await Feedback.submit(payload);

    btn.disabled = false;
    btn.textContent = 'Gửi';
    Feedback.sending = false;

    if (r.sent) {
      status.textContent = 'Đã gửi. Thầy sẽ đọc trong bảng quản trị.';
      status.style.color = 'var(--ok)';
      textarea.value = '';
      counter.textContent = '0/4000';
      Feedback.files = [];
      paintFiles();
      toast('Đã gửi góp ý', 'ok');
    } else if (r.rejected) {
      status.textContent = 'Máy chủ từ chối: ' + (r.error || 'nội dung chưa hợp lệ');
      status.style.color = 'var(--bad)';
      toast(r.error || 'Nội dung chưa hợp lệ', 'bad');
    } else {
      status.textContent = 'Chưa gửi được tới máy chủ'
        + (r.error ? ' (' + r.error + ')' : '')
        + '. Nội dung đã lưu trên máy bạn — bấm "Sao chép nội dung" để gửi qua Zalo, hoặc thử lại sau.';
      status.style.color = 'var(--bad)';
      toast('Chưa gửi được — đã lưu tạm trên máy', 'bad');
    }
  });

  /* Hàng đợi góp ý chưa gửi được (Render ngủ / mất mạng): thử xả lại mỗi lần vào trang.
     Trước đây `enqueue` ghi mà không ai đọc — góp ý nằm chết trong localStorage. */
  Feedback.flushQueue().then((n) => {
    if (n > 0) toast('Đã gửi lại ' + n + ' góp ý lưu tạm', 'ok');
  });

  paintFiles();
}

/* ─────────────────────────────────────────────── tiến độ */

function renderProgress(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiến độ của bạn</h2><span class="sub">lưu trong máy này</span>'));

  const p = Progress.load();
  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  const pts = (me && me.server) ? round2((Number(me.points) || 0) + p.points) : p.points;
  const lessons = (me && me.server && Number.isFinite(Number(me.lessons)))
    ? Math.max(Object.keys(p.lessons).length, Number(me.lessons))
    : Object.keys(p.lessons).length;
  const papers = (me && me.server && Number.isFinite(Number(me.papers)))
    ? Math.max(Object.keys(p.papers).length, Number(me.papers))
    : Object.keys(p.papers).length;

  const stats = el('div', 'hero-stats');
  [['Điểm', pts.toFixed(2)], ['Bài đã học', lessons], ['Đề đã làm', papers]].forEach(([label, val]) => {
    const s = el('div', 'hero-stat');
    s.innerHTML = `<b>${esc(String(val))}</b><span>${esc(label)}</span>`;
    stats.appendChild(s);
  });
  root.appendChild(stats);

  const per = el('section', 'card');
  per.innerHTML = '<div class="card-h"><h3>Theo môn</h3></div>';
  Object.keys(SUBJ).forEach((id) => {
    const s = Progress.state(id);
    const row = el('div', 'row');
    row.style.borderBottom = '1px solid var(--line)';
    row.innerHTML = `
      <span class="row-av">${esc(sname(id)[0])}</span>
      <span class="row-name">${esc(sname(id))}</span>
      <span class="row-meta">${s.lessons} bài · ${s.best.toFixed(2)}/10</span>
      <span class="badge ${s.advancedOpen ? 'ok' : ''}">${s.advancedOpen ? 'mở nâng cao' : 'chưa mở'}</span>`;
    per.appendChild(row);
  });
  root.appendChild(per);

  const hist = el('section', 'card');
  hist.style.marginTop = '12px';
  hist.innerHTML = '<div class="card-h"><h3>Đề đã làm</h3></div>';
  const ids = Object.keys(p.papers);
  if (!ids.length) {
    hist.appendChild(el('p', 'tiny', 'Chưa làm đề nào.'));
  } else {
    ids.slice(-15).reverse().forEach((id) => {
      const r = p.papers[id];
      const row = el('div', 'row');
      row.style.borderBottom = '1px solid var(--line)';
      row.innerHTML = `
        <span class="row-name">${esc(id.replace('gen-', 'đề tạo · '))}</span>
        <span class="row-meta">${new Date(r.at).toLocaleDateString('vi-VN')}${r.ai ? ' · AI' : ''}</span>
        <span class="row-pts">${r.score.toFixed(2)}</span>`;
      hist.appendChild(row);
    });
  }
  root.appendChild(hist);

  const act = el('div', 'q-actions');
  const reset = el('button', 'btn danger', 'Xoá tiến độ');
  reset.addEventListener('click', () => {
    if (!confirm('Xoá toàn bộ điểm và lịch sử trên máy này?')) return;
    Progress.reset();
    paint(false);
  });
  act.appendChild(reset);
  root.appendChild(act);
}

/* ─────────────────────────────────────────────── tài khoản */

/**
 * Ngăn kéo tài khoản. Ba trạng thái: chưa có ai đăng nhập, đăng nhập, đăng ký.
 *
 * Đăng ký cần **tên lớp** (dạng `12A1`, `12C12`, `12D05`) vì hai lý do: gắn em vào đúng lớp
 * để xếp hạng, và để thầy đọc bảng tài khoản là biết ai học lớp nào.
 *
 * Khác bản trước: không cần mã lớp do thầy phát. Học sinh gõ tên lớp của mình, hệ thống tự
 * tạo lớp đó. Nhờ vậy thầy không phải nhớ tạo mã trước khi học sinh đăng ký — quên một lớp
 * không còn làm cả lớp đó không vào được.
 */
/** Ghi chú: hàm này phải nằm trước `openAccount` không bắt buộc — JS hoisted. */
function openAccount(mode) {
  const sheet = $('#sheet-auth');
  if (!sheet) return;

  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  sheet.hidden = false;

  const body = $('#auth-body');
  body.innerHTML = '';

  if (me) {
    const c = Accounts.classOf(me);
    const p = Progress.state(me.username);
    body.appendChild(el('div', 'card', `
      <div class="card-h"><h3>${esc(me.display)}</h3></div>
      <p class="tiny">@${esc(me.username)}${c ? ' · lớp ' + esc(c.name) + ' (' + esc(c.code) + ')' : ''}</p>
      <div class="hero-stats" style="margin-top:12px;grid-template-columns:repeat(3,1fr)">
        <div class="hero-stat"><b>${p.points.toFixed(2)}</b><span>điểm</span></div>
        <div class="hero-stat"><b>${p.lessons}</b><span>bài</span></div>
        <div class="hero-stat"><b>${p.best.toFixed(2)}</b><span>/10 cao nhất</span></div>
      </div>`));

    const out = el('button', 'btn danger wide', 'Đăng xuất');
    out.style.marginTop = '12px';
    out.addEventListener('click', () => {
      Accounts.logout();
      Progress.data = null;      // đọc lại khoá của khách
      paintWho();                // hồ sơ topbar về "Khách" ngay, không chờ lần vẽ điểm kế
      closeAccount();
      /* Đăng xuất phải đưa về cổng, không chỉ xoá session.
         Nếu chỉ xoá session thì trang phía sau vẫn còn nguyên trong DOM — người vừa đăng
         xuất vẫn đọc được nội dung của chính mình, và người dùng chung máy thấy nội dung đó
         khi mở lại tab. Đóng cổng là cách duy nhất để thật sự ra khỏi. */
      document.getElementById('view').innerHTML = '';
      showGate('login');
      toast('Đã đăng xuất', 'ok');
    });
    body.appendChild(out);

    /* ── đổi mật khẩu ──
     *
     * Đặt **trên** nút đăng xuất và dùng kiểu thường, không phải `danger`: đổi mật khẩu là
     * việc bình thường, không phải thao tác phá huỷ. Nút đỏ dành cho đăng xuất.
     */
    const pwBtn = el('button', 'btn wide', 'Đổi mật khẩu');
    pwBtn.style.marginTop = '12px';
    pwBtn.addEventListener('click', () => openChangePassword(body, me));
    body.insertBefore(pwBtn, out);

    return;
  }

  /* chưa đăng nhập */
  const seg = el('div', 'seg');
  const panes = {};
  [['login', 'Đăng nhập'], ['register', 'Tạo tài khoản']].forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (id === (mode || 'login') ? ' active' : ''), label);
    b.addEventListener('click', () => {
      $$('.seg-b', seg).forEach((x) => x.classList.toggle('active', x === b));
      Object.entries(panes).forEach(([k, n]) => { n.hidden = k !== id; });
    });
    seg.appendChild(b);
  });
  body.appendChild(seg);

  /* đăng nhập */
  const login = el('div');
  login.innerHTML = `
    <label class="fld"><span>Tên đăng nhập</span>
      <input id="ac-u" autocomplete="username" maxlength="24"></label>
    <label class="fld"><span>Mật khẩu</span>
      <input id="ac-p" type="password" autocomplete="current-password"></label>
    <button class="btn primary wide" id="ac-go">Đăng nhập</button>
    <p class="tiny" style="margin-top:10px">Chưa có tài khoản? Bấm "Tạo tài khoản".</p>`;
  panes.login = login;
  body.appendChild(login);

  $('#ac-go', login).addEventListener('click', async () => {
    const btn = $('#ac-go', login);
    btn.disabled = true;
    btn.textContent = 'Đang kiểm…';
    try {
      const u = await Accounts.login($('#ac-u', login).value, $('#ac-p', login).value);
      Progress.data = null;
      closeAccount();
      paint();
      paintPoints();
      ServerSync.resume();
      toast('Chào ' + u.display, 'ok');
    } catch (e) {
      /* `pending` là trường hợp thật và hay gặp: học sinh vừa đăng ký xong, thầy chưa duyệt.
         Thông báo phải khác hẳn "sai mật khẩu" — nếu không em sẽ tưởng mình gõ sai và thử
         lại mười lần. */
      authMsg(e.message);
      btn.disabled = false;
      btn.textContent = 'Đăng nhập';
    }
  });

  /* đăng ký */
  const reg = el('div');
  reg.hidden = (mode || 'login') !== 'register';
  reg.innerHTML = `
    <label class="fld"><span>Tên đăng nhập</span>
      <input id="rg-u" autocomplete="username" maxlength="24" placeholder="3–24 ký tự, chữ thường"></label>
    <label class="fld"><span>Mật khẩu</span>
      <input id="rg-p" type="password" autocomplete="new-password" placeholder="ít nhất 6 ký tự"></label>
    <label class="fld"><span>Tên hiển thị</span>
      <input id="rg-d" maxlength="24" placeholder="Ví dụ: Minh Anh"></label>
    <label class="fld"><span>Lớp</span>
      <input id="rg-c" maxlength="10" placeholder="12A1, 12C12, 12D05"
             inputmode="text" autocapitalize="characters" style="text-transform:uppercase"></label>
    <button class="btn primary wide" id="rg-go">Tạo tài khoản</button>
    <p class="tiny" style="margin-top:10px">${(typeof Accounts !== 'undefined' && Accounts.offline)
      ? 'Máy chủ không phản hồi — tài khoản sẽ lưu trên máy này, không xếp hạng chung được.'
      : 'Đăng ký xong thầy duyệt mới đăng nhập được. Không cần email, không số điện thoại.'}</p>`;
  panes.register = reg;
  body.appendChild(reg);

  $('#rg-go', reg).addEventListener('click', async () => {
    const btn = $('#rg-go', reg);
    btn.disabled = true;
    btn.textContent = 'Đang tạo…';
    try {
      const u = await Accounts.register({
        username: $('#rg-u', reg).value,
        password: $('#rg-p', reg).value,
        display: $('#rg-d', reg).value,
        cls: $('#rg-c', reg).value,
      });

      /* Đăng ký KHÔNG tự đăng nhập. Máy chủ trả `pending`, và người học phải thấy rõ việc
         tiếp theo là chờ — không phải thử đăng nhập lại ngay rồi tưởng web hỏng. */
      /* Đăng ký khi máy chủ không phản hồi: tài khoản chỉ sống trên máy này. Không có
         thầy nào duyệt được, nên hiện đúng sự thật thay vì bắt chờ một lượt duyệt không
         bao giờ tới — và vẫn cho vào học bằng tài khoản đó. */
      if (u.local) {
        Progress.data = null;
        closeAccount();
        paint();
        paintPoints();
        toast('Tạo tài khoản trên máy này · máy chủ chưa phản hồi', 'ok');
        return;
      }

      if (u.pending) {
        reg.innerHTML = `
          <div class="card" style="text-align:center;padding:18px 14px">
            <div style="font-size:1.75rem;line-height:1;margin-bottom:10px">⏳</div>
            <h3 style="margin-bottom:6px">Đã gửi đăng ký</h3>
            <p class="tiny">Tài khoản <b>@${esc(u.username)}</b> đang chờ thầy duyệt.</p>
            <p class="tiny" style="margin-top:8px">Khi được duyệt, em quay lại đăng nhập.</p>
          </div>`;

        /* Nút quay lại, cùng lý do với cổng: câu hướng dẫn phải có phương tiện để làm theo. */
        const back = el('button', 'btn primary wide', '← Quay lại đăng nhập');
        back.style.marginTop = '12px';
        back.addEventListener('click', () => {
          reg.hidden = true;
          login.hidden = false;
          $$('.seg-b', seg).forEach((x) => x.classList.toggle('active', x.textContent === 'Đăng nhập'));
          const inp = $('#ac-u', login);
          if (inp) inp.value = u.username;
          const pw = $('#ac-p', login);
          if (pw) pw.focus();
        });
        reg.appendChild(back);

        toast('Đã gửi đăng ký · chờ thầy duyệt', 'ok');
        return;
      }

      Progress.data = null;
      closeAccount();
      paint();
      paintPoints();
      ServerSync.resume();
      toast('Đã tạo tài khoản · lớp ' + (u.cls || '—'), 'ok');
    } catch (e) {
      authMsg(e.message);
      btn.disabled = false;
      btn.textContent = 'Tạo tài khoản';
    }
  });
}

function closeAccount() {
  const sheet = $('#sheet-auth');
  if (sheet) sheet.hidden = true;
  authMsg('');
}

/**
 * Màn đổi mật khẩu, mở trong ngăn kéo tài khoản.
 *
 * Ba ô: mật khẩu hiện tại, mật khẩu mới, nhập lại. Ô thứ ba không phải thủ tục — người gõ
 * mật khẩu mới hai lần khác nhau thì lần sau không đăng nhập được, và họ không biết vì sao.
 *
 * Nút chỉ bật khi ba ô đã điền và hai mật khẩu mới khớp — kiểm trước khi bấm tốt hơn báo lỗi
 * sau khi bấm.
 */
function openChangePassword(host, me) {
  host.innerHTML = '';

  const card = el('div', 'card');
  card.innerHTML = `
    <div class="card-h"><h3>Đổi mật khẩu</h3></div>
    <p class="tiny" style="margin-bottom:12px">@${esc(me.username)}</p>
    <label class="fld"><span>Mật khẩu hiện tại</span>
      <input id="cp-old" type="password" autocomplete="current-password"></label>
    <label class="fld"><span>Mật khẩu mới</span>
      <input id="cp-new" type="password" autocomplete="new-password"
             placeholder="ít nhất 6 ký tự"></label>
    <label class="fld"><span>Nhập lại mật khẩu mới</span>
      <input id="cp-new2" type="password" autocomplete="new-password"></label>
    <p class="tiny" id="cp-hint" style="margin:-4px 0 12px;color:var(--txt-3)">
      Đổi xong, các thiết bị khác phải đăng nhập lại.
    </p>
    <button class="btn primary wide" id="cp-go" disabled>Đổi mật khẩu</button>`;
  host.appendChild(card);

  const oldI = $('#cp-old', card);
  const newI = $('#cp-new', card);
  const new2I = $('#cp-new2', card);
  const go = $('#cp-go', card);
  const hint = $('#cp-hint', card);

  const refresh = () => {
    const ok = oldI.value.length > 0
      && newI.value.length >= 6
      && newI.value === new2I.value
      && newI.value !== oldI.value;
    go.disabled = !ok;

    if (new2I.value && newI.value !== new2I.value) {
      hint.textContent = 'Hai mật khẩu mới không giống nhau.';
      hint.style.color = 'var(--bad, #f87171)';
    } else if (newI.value && newI.value.length < 6) {
      hint.textContent = 'Mật khẩu mới phải từ 6 ký tự.';
      hint.style.color = 'var(--bad, #f87171)';
    } else if (newI.value && newI.value === oldI.value) {
      hint.textContent = 'Mật khẩu mới trùng mật khẩu cũ.';
      hint.style.color = 'var(--bad, #f87171)';
    } else {
      hint.textContent = 'Đổi xong, các thiết bị khác phải đăng nhập lại.';
      hint.style.color = 'var(--txt-3)';
    }
  };

  [oldI, newI, new2I].forEach((i) => i.addEventListener('input', refresh));

  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = 'Đang đổi…';
    try {
      await Accounts.changePassword(oldI.value, newI.value);
      toast('Đã đổi mật khẩu', 'ok');
      closeAccount();
      /* Mở lại ngăn kéo ở trạng thái hồ sơ — người dùng thấy mình vẫn đăng nhập, không bị
         đá ra, và hiểu rằng thao tác đã xong. */
      openAccount('login');
    } catch (e) {
      hint.textContent = e.message;
      hint.style.color = 'var(--bad, #f87171)';
      go.disabled = false;
      go.textContent = 'Đổi mật khẩu';
    }
  });

  oldI.focus();
}

function authMsg(text) {
  const m = $('#auth-msg');
  if (!m) return;
  m.textContent = text || '';
  m.hidden = !text;
}

/* ─────────────────────────────────────────────── hiệu ứng */

/** Điểm vừa tăng: chip nảy một nhịp. Không đổi layout, chỉ transform. */
function bumpPoints() {
  const chip = $('#points-chip');
  if (!chip) return;
  chip.classList.remove('bump');
  void chip.offsetWidth;          // ép trình duyệt tính lại để animation chạy lại
  chip.classList.add('bump');
  setTimeout(() => chip.classList.remove('bump'), 520);
}

/** Số điểm bay lên từ vị trí một phần tử. */
function floatPoints(amount, near) {
  if (!amount) return;
  const node = document.createElement('div');
  node.className = 'xp-pop';
  node.textContent = '+' + Number(amount).toFixed(2);

  const rect = near && near.getBoundingClientRect
    ? near.getBoundingClientRect()
    : { left: window.innerWidth / 2, top: 160, width: 0 };
  node.style.left = (rect.left + rect.width / 2) + 'px';
  node.style.top = Math.max(80, rect.top - 10) + 'px';

  document.body.appendChild(node);
  setTimeout(() => node.remove(), 1150);
}

/** Thanh trên tách khỏi nội dung khi đã cuộn. */
function initScrollShadow() {
  const bar = document.querySelector('.topbar');
  if (!bar) return;
  let ticking = false;
  const apply = () => {
    bar.classList.toggle('scrolled', window.scrollY > 6);
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(apply);
  }, { passive: true });
  apply();
}

/* ─────────────────────────────────────────────── khởi động */

let lastPoints = null;

function paintPoints(near) {
  const chip = $('#points-chip');
  if (!chip) return;

  /* Số điểm hiển thị phải khớp với thứ hạng, và không được cộng hai lần.
     `me.points` là điểm máy chủ — nó ĐÃ gồm mọi sự kiện đã gửi lên thành công.
     `Progress.state('').points` là điểm đã cộng trên máy này — nó gồm cả phần chưa gửi.
     Cộng thẳng hai số là tính trùng: lần trước hiện 0.41 + 0.37 = 0.78 trong khi bảng
     xếp hạng ghi 0.41.
     Phần chênh thật chỉ là những sự kiện còn nằm trong hàng đợi, chưa tới máy chủ. */
  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  let now;
  if (me && me.server) {
    const pending = (typeof ServerSync !== 'undefined' && ServerSync.queue)
      ? ServerSync.queue().reduce((a, e) => a + (Number(e.value) || 0), 0)
      : 0;
    now = round2((Number(me.points) || 0) + pending);
  } else {
    now = Progress.state('').points;
  }
  chip.textContent = now.toFixed(2);
  paintWho();

  /* phát hiện điểm tăng để chạy hiệu ứng — không chạy khi mới tải trang */
  if (lastPoints !== null && now > lastPoints + 0.0001) {
    bumpPoints();
    floatPoints(now - lastPoints, near || chip);
  }
  lastPoints = now;
}

/* ═══════════════════════════════════════ cổng vào ══
 *
 * Màn chặn toàn trang, dựng bằng JS chứ không nằm trong HTML.
 *
 * Đặt trong HTML thì nội dung trang đã có trong DOM trước khi ai đăng nhập — một người mở
 * DevTools là đọc được toàn bộ câu hỏi dù chưa có tài khoản. Dựng bằng JS và **không gọi**
 * `paint()` cho tới khi qua cổng thì DOM thật sự trống.
 *
 * Nội dung câu hỏi vẫn nằm trong các tệp `.js` công khai — web tĩnh không giấu được điều
 * đó, và không nên giả vờ giấu. Cổng này chặn người **lướt vào xem**, không chặn người
 * quyết tâm đọc mã nguồn.
 */
function showGate(mode) {
  let g = document.getElementById('gate');
  if (g) { g.hidden = false; return; }

  g = document.createElement('div');
  g.className = 'gate';
  g.id = 'gate';

  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  if (me) { g.hidden = true; return; }

  g.innerHTML = `
    <div class="gate-bg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="gate-box">
      <div class="gate-brand">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
             stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/>
          <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20"/>
        </svg>
        <b>Hcung</b>
      </div>
      <h1 class="gate-title">Đăng nhập để học</h1>
      <p class="gate-sub">Cần tài khoản do thầy duyệt. Chưa có thì bấm “Tạo tài khoản” bên dưới.</p>
      <div id="gate-body"></div>
      <div class="auth-msg" id="gate-msg" hidden></div>
      <p class="gate-foot">
        <span id="gate-net">đang kiểm tra kết nối…</span>
      </p>
    </div>`;
  document.body.appendChild(g);
  document.body.classList.add('gated');

  gatePane(mode || 'login');

  /* Nói thật về trạng thái máy chủ — quan trọng vì đây là lý do duy nhất khiến đăng nhập hỏng */
  const net = document.getElementById('gate-net');
  if (typeof Accounts !== 'undefined') {
    net.textContent = Accounts.offline
      ? 'Máy chủ không phản hồi — đang dùng tài khoản lưu trên máy này.'
      : 'Máy chủ đã kết nối. Điểm và bảng xếp hạng dùng chung.';
    net.className = Accounts.offline ? 'warn' : 'ok';
  }
}

function closeGate() {
  const g = document.getElementById('gate');
  if (g) g.remove();
  document.body.classList.remove('gated');
}

/* ═══════════════════════════════════════ gián hạn ══

/**
 * Màn hình khi tài khoản bị khoá, tạm khoá hoặc vừa bị đứt phiên.
 *
 * ## Vì sao phải có, thay vì đẩy về màn đăng nhập
 *
 * Trước đây tài khoản bị khoá chỉ làm `refresh()` xoá token, nên người học thấy màn đăng
 * nhập trống. Các em gõ lại mật khẩu đúng, thất bại, và kết luận là web hỏng — trong khi
 * sự thật là thầy đã khoá tài khoản và có ghi lý do. Lý do đó tồn tại trong cơ sở dữ liệu
 * nhưng không có đường nào tới màn hình.
 *
 * ## Ba loại, ba câu khác nhau
 *
 *   banned   chặn hẳn — không hứa hẹn giờ, chỉ nói phải liên hệ thầy
 *   timeout  đếm ngược tới lúc mở, tự kiểm lại khi hết giờ
 *   kicked   chỉ đứt phiên — vào lại được ngay, không doạ người học
 *
 * ## Vì sao đếm ngược tự vẽ lại mỗi giây
 *
 * Một con số đứng yên không trả lời được câu hỏi duy nhất người học đang hỏi: "còn bao
 * lâu nữa". Đồng hồ chạy là bằng chứng màn hình còn sống và lệnh khoá đang thật sự hết hạn.
 */
let modTick = null;

function showModeration(mod, opts = {}) {
  const kind = String(mod?.kind || 'blocked');
  const reason = String(mod?.reason || '').trim();
  const until = Number(mod?.until) || 0;

  let box = document.getElementById('mod-screen');
  if (!box) {
    box = el('div', 'mod-screen');
    box.id = 'mod-screen';
    document.body.appendChild(box);
  }

  const icon = kind === 'timeout' ? '⏳' : kind === 'kicked' ? '↩' : '⛔';
  const title = kind === 'timeout' ? 'Tạm khoá'
    : kind === 'kicked' ? 'Phiên đã bị đóng'
    : kind === 'pending' ? 'Chờ thầy duyệt'
    : 'Tài khoản bị khoá';

  /* Nút nằm trong chuỗi HTML, không `appendChild` sau — một lần dựng là một cây DOM đầy đủ,
     và không có trạng thái trung gian "khung đã hiện nhưng nút chưa có". */
  const action = kind === 'kicked' ? 'Đăng nhập lại'
    : kind === 'timeout' ? 'Thử lại khi hết giờ'
    : '';

  box.innerHTML = `
    <div class="mod-card">
      <div class="mod-icon">${icon}</div>
      <h2>${esc(title)}</h2>
      ${reason ? `<p class="mod-reason">${esc(reason)}</p>` : ''}
      ${kind === 'timeout' ? '<p class="mod-count" id="mod-count"></p>' : ''}
      ${kind === 'banned' ? '<p class="tiny">Liên hệ thầy để được mở lại.</p>' : ''}
      ${action ? `<div class="mod-act"><button class="btn primary" id="mod-act-btn">${esc(action)}</button></div>` : ''}
    </div>`;

  const btn = box.querySelector('#mod-act-btn');
  if (btn) {
    btn.addEventListener('click', () => {
      /* Chỉ về cổng đăng nhập khi thật sự đứt phiên; tạm khoá còn hạn thì hỏi lại máy chủ,
         không đẩy người học về màn đăng nhập để gõ lại mật khẩu vô ích. */
      if (kind === 'kicked') {
        hideModeration();
        if (typeof Accounts !== 'undefined') Accounts.clear();
        if (typeof showGate === 'function') showGate('login');
      } else {
        recheckModeration();
      }
    });
  }

  if (typeof closeAccount === 'function') closeAccount();
  if (typeof closeGate === 'function') closeGate();
  document.body.classList.add('modded');

  clearInterval(modTick);
  if (kind === 'timeout' && until > 0) {
    const paint = () => {
      const left = Math.max(0, Math.round((until - Date.now()) / 1000));
      const n = document.getElementById('mod-count');
      if (!n) return;
      if (left <= 0) {
        n.textContent = 'Đã hết thời gian tạm khoá — đang kiểm tra lại…';
        clearInterval(modTick);
        recheckModeration();
        return;
      }
      const m = Math.floor(left / 60);
      const s = left % 60;
      n.textContent = 'Còn ' + (m > 0 ? m + ' phút ' : '') + s + ' giây';
    };
    paint();
    modTick = setInterval(paint, 1000);
  }

  /* Đưa tiêu điểm vào nút hành động: người dùng bàn phím không bị kẹt trên một trang
     không có gì focus được. */
  if (btn) btn.focus();
}
function noticeKickOnce(me) {
  if (!me) return;
  const at = Number(me.kickedAt) || 0;
  if (!at) return;
  if (Date.now() - at > 12 * 3600 * 1000) return;   // cũ quá: không còn liên quan
  const KEY = 'hcung_seen_kick_v1';
  let seen = 0;
  try { seen = Number(localStorage.getItem(KEY)) || 0; } catch { seen = 0; }
  if (seen >= at) return;
  try { localStorage.setItem(KEY, String(at)); } catch { /* không lưu được: vẫn báo */ }

  const reason = String(me.modReason || '').trim();
  showModeration({
    kind: 'kicked',
    reason: reason || 'Phiên đang dùng đã bị quản trị viên đóng.',
  });
}

function hideModeration() {
  clearInterval(modTick);
  modTick = null;
  const box = document.getElementById('mod-screen');
  if (box) box.remove();
  document.body.classList.remove('modded');
}

/**
 * Hỏi lại máy chủ xem gián hạn còn không.
 *
 * Gọi từ ba chỗ: nút "Thử lại" trên màn gián hạn, lúc hết giờ đếm ngược, và vòng kiểm
 * tra định kỳ khi đang học. Không có nó thì tài khoản được mở vẫn phải tải lại trang.
 */
async function recheckModeration() {
  if (typeof Accounts === 'undefined' || Accounts.offline) return;
  await Accounts.refresh();
  const mod = Accounts.moderation;
  if (!mod) {
    hideModeration();
    if (typeof hasSession === 'function' && hasSession()) {
      if (typeof enterSite === 'function') enterSite();
    } else if (typeof showGate === 'function') {
      showGate('login');
    }
    return;
  }
  showModeration(mod);
}

function gateMsg(text) {
  const m = document.getElementById('gate-msg');
  if (!m) return;
  m.textContent = text || '';
  m.hidden = !text;
}

/** Hai pane trong cổng: đăng nhập và đăng ký. Dùng lại đúng logic của `openAccount`. */
function gatePane(mode) {
  const body = document.getElementById('gate-body');
  if (!body) return;
  body.innerHTML = '';
  gateMsg('');

  const seg = el('div', 'seg gate-seg');
  [['login', 'Đăng nhập'], ['register', 'Tạo tài khoản']].forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (mode === id ? ' active' : ''), label);
    b.addEventListener('click', () => gatePane(id));
    seg.appendChild(b);
  });
  body.appendChild(seg);

  if (mode === 'register') return gateRegister(body);
  return gateLogin(body);
}

function gateLogin(body) {
  const box = el('div');
  box.innerHTML = `
    <label class="fld"><span>Tên đăng nhập</span>
      <input id="gk-u" autocomplete="username" maxlength="24" autofocus></label>
    <label class="fld"><span>Mật khẩu</span>
      <input id="gk-p" type="password" autocomplete="current-password"></label>
    <button class="btn primary wide" id="gk-go">Đăng nhập</button>`;
  body.appendChild(box);

  const go = async () => {
    const btn = $('#gk-go', box);
    btn.disabled = true;
    btn.textContent = 'Đang kiểm…';
    try {
      const u = await Accounts.login($('#gk-u', box).value, $('#gk-p', box).value);
      closeGate();
      Progress.data = null;
      enterSite();
      paintWho();
      toast('Chào ' + u.display, 'ok');
      noticeKickOnce(Accounts.current());
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Đăng nhập';

      /* Khoá / tạm khoá: hiện màn riêng có lý do và đồng hồ, thay vì một dòng chữ đỏ
         trong cổng đăng nhập. `pending` vẫn là thông báo trong cổng — nó là bước tiếp
         theo bình thường, không phải hình phạt. */
      if (e.moderation && e.moderation.kind !== 'pending') {
        if (typeof Accounts !== 'undefined') Accounts.moderation = e.moderation;
        showModeration(e.moderation);
        return;
      }

      gateMsg(e.code === 'pending'
        ? e.message + ' (thầy chưa duyệt)'
        : e.message);
    }
  };

  $('#gk-go', box).addEventListener('click', go);
  ['gk-u', 'gk-p'].forEach((id) => {
    $('#' + id, box).addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });

  /*
   * Chỉ tự focus ô tên đăng nhập khi nó **còn trống**.
   *
   * Khi quay lại từ màn "đã gửi đăng ký", tên đã được điền sẵn và ý định là gõ mật khẩu —
   * nhưng `setTimeout` cũ vẫn chạy sau 60ms và cướp focus về ô tên, buộc người dùng phải
   * Tab một lần nữa. Điều kiện `!inp.value` là đủ để phân biệt hai trường hợp.
   */
  setTimeout(() => {
    const i = $('#gk-u', box);
    if (!i) return;
    if (i.value) {
      const pw = $('#gk-p', box);
      if (pw) pw.focus();
      return;
    }
    i.focus();
  }, 60);
}

function gateRegister(body) {
  const box = el('div');
  box.innerHTML = `
    <label class="fld"><span>Tên đăng nhập</span>
      <input id="gr-u" autocomplete="username" maxlength="24" placeholder="3–24 ký tự, chữ thường"></label>
    <label class="fld"><span>Mật khẩu</span>
      <input id="gr-p" type="password" autocomplete="new-password" placeholder="ít nhất 6 ký tự"></label>
    <label class="fld"><span>Tên hiển thị</span>
      <input id="gr-d" maxlength="24" placeholder="Ví dụ: Minh Anh"></label>
    <label class="fld"><span>Lớp</span>
      <input id="gr-c" maxlength="10" placeholder="12A1, 12C12, 12D05"
             inputmode="text" autocapitalize="characters" style="text-transform:uppercase"></label>
    <button class="btn primary wide" id="gr-go">Gửi đăng ký</button>
    <p class="tiny" style="margin-top:10px">${(typeof Accounts !== 'undefined' && Accounts.offline)
      ? 'Máy chủ không phản hồi — tài khoản sẽ lưu trên máy này.'
      : 'Gửi xong phải chờ thầy duyệt mới đăng nhập được.'}</p>`;
  body.appendChild(box);

  $('#gr-go', box).addEventListener('click', async () => {
    const btn = $('#gr-go', box);
    btn.disabled = true;
    btn.textContent = 'Đang gửi…';
    try {
      const u = await Accounts.register({
        username: $('#gr-u', box).value,
        password: $('#gr-p', box).value,
        display: $('#gr-d', box).value,
        cls: $('#gr-c', box).value,
      });

      /* May chu khong phan hoi: tai khoan chi song tren may nay, khong ai duyet duoc.
         Cho vao hoc luon va noi that, thay vi bat cho mot luot duyet khong bao gio toi. */
      if (u.local) {
        closeGate();
        Progress.data = null;
        enterSite();
        paintWho();
        toast('Tạo tài khoản trên máy này · máy chủ chưa phản hồi', 'ok');
        return;
      }
      if (u.pending) {
        /*
         * Màn "đã gửi đăng ký" phải có đường quay lại.
         *
         * Bản trước báo "Duyệt xong thì quay lại đây đăng nhập" mà không có nút nào để quay
         * lại — người dùng bị kẹt, phải tải lại cả trang. Câu hướng dẫn không có phương tiện
         * để làm theo là một lỗi, không phải chi tiết nhỏ.
         */
        body.innerHTML = `
          <div class="gate-done">
            <div class="gate-done-i">⏳</div>
            <h3>Đã gửi đăng ký</h3>
            <p class="tiny">Tài khoản <b>@${esc(u.username)}</b> đang chờ thầy duyệt.</p>
            <p class="tiny">Duyệt xong thì quay lại đây đăng nhập.</p>
          </div>`;

        const back = el('button', 'btn primary wide', '← Quay lại đăng nhập');
        back.style.marginTop = '16px';
        back.addEventListener('click', () => {
          /* Điền sẵn tên đăng nhập vừa tạo — người dùng không phải gõ lại, và không gõ sai. */
          gatePane('login');
          const inp = document.getElementById('gk-u');
          if (inp) {
            inp.value = u.username;
            const pw = document.getElementById('gk-p');
            if (pw) pw.focus();
          }
        });
        body.appendChild(back);
        return;
      }

      closeGate();
      Progress.data = null;
      enterSite();
      toast('Đã tạo tài khoản · lớp ' + (u.cls || '—'), 'ok');
    } catch (e) {
      gateMsg(e.message);
      btn.disabled = false;
      btn.textContent = 'Gửi đăng ký';
    }
  });
}

/**
 * Vẽ hồ sơ trên thanh trên: tên, lớp, điểm.
 *
 * Gọi ở ba chỗ: sau khi khởi động, sau khi đăng nhập, sau khi đổi điểm. Một hàm duy nhất
 * để ba chỗ không thể hiện ba trạng thái khác nhau.
 *
 * Điểm hiện đủ **hai chữ số thập phân** — `0.06` chứ không phải `0.1`. Người học theo dõi
 * từng phần nhỏ sau mỗi câu; làm tròn là làm mất phản hồi.
 */
function paintWho() {
  const nameEl = document.getElementById('who-name');
  const clsEl = document.getElementById('who-class');
  if (!nameEl || !clsEl) return;

  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  if (!me) {
    nameEl.textContent = 'Khách';
    clsEl.textContent = 'chưa đăng nhập';
    nameEl.title = '';
    return;
  }

  nameEl.textContent = me.display || me.username || 'Khách';
  nameEl.title = me.display || '';

  /* Lớp: ưu tiên tên lớp đầy đủ từ danh sách, không có thì dùng mã. */
  let cls = '';
  if (typeof Accounts !== 'undefined' && Accounts.classOf) {
    const c = Accounts.classOf(me);
    if (c) cls = c.name || c.code || '';
  }
  if (!cls && me.cls) cls = 'Lớp ' + me.cls;

  clsEl.textContent = cls || 'chưa có lớp';
  clsEl.title = me.cls || '';
}

function boot() {
  /*
   * Cổng vào — phải đăng nhập trước khi thấy bất kỳ nội dung nào.
   *
   * ## Vì sao chặn ở đây, không phải ở từng tab
   *
   * Chặn rải rác trong từng hàm vẽ thì chỉ cần một chỗ quên là hở. Chặn ở `boot()` nghĩa
   * là **không có gì được vẽ** cho tới khi biết người dùng là ai: toàn bộ nội dung, bộ câu
   * hỏi, bảng xếp hạng, tiến độ — tất cả đều đi qua một cửa.
   *
   * ## Nhưng vẫn phải chịu được máy chủ chết
   *
   * Render ngủ sau 15 phút. Nếu chặn cứng thì cả lớp không học được vì một dịch vụ miễn phí.
   * Nên có **đường dự phòng**: tài khoản lưu tại máy (cùng cơ chế cũ) vẫn dùng được khi
   * máy chủ không trả lời. Cổng chặn người lạ, không chặn người có tài khoản trên máy này.
   */
  Progress.load();
  Proctor.start();

  $$('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    goTab(b.dataset.go === 'home' ? 'home' : b.dataset.go);
  }));

  const avatar = $('#avatar-btn');
  if (avatar) avatar.addEventListener('click', () => openAccount('login'));
  $$('[data-close]').forEach((b) => b.addEventListener('click', closeAccount));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAccount();
  });

  initScrollShadow();

  window.addEventListener('hashchange', () => {
    if (gateOpen()) return;
    fromHash();
    paint(false);
  });

  /* Trạng thái công khai — chạy trước cổng, để thông báo bảo trì vẫn hiện được. */
  if (typeof Status !== 'undefined') {
    Status.load().then((s) => {
      if (!s) return;
      if (s.maintenance) {
        document.body.appendChild(Status.curtain(s.note));
        setInterval(() => Status.load().then((x) => {
          if (!x || !x.maintenance) location.reload();
        }), 60000);
        return;
      }
      const bar = Status.banner(s.announcement);
      if (bar) {
        const header = document.querySelector('.topbar');
        if (header && header.parentNode) header.parentNode.insertBefore(bar, header.nextSibling);
      }
    });
  }

  /*
   * Trình tự khởi động:
   *   1. hỏi máy chủ xem có phiên còn sống không
   *   2. có phiên → mở cổng, vẽ trang
   *   3. không có → dựng màn đăng nhập, **không vẽ gì cả**
   */
  /*
   * Dựng cổng NGAY, trước khi hỏi máy chủ.
   *
   * `Accounts.init()` chờ tối đa 12 giây — khởi động lạnh Render có thể mất tới ~1 phút, 3 giây
   * sẽ bảo "mất mạng" giả. Nếu đợi nó xong mới
   * dựng cổng thì suốt 3 giây đó người dùng thấy một trang trống chỉ có thanh tab — và nếu
   * mạng chậm hơn, họ tưởng web hỏng.
   *
   * Dựng trước, rồi khi biết đã có phiên thì gỡ đi. Trường hợp có phiên sẵn: cổng nhấp nháy
   * một nhịp rất ngắn — chấp nhận được, vì nó nhanh hơn nhiều so với 3 giây trống.
   */
  const hasLocal = typeof Accounts !== 'undefined' && !!Accounts.current();
  if (!hasLocal) showGate('login');

  const ready = (typeof Accounts !== 'undefined')
    ? Accounts.init()
    : Promise.resolve({ online: false });

  ready.then(() => {
    if (typeof Accounts !== 'undefined') {
      const me = Accounts.current();
      const av = $('#avatar-initial');
      if (av) av.hidden = true;
      paintWho();

      /* Cổng đã dựng trước đó: cập nhật lại dòng trạng thái mạng cho đúng sự thật. */
      const net = document.getElementById('gate-net');
      if (net) {
        net.textContent = Accounts.offline
          ? 'Máy chủ không phản hồi — đang dùng tài khoản lưu trên máy này.'
          : 'Máy chủ đã kết nối. Điểm và bảng xếp hạng dùng chung.';
        net.className = Accounts.offline ? 'warn' : 'ok';
      }
    }

    /* Bị gián hạn: hiện lý do trước, đừng mở cổng đăng nhập. Token còn đó, chỉ là máy chủ
       từ chối — đẩy về màn đăng nhập sẽ khiến người học gõ lại mật khẩu vô ích. */
    if (typeof Accounts !== 'undefined' && Accounts.moderation) {
      showModeration(Accounts.moderation);
      return;
    }

    if (!hasSession()) {
      if (!document.getElementById('gate')) showGate('login');
      return;
    }

    closeGate();
    enterSite();

    /* Bị đứt phiên trước đó: báo đúng một lần trên máy này, kèm lý do thầy đã ghi. */
    noticeKickOnce(Accounts.current());

    /* Kiểm định kỳ: thầy bấm khoá trong lúc em đang học thì màn hình phải đổi trong vòng
       một phút, kèm lý do — chứ không đợi tới lần tải trang sau. 60 giây là mức cân bằng
       giữa độ trễ phát hiện và số request mỗi lớp gửi lên Render. */
    setInterval(() => {
      if (document.hidden) return;
      if (typeof Accounts === 'undefined' || Accounts.offline) return;
      /* Không còn token nghĩa là phiên đã hết (quá 5 phút không thao tác, hoặc bị đá ở
         máy khác). Trước đây chỉ `return`, nên trang cũ đứng nguyên và người dùng tưởng
         mình vẫn đăng nhập. Đang làm đề thì bỏ qua: đồng hồ đề đã gia hạn phiên mỗi giây. */
      if (!Accounts.token()) {
        if (State.exam) return;
        Accounts.clear();
        Progress.data = null;
        const v = document.getElementById('view');
        if (v) v.innerHTML = "";
        if (typeof showGate === 'function') showGate('login');
        return;
      }
      Accounts.refresh().then(() => {
        /* Bị đá vì đăng nhập ở máy khác: màn riêng, lý do riêng. Không dùng chung màn
           "bị khoá" — hai chuyện khác nhau, và người học cần biết mình có bị xử lý hay không. */
        if (Accounts.kicked) {
          /* Dùng chung màn gián hạn nhưng với `kind: 'kicked'` — nó đã có sẵn biểu tượng,
             tiêu đề và nút "Đăng nhập lại" đúng cho trường hợp này. Viết màn mới sẽ là
             hai chỗ phải sửa mỗi lần đổi câu chữ. */
          showModeration({
            kind: 'kicked',
            reason: 'Tài khoản vừa đăng nhập ở thiết bị khác. Máy này đã bị đóng phiên.',
          });
          return;
        }
        if (Accounts.moderation) showModeration(Accounts.moderation);
      }).catch(() => { /* mất mạng: lần sau thử tiếp */ });
    }, 60000);
  });
}

/** Có ai đang đăng nhập không — ở tầng máy chủ hay tầng máy này. */
function hasSession() {
  if (typeof Accounts === 'undefined') return true;   // không có module tài khoản: để web mở
  return !!Accounts.current();
}

/** Cổng đang mở (chưa vào web). Dùng để chặn `hashchange` vẽ trộm nội dung. */
function gateOpen() {
  const g = document.getElementById('gate');
  return !!g && !g.hidden;
}

/** Vào web lần đầu: vẽ trang, phát thưởng đăng nhập, nối hàng đợi điểm. */
function enterSite() {
  const bonus = Progress.loginBonus();
  if (bonus > 0) toast('Đăng nhập hôm nay: +' + bonus.toFixed(2) + ' điểm', 'ok');

  fromHash();
  paint();
  paintPoints();

  if (typeof Accounts !== 'undefined' && !Accounts.offline) ServerSync.resume();
  if (State.view === 'board') paint(false);
}


window.addEventListener('DOMContentLoaded', boot);
