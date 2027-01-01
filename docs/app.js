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

function leaveActivity() {
  clearInterval(window.__qt);
  clearInterval(window.__et);
  clearInterval(window.__st);
  Object.assign(State, { question: null, wrongMode: false, reviewQueue: null, answered: false,
    exam: null, sprint: null, sprintAnswers: {}, sprintStarted: 0 });
}

function go(track, subject, stage) {
  leaveActivity();
  Object.assign(Nav, { tab: 'home', track: track || '', subject: subject || '', stage: stage || '' });
  paint();
}

function goTab(tab) {
  leaveActivity();
  Object.assign(Nav, { tab, track: '', subject: '', stage: '' });
  paint();
}

function hashOf() {
  if (Nav.tab === 'library') return Revision.url();
  if (Nav.tab !== 'home') return '#' + Nav.tab;
  const p = ['#' + (Nav.track || 'home')];
  if (Nav.subject) p.push(Nav.subject);
  if (Nav.stage) p.push(Nav.stage);
  return p.join('/');
}

/* Các tab phụ mở được bằng hash. `progress` đã bỏ khỏi danh sách này vì nút của nó
   đang ẩn (xem index.html). Muốn bật lại: thêm 'progress' vào đây VÀ bỏ `hidden` ở nút. */
const TABS_HIDDEN = ['progress'];
const TABS = ['board', 'arena', 'english', 'gopy', 'profile', 'library'];

function fromHash() {
  const raw = (location.hash || '#home').replace(/^#/, '');
  const [first, subject, stage] = raw.split('/');

  if (TABS.includes(first)) {
    if (first === 'library') Revision.route(subject, stage);
    Nav.tab = first;
    Nav.track = '';
    Nav.subject = '';
    Nav.stage = '';
    return;
  }

  Nav.tab = 'home';
  Nav.track = Object.hasOwn(TRACKS, first) ? first : '';
  Nav.subject = Nav.track && TRACKS[first].subjects.includes(subject) ? subject : '';
  Nav.stage = Nav.subject && stagesFor(Nav.track).some(s => s.id === stage) ? stage : '';
  if (Nav.stage === 'advanced' && !Progress.state(Nav.subject).advancedOpen) Nav.stage = 'basic';
}

/**
 * Vẽ trang. Bốn tab phụ (vinh danh, đấu trường, tiếng Anh, tiến độ) đi thẳng, không qua
 * lộ trình; tab Học mới đi theo ba tầng khối → môn → bước.
 */
function paint(push = true) {
  const v = $('#view');
  v.innerHTML = '';

  const tab = Nav.tab || 'home';
  $$('.tab').forEach(t => {
    const selected = t.dataset.go === (tab === 'library' ? 'home' : tab);
    t.classList.toggle('active', selected);
    t.setAttribute('aria-selected', String(selected));
  });
  v.classList.toggle('dashboard', tab === 'home' && !Nav.track);
  v.dataset.page = tab;
  /* Đang làm đề thì thanh trên thu lại (app.css, `body.exam-mode`): mỗi pixel dành cho
     thanh tab là một pixel lấy của câu hỏi. */
  document.body.classList.toggle('exam-mode', !!State.exam);

  if (tab === 'board') renderBoard(v);
  else if (tab === 'library') Revision.show(v);
  else if (tab === 'profile') renderProfile(v);
  else if (tab === 'arena') renderArena(v);
  else if (tab === 'english') renderEnglish(v);
  else if (tab === 'progress') renderProgress(v);
  else if (tab === 'gopy') renderFeedback(v);
  else render(v);

  if (push) {
    const want = hashOf();
    if (location.hash !== want) {
      if (location.hash) history.pushState(null, '', want);
      else history.replaceState(null, '', want);
    }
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

/* ─────────────────────────────────────────────── tầng 2: môn */

function renderSubjects(root) {
  const t = TRACKS[Nav.track];
  crumb(root, [
    { text: 'Trang chủ', go: () => go('', '', '') },
    { text: t.name },
  ]);

  root.appendChild(el('div', 'sect-title',
    `<h2>${esc(t.name)}</h2><span class="sub">chọn môn để vào bài</span>`));

  if (t.term) Revision.link(root, t.term);
  const grid = el('div', 'subj-grid');
  t.subjects.forEach((id) => {
    const s = Progress.state(id);
    /*
     * Đếm theo học kỳ, không đếm toàn bộ. Trước đây ô môn ghi "12 bài" trong khi lộ trình
     * HK2 chỉ có 0 câu HK2 — con số đó chỉ đúng khi mở Tổng hợp, còn ở HK1/HK2 nó nói dối.
     */
    const pool = Nav.track === 'tn' ? examPool(id) : Data.questionsFor(id, t.term);
    const inTerm = pool.length;
    const lessons = new Set(pool.map(q => q.topic?.trim()).filter(Boolean)).size;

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

  if (State.exam) return renderExamPaper(root);
  /* Khi đang làm một câu, màn hình chỉ còn câu đó. Các lựa chọn thuộc màn trước — để
     chúng lại phía trên là thứ làm trang rối. */
  if (State.question && State.question.subject === subj
      && (Nav.stage === 'lesson' || Nav.stage === 'chapter')) {
    return renderLessonFocus(root, subj, Nav.stage);
  }

  crumb(root, [
    { text: 'Trang chủ', go: () => go('', '', '') },
    { text: t.name, go: () => go(Nav.track, '', '') },
    { text: sname(subj) },
  ]);

  const head = el('div', 'sect-title');
  head.innerHTML = `<h2>${esc(sname(subj))} · ${esc(t.name)}</h2>
    <span class="sub"><span data-current-points>${currentPoints().toFixed(2)}</span> điểm · ${st.lessons} bài · cao nhất ${st.best.toFixed(2)}/10</span>`;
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
  const back = el('button', 'btn ghost sm', stage === 'lesson' ? 'Danh sách bài' : 'Danh sách chương');
  back.addEventListener('click', closeLesson);
  head.appendChild(back);

  const queue = State.reviewQueue;
  const title = el('span', 'focus-title');
  title.textContent = queue
    ? `${State.wrongMode ? 'Ôn câu sai' : me.topic} · ${queue.index + 1}/${queue.items.length}`
    : me.topic || sname(subj);
  head.appendChild(title);

  if (!queue || queue.index + 1 < queue.items.length) {
    const next = el('button', 'btn sm', queue ? 'Câu tiếp' : 'Câu khác');
    next.addEventListener('click', () => queue ? advanceReview() : openLesson(subj, me.topic));
    head.appendChild(next);
  }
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
  const wrongN = reviewQuestions(subj).length;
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

// Nhãn và danh sách dùng cùng bộ lọc: không tính môn khác, học kỳ khác hay id đã bỏ.
function reviewQuestions(subj) {
  const term = TRACKS[Nav.track]?.term || '';
  const byId = new Map(Data.questionsFor(subj, term).map((q) => [q.id, q]));
  return Progress.wrongList().filter((w) => w.subject === subj)
    .map((w) => byId.get(w.id)).filter(Boolean);
}

function closeLesson() {
  clearInterval(window.__qt);
  State.question = null;
  State.reviewQueue = null;
  State.wrongMode = false;
  paint(false);
}

function showLessonQuestion(q) {
  State.question = q;
  State.answered = false;
  State.started = Date.now();
  paint(false);
}

function openWrongReview(subj) {
  const items = reviewQuestions(subj);
  if (!items.length) { toast('Không còn câu sai trong phần này.', 'ok'); return; }
  // Chốt một lượt. Câu sai lại vẫn ở trong sổ, không quay vòng vô hạn ở lượt này.
  State.wrongMode = true;
  State.reviewQueue = { items, index: 0, correct: 0 };
  showLessonQuestion(items[0]);
}

function advanceReview() {
  const queue = State.reviewQueue;
  if (!queue) return;
  if (++queue.index < queue.items.length) return showLessonQuestion(queue.items[queue.index]);
  const remaining = State.wrongMode ? reviewQuestions(State.question.subject).length : 0;
  toast(`Đúng ${queue.correct}/${queue.items.length} câu.` + (remaining ? ` Còn ${remaining} câu cần ôn.` : ''), 'ok');
  closeLesson();
}

function openLesson(subj, topic) {
  const term = TRACKS[Nav.track]?.term || '';
  const items = Data.questionsFor(subj, term).filter((q) => q.topic?.trim() === topic.trim());
  if (!items.length) { toast('Bài này chưa có câu cho học kỳ đang chọn', 'bad'); return; }
  State.wrongMode = false;
  if (Nav.stage === 'chapter') {
    State.reviewQueue = { items, index: 0, correct: 0 };
    return showLessonQuestion(items[0]);
  }
  State.reviewQueue = null;
  const pool = items.length > 1 ? items.filter((q) => q.id !== State.question?.id) : items;
  showLessonQuestion(pool[Math.floor(Math.random() * pool.length)]);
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
    if (q.revision) return Revision.supplement(host, q.supplement);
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
        b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', `Ý ${s.key}: ${b.textContent}`);
        b.addEventListener('click', () => {
          marks[s.key] = v === 'D' ? 'Đ' : 'S';
          $$('.tf-b', tg).forEach((n) => {
            n.classList.toggle('on', n === b);
            n.setAttribute('aria-pressed', String(n === b));
          });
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
    inp.setAttribute('aria-label', 'Đáp án câu hỏi');
    card.appendChild(inp);
    const act = el('div', 'q-actions');
    const goBtn = el('button', 'btn primary', 'Trả lời');
    goBtn.addEventListener('click', () => {
      if (!inp.value.trim()) { toast('Chưa nhập đáp án', 'bad'); return; }
      answer(inp.value.trim());
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) goBtn.click(); });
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
  $$('button, input', card).forEach((n) => { n.disabled = true; });
  if (ok && State.reviewQueue) State.reviewQueue.correct += 1;

  if (q.type === 'mcq') {
    $$('.opt', card).forEach((n) => {
      const k = $('.opt-key', n).textContent.trim();
      if (k === Grade.letter(q.answer)) n.classList.add('right');
      else if (k === given) n.classList.add('wrong');
    });
  }

  const fb = Practice.feedback(q, given, ok);
  card.appendChild(fb);

  const got = Progress.finishLesson(q.subject, q.topic, ok);
  /* Sổ câu sai: ghi khi sai, gỡ khi đã làm đúng lại. Không ghi gì cho câu làm đúng
     ngay lần đầu — sổ chỉ để dành cho câu còn yếu. */
  if (ok) Progress.clearWrong(q.id, q.subject, q.topic);
  else Progress.markWrong(q, q.subject, q.topic);
  if (got > 0) {
    toast('+' + got.toFixed(2) + ' điểm tích luỹ · xong bài', 'ok');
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
  if (State.reviewQueue) {
    const { items, index } = State.reviewQueue;
    const next = el('button', 'btn primary', index + 1 < items.length ? 'Câu tiếp theo' : 'Kết thúc lượt ôn');
    next.addEventListener('click', advanceReview);
    act.appendChild(next);
  } else {
    const next = el('button', 'btn primary', 'Câu khác cùng bài');
    next.addEventListener('click', () => openLesson(q.subject, q.topic));
    act.appendChild(next);
  }
  const other = el('button', 'btn ghost', State.reviewQueue ? 'Thoát lượt ôn' : 'Bài khác');
  other.addEventListener('click', closeLesson);
  act.appendChild(other);
  card.appendChild(act);

  paintPoints(fb);
}

/* ─────────────────────────────────────────────── đề thi */

function renderExamStage(box, subj, stage) {
  if (State.exam) return renderExamPaper(box);
  renderExamDraft(box);
  if (Nav.track === 'tn') return renderExamGenerator(box, subj, stage);
  const picker = el('section', 'paper-picker');
  picker.setAttribute('aria-label', 'Chọn đề');
  box.appendChild(picker);
  loadPapers(picker, subj, stage, TRACKS[Nav.track]?.term || '');
}

async function loadPapers(box, subj, stage, term) {
  const st = Progress.state(subj);
  if (stage === 'advanced' && !st.advancedOpen) {
    box.innerHTML = `<div class="empty"><h3>Chưa mở đề nâng cao</h3>
      <p>Đạt 8,5/10 ở một đề cơ bản môn ${esc(sname(subj))} để mở. Hiện còn thiếu ${st.need.toFixed(2)} điểm.</p></div>`;
    return;
  }
  const request = box.paperRequest = Symbol();
  const matches = (p) => p.subject === subj && p.tier === stage;
  // Dùng mục lục có sẵn, chỉ tải tệp đề đầy đủ sau khi chọn. Nguồn không có mục lục vẫn mở được.
  let rows = Data.index().filter(matches);
  if (!rows.length || rows.some((p) => !p.count)) {
    box.innerHTML = '<p role="status" class="tiny">Đang tải danh sách đề…</p>';
    try {
      rows = (await Data.loadPapers(subj)).filter(matches);
    } catch (e) {
      if (box.paperRequest !== request) return;
      box.innerHTML = `<div class="empty"><h3>Không tải được đề</h3><p>${esc(e.message)}</p></div>`;
      const retry = el('button', 'btn', 'Tải lại đề');
      retry.addEventListener('click', () => loadPapers(box, subj, stage, term));
      box.appendChild(retry);
      return;
    }
  }
  if (box.paperRequest === request) PaperPicker.render(box, rows, subj, stage, term);
}

function renderExamGenerator(box, subj, stage) {
  const st = Progress.state(subj);
  if (stage === 'advanced' && !st.advancedOpen) {
    box.appendChild(el('div', 'empty',
      `<h3>Chưa mở đề nâng cao</h3><p>Đạt 8,5/10 ở một đề cơ bản môn ${esc(sname(subj))} để mở.
         Hiện tại ${st.best.toFixed(2)}/10, còn thiếu ${st.need.toFixed(2)}.</p>`));
    return;
  }
  const pool = examPool(subj);
  const bar = el('section', 'gen-bar practice-generator');
  bar.innerHTML = `<div class="gen-intro"><h3>Tạo đề ngẫu nhiên</h3>
    <p>${pool.length} câu môn ${esc(sname(subj))} có thể dùng để tạo đề.
    ${stage === 'advanced' ? 'Ưu tiên câu đúng/sai và trả lời ngắn.' : 'Mỗi câu chỉ xuất hiện một lần.'}</p></div>`;
  const lengths = [10, 20, 30, 40];
  if (State.genCount > pool.length) State.genCount = lengths.filter((n) => n <= pool.length).pop() || 10;
  const group = (name, cls, options, key) => {
    const row = el('div', 'pick-row ' + cls);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', name);
    const buttons = [];
    const update = () => {
      for (const [b, value] of buttons) {
        b.classList.toggle('on', State[key] === value);
        b.setAttribute('aria-pressed', String(State[key] === value));
      }
    };
    for (const [value, text, disabled] of options) {
      const b = el('button', 'pick pick-sm', text);
      b.disabled = !!disabled;
      b.addEventListener('click', () => { State[key] = value; update(); });
      row.appendChild(b);
      buttons.push([b, value]);
    }
    update();
    bar.appendChild(row);
  };
  group('Số câu', 'size-row', lengths.map((n) => [n, `${n} câu`, n > pool.length]), 'genCount');
  group('Thứ tự lựa chọn', 'shuffle-row', [[true, 'Đảo đáp án'], [false, 'Giữ nguyên']], 'genShuffle');
  const goBtn = el('button', 'btn primary', 'Tạo đề');
  goBtn.disabled = pool.length < State.genCount;
  goBtn.addEventListener('click', () => generateExam(subj, stage));
  bar.appendChild(goBtn);
  box.appendChild(bar);
  const alt = el('div', 'practice-alt');
  const available = Data.index().filter((p) => p.subject === subj && p.tier === stage).length;
  if (available) {
    alt.appendChild(el('p', 'tiny', `${available} đề ${stage === 'advanced' ? 'nâng cao' : 'cơ bản'} trong mục Tổng hợp.`));
    const btn = el('button', 'btn ghost', 'Xem đề có sẵn');
    btn.addEventListener('click', () => go('tonghop', subj, stage));
    alt.appendChild(btn);
    box.appendChild(alt);
  }
}

// Chỉ bốc câu có đủ hình. Câu thiếu hình vẫn nằm trong bài/chương để đối chiếu.
function examPool(subject, sprint = false) {
  return Data.questionsFor(subject).filter((q) => (!sprint || q.type !== 'true_false')
    && (!q.needsFigure || figureIsMarkup(q.figure) || window.TABLE_FIX?.[q.id]));
}

/**
 * Sinh đề ngẫu nhiên.
 *
 * Hai việc phải làm đúng:
 *   1. đảo vị trí đáp án — nếu không, học sinh nhớ "câu này B" chứ không nhớ kiến thức
 *   2. không lặp câu trong cùng một đề — một đề có hai câu giống nhau là lỗi rõ ràng
 */
function generateExam(subj, tier) {
  let pool = examPool(subj);

  if (tier === 'advanced') {
    /* đề nâng cao: ưu tiên dạng khó, nhưng vẫn cần đủ mcq để không vỡ bố cục */
    const hard = pool.filter((q) => q.type !== 'mcq');
    const easy = pool.filter((q) => q.type === 'mcq');
    const want = State.genCount;
    const nHard = Math.min(hard.length, Math.max(Math.round(want * 0.5), want - easy.length));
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
function prepareForExam(q, shuffle, savedOrder) {
  const copy = JSON.parse(JSON.stringify(q));
  if (q.type !== 'mcq' || !q.options) return copy;
  const keys = Object.keys(q.options).sort();
  // Đảo khoá gốc, không tìm theo nội dung: hai lựa chọn có thể có cùng chuỗi.
  const order = savedOrder !== undefined ? [...savedOrder] : shuffle ? pick(keys, keys.length) : keys;
  const correct = keys.includes(q.answer) ? q.answer : Grade.letter(q.answer);
  if (order.length !== keys.length || order.slice().sort().join('') !== keys.join('') || !keys.includes(correct)) {
    throw new Error('Các lựa chọn của câu hỏi đã thay đổi.');
  }
  copy.options = Object.fromEntries(keys.map((key, i) => [key, q.options[order[i]]]));
  copy.answer = keys[order.indexOf(correct)];
  copy.optionOrder = order.join('');
  return copy;
}

/* ── làm bài ─────────────────────────────────────────────────── */

function renderExamDraft(root) {
  const d = ExamDraft.read();
  if (!d || (Nav.subject && Nav.subject !== d.subject)) return;
  const card = el('section', 'card exam-draft');
  card.innerHTML = `<h3>${esc(d.title)}</h3>
    <p class="tiny">Đã trả lời ${d.answered}/${d.total} câu · Lưu trên máy này lúc ${esc(new Date(d.updated).toLocaleString('vi-VN'))}</p>`;
  const actions = el('div', 'q-actions');
  const resume = el('button', 'btn primary', 'Tiếp tục làm bài');
  resume.addEventListener('click', async () => {
    resume.disabled = true;
    resume.textContent = 'Đang mở đề…';
    try { await resumeExamDraft(); }
    finally { resume.disabled = false; resume.textContent = 'Tiếp tục làm bài'; }
  });
  const discard = el('button', 'btn ghost', 'Bỏ bản nháp');
  discard.addEventListener('click', () => {
    if (!confirm('Bỏ bài đang làm? Các câu đã trả lời trong bản nháp sẽ bị xoá.')) return;
    if (ExamDraft.clear(d)) card.remove();
    else toast('Bản nháp đã thay đổi hoặc không thể xoá. Hãy tải lại trang.', 'bad');
  });
  actions.append(resume, discard);
  card.appendChild(actions);
  root.appendChild(card);
}

async function restorePaper(d) {
  if (d.track === 'library') return Revision.restore(d);
  if (!TRACKS[d.track]?.subjects.includes(d.subject) || !!d.generated !== (d.track === 'tn')) return null;
  if (d.stage === 'advanced' && !Progress.state(d.subject).advancedOpen) return null;
  if (!d.generated) {
    const papers = await Data.loadPapers(d.subject);
    const paper = papers.find((p) => p.id === d.id && p.subject === d.subject && p.tier === d.stage);
    return paper && paper.questions.length === d.total && paper.questions.every((q, i) => q.id === d.ids[i]) ? paper : null;
  }
  if (!d.id.startsWith('gen-' + d.subject + '-') || ![10, 20, 30, 40].includes(d.total)) return null;
  const bank = new Map(Data.questionsFor(d.subject).map((q) => [q.id, q]));
  if (!d.ids.every((id) => bank.has(id))) return null;
  const questions = d.ids.map((id, i) => prepareForExam(bank.get(id), false, d.orders[i]));
  return { id: d.id, title: d.title, subject: d.subject, term: 'tn', tier: d.stage,
    author: 'Tạo tự động', questions, generated: true };
}

async function resumeExamDraft() {
  const draft = ExamDraft.read();
  if (!draft) { toast('Không tìm thấy bản nháp trên máy này.', 'bad'); return; }
  const owner = Progress.storageKey();
  const route = hashOf();
  try {
    const paper = await restorePaper(draft);
    if (owner !== Progress.storageKey() || route !== hashOf() || State.exam) return;
    const latest = ExamDraft.read();
    if (!latest || latest.id !== draft.id || latest.started !== draft.started) return;
    if (!paper) { toast('Bộ đề đã thay đổi. Hãy chọn đề khác.', 'bad'); return; }
    if (paper.revision) {
      Revision.route(paper.period, paper.subject);
      Object.assign(Nav, { tab:'library', track:'', subject:'', stage:'' });
    } else Object.assign(Nav, { tab: 'home', track: draft.track, subject: draft.subject, stage: draft.stage });
    startExam(paper, latest);
  } catch (e) { toast(e.message || 'Không mở được đề. Hãy thử lại.', 'bad'); }
}

function saveExamDraft(replace = false) {
  const exam = State.exam;
  if (!exam) return;
  const ok = ExamDraft.save(exam, replace);
  if (!ok && !exam.warned) {
    exam.warned = true;
    toast('Không lưu được bản nháp. Đừng đóng trang trước khi nộp.', 'bad');
  }
  return ok;
}

window.addEventListener('pagehide', () => saveExamDraft());
window.addEventListener('visibilitychange', () => { if (document.hidden) saveExamDraft(); });

function startExam(paper, draft = null) {
  if (!paper?.questions?.length) { toast('Đề này chưa có câu hỏi.', 'bad'); return; }
  if (paper.tier === 'advanced' && !Progress.state(paper.subject).advancedOpen) {
    toast('Đạt 8,5/10 ở đề cơ bản để mở đề nâng cao.', 'bad');
    return;
  }
  const old = ExamDraft.read();
  if (!draft && old && Object.values(old.answers).some(Boolean)
      && !confirm(`Bắt đầu đề mới sẽ thay bản nháp “${old.title}”. Tiếp tục?`)) return;
  const answers = {};
  Proctor.reset();
  if (draft) {
    for (const q of paper.questions) {
      const value = draft.answers[q.id];
      if (typeof value !== 'string') continue;
      if (q.type === 'mcq' && !Object.hasOwn(q.options, value)) continue;
      if (q.type === 'true_false' && !/^[ĐS?]{4}$/.test(value)) continue;
      answers[q.id] = value;
    }
    for (const key of ['hidden', 'copy', 'paste']) {
      const n = draft.signals?.[key];
      if (Number.isSafeInteger(n) && n > 0) Proctor.signals[key] = n;
    }
    Proctor.signals.automation ||= !!draft.signals?.automation;
  }
  State.exam = { paper, answers, started: draft?.started || Date.now(), track: paper.revision ? 'library' : Nav.track,
    owner: Progress.storageKey(), saved: !!draft };
  saveExamDraft(!draft);
  paint();
  if (draft) goToQuestion(Math.max(0, paper.questions.findIndex((q) => !Grade.answered(q, answers[q.id]))));
}

function goToQuestion(index) {
  const item = document.getElementById('exam-q-' + index);
  if (!item) return;
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: 'start', behavior: 'auto' });
}

// Chung một bộ điều khiển cho đề, đề khôi phục và đấu trường.
function renderPaperQuestion(q, i, value, record) {
  const item = el('section', 'card pq');
  item.id = 'exam-q-' + i;
  item.tabIndex = -1;
  item.setAttribute('aria-label', `Câu ${i + 1}`);
  const label = { mcq: 'Trắc nghiệm', true_false: 'Đúng/Sai', short_answer: 'Ngắn' }[q.type];
  item.innerHTML = `<div class="pq-top"><span class="badge">Câu ${i + 1}</span>
    <span class="badge">${esc(label || q.type)}</span></div>`;
  const stem = el('div', 'stem');
  stem.textContent = q.stem;
  item.appendChild(stem);
  mountFigure(item, q);

  function choices(host, options, selected, change, statement) {
    const buttons = [];
    function select(key) {
      for (const [value, b] of buttons) {
        b.classList.toggle(statement ? 'on' : 'picked', value === key);
        b.setAttribute('aria-pressed', String(value === key));
      }
    }
    for (const [key, text] of Object.entries(options)) {
      const b = el('button', statement ? 'tf-b' : 'opt');
      if (statement) {
        b.textContent = text;
        b.setAttribute('aria-label', `Câu ${i + 1}, ý ${statement}: ${text}`);
      } else {
        b.innerHTML = `<span class="opt-key">${esc(key)}</span><span class="opt-txt">${esc(text)}</span>`;
      }
      b.addEventListener('click', () => { select(key); change(key); });
      buttons.push([key, b]);
      host.appendChild(b);
    }
    select(selected);
  }

  if (q.type === 'mcq') {
    const opts = el('div', 'opts');
    choices(opts, q.options || {}, value, record);
    item.appendChild(opts);
  } else if (q.type === 'true_false') {
    const list = el('div', 'tf-list');
    const marks = q.statements.map((_, j) => value?.[j] || '?');
    q.statements.forEach((s, j) => {
      const row = el('div', 'tf-row');
      row.appendChild(el('span', 'itxt', `<b>${esc(s.key)})</b> ${esc(s.text)}`));
      const toggle = el('div', 'tf-toggle');
      choices(toggle, { Đ: 'Đúng', S: 'Sai' }, marks[j], (mark) => {
        marks[j] = mark;
        record(marks.join(''));
      }, s.key);
      row.appendChild(toggle);
      list.appendChild(row);
    });
    item.appendChild(list);
  } else {
    const inp = el('input', 'short-in');
    inp.placeholder = 'Nhập đáp án…';
    inp.type = 'text';
    inp.setAttribute('aria-label', `Đáp án câu ${i + 1}`);
    inp.value = value || '';
    inp.addEventListener('input', () => record(inp.value.trim()));
    item.appendChild(inp);
  }
  typeset(item);
  return item;
}

function renderExamPaper(box) {
  const exam = State.exam;
  const { paper, answers } = exam;
  const qs = paper.questions;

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
      $$('.a4-q-stem', area).forEach((stem, i) => mountFigure(stem, paper.questions[i]));
      typeset(area);
      PaperA4.print();
      toast('Đang mở hộp thoại in — chọn "Lưu thành PDF" nếu muốn giữ', 'ok');
    });
  }

  const nav = el('details', 'exam-nav');
  const summary = el('summary');
  const numbers = el('div', 'pick-row');
  nav.append(summary, numbers);
  box.appendChild(nav);
  const count = el('button', 'submit-count');
  count.id = 'live-count';
  const done = qs.map((q) => Grade.answered(q, answers[q.id]));
  const buttons = [];
  function updateCount() {
    const n = done.filter(Boolean).length;
    count.textContent = `${n}/${qs.length} câu`;
    const action = n === qs.length ? 'Về câu đầu' : 'Đến câu chưa trả lời';
    count.title = action;
    count.setAttribute('aria-label', `Đã trả lời ${n}/${qs.length} câu. ${action}`);
    summary.textContent = `Danh sách câu · ${n === qs.length ? 'Đã làm đủ' : 'Còn ' + (qs.length - n) + ' câu'}`;
  }
  function mark(i) {
    buttons[i].classList.toggle('on', done[i]);
    buttons[i].setAttribute('aria-label', `Câu ${i + 1}, ${done[i] ? 'đã trả lời' : 'chưa trả lời'}`);
  }
  count.addEventListener('click', () => goToQuestion(Math.max(0, done.indexOf(false))));
  const body = el('div', 'paper-body');
  qs.forEach((q, i) => {
    const number = el('button', 'pick pick-sm', String(i + 1));
    number.addEventListener('click', () => { nav.open = false; goToQuestion(i); });
    numbers.appendChild(number);
    buttons.push(number);
    mark(i);
    body.appendChild(renderPaperQuestion(q, i, answers[q.id], (value) => {
      if (State.exam !== exam) return;
      answers[q.id] = value;
      const complete = Grade.answered(q, value);
      if (done[i] !== complete) { done[i] = complete; mark(i); updateCount(); }
      saveExamDraft();
    }));
  });
  updateCount();
  box.appendChild(body);

  const foot = el('div', 'paper-submit');
  foot.appendChild(el('span', 'tiny', 'Bấm bộ đếm để đến câu chưa trả lời.'));
  foot.appendChild(count);
  const back = el('button', 'btn ghost', 'Quay lại');
  back.addEventListener('click', () => {
    if (!saveExamDraft() && !confirm('Không lưu được bản nháp. Vẫn rời bài?')) return;
    clearInterval(window.__et);
    State.exam = null;
    paint(false);
  });
  const goBtn = el('button', 'btn primary', 'Nộp bài');
  goBtn.addEventListener('click', () => submitExam(goBtn));
  foot.append(back, goBtn);
  box.appendChild(foot);

  const timer = head.querySelector('#exam-timer');
  function tick() {
    if (State.exam !== exam || !timer.isConnected) { clearInterval(window.__et); return; }
    timer.textContent = fmtTime(Math.max(0, Math.floor((Date.now() - exam.started) / 1000)));
    if (typeof Accounts !== 'undefined' && Accounts.touch) Accounts.touch();
  }
  clearInterval(window.__et);
  window.__et = setInterval(tick, 1000);
  tick();
}

function submitExam(btn) {
  const exam = State.exam;
  if (!exam || btn.disabled || exam.owner !== Progress.storageKey()) return;
  const { paper, answers } = exam;
  const { raw, correct, answered, detail } = Grade.paper(paper.questions, answers);
  const unanswered = detail.length - answered;
  if (unanswered && !confirm(`Còn ${unanswered} câu chưa trả lời đủ. Vẫn nộp?`)) {
    goToQuestion(detail.findIndex((d) => !d.complete));
    return;
  }
  btn.disabled = true;
  clearInterval(window.__et);
  const ai = Proctor.flagged();
  const paid = Progress.load().papers[paper.id]?.paid;
  const { outOf10, deducted } = paper.practiceOnly ? { outOf10:round2(raw), deducted:0 } : Progress.recordPaper(
    paper.id, paper.subject, paper.tier, raw, ai, paper.title,
  );
  const got = paper.practiceOnly ? 0 : Progress.finishPaper(paper.id, outOf10);
  const st = Progress.state(paper.subject);
  if (got > 0) Progress.addBoardPoints(paper.subject, outOf10);
  if (paper.generated) Progress.reviewAnswers(detail);
  // Cùng id để làm lại chỉ cải thiện mốc mở đề, không nhận thêm điểm.
  if (!paper.practiceOnly) ServerSync.push({ id: 'paper:' + paper.id, kind: 'paper', subject: paper.subject, value: got }, { best: st.best });
  ExamDraft.clear({ id: paper.id, started: exam.started });
  State.exam = null;
  document.body.classList.remove('exam-mode');

  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả</h2>'));
  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${outOf10.toFixed(2)}<span>/10</span></div>
    <div class="result-meta">
      <p><b>${correct}/${detail.length}</b> câu đúng · ${answered - correct} sai · ${unanswered} chưa làm đủ</p>
      ${ai && !paper.practiceOnly ? `<p class="tiny" style="color:var(--bad)">Trừ 40% do ${esc(Proctor.reason() || 'tín hiệu giám sát')}
        · mất ${deducted.toFixed(2)} điểm</p>` : ''}
      ${got > 0 ? `<p class="tiny" style="color:var(--ok)">+${got.toFixed(2)} điểm tích luỹ</p>`
        : `<p class="tiny">${paper.practiceOnly ? 'Luyện riêng từng phần không tính điểm xếp hạng.' : paid ? 'Đề này đã được tính điểm tích luỹ.' : 'Lượt này không có điểm tích luỹ.'}</p>`}
      <p class="tiny">Cao nhất môn này trên đề cơ bản: ${st.best.toFixed(2)}/10
        ${st.advancedOpen ? '· đã mở đề nâng cao' : '· còn thiếu ' + st.need.toFixed(2)}</p>
    </div>`;
  root.appendChild(head);
  renderReview(root, detail);
  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Đề khác');
  again.addEventListener('click', () => paint(false));
  const board = el('button', 'btn', 'Bảng vinh danh');
  board.addEventListener('click', () => goTab('board'));
  act.append(again, board);
  root.appendChild(act);
  window.scrollTo({ top: 0, behavior: 'auto' });
  paintPoints(head);
}

// Xem lại nguyên văn câu và lựa chọn đã đảo, kể cả khi nguồn đề không có lời giải.
function renderReview(root, detail) {
  const filters = el('div', 'pick-row');
  const list = el('div', 'grid practice-review');
  const buttons = [];
  const rows = detail.map(({ q, given, ok, complete }, i) => {
    const row = el('div', 'card res-row ' + (ok ? 'ok' : 'bad'));
    const label = ok ? 'Đúng' : complete ? 'Sai' : given ? 'Chưa đủ' : 'Bỏ trống';
    row.innerHTML = `<div class="res-top"><b>Câu ${i + 1}</b>
      <span class="badge ${ok ? 'ok' : 'bad'}">${label}</span></div>`;
    Practice.renderAnswer(row, q, given, { review: true });
    return row;
  });
  const groups = [
    ['Tất cả', () => true], ['Sai', (d) => d.complete && !d.ok], ['Chưa làm đủ', (d) => !d.complete],
  ];
  for (const [name, matches] of groups) {
    const subset = rows.filter((_, i) => matches(detail[i]));
    if (!subset.length) continue;
    const btn = el('button', 'pick pick-sm', `${name} (${subset.length})`);
    btn.addEventListener('click', () => {
      for (const b of buttons) {
        b.classList.toggle('on', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      }
      list.replaceChildren(...subset);
    });
    filters.appendChild(btn);
    buttons.push(btn);
  }
  if (buttons.length > 1) root.appendChild(filters);
  root.appendChild(list);
  buttons[0]?.click();
}

/* ─────────────────────────────────────────────── bảng vinh danh */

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
    b.innerHTML = `<b>${esc(sname(s))}</b><span>${examPool(s, true).length} câu</span>`;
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
  const pool = examPool(subject, true);
  if (pool.length < 10) { toast('Môn này chưa đủ câu', 'bad'); return; }

  State.sprint = { subject, owner: Progress.storageKey(), questions: pick(pool, 10).map((q) => prepareForExam(q, true)), seconds: 240 };
  State.sprintAnswers = {};
  State.sprintStarted = Date.now();
  Proctor.reset();
  paint(false);
}

function renderSprint(root) {
  const s = State.sprint;
  const head = el('section', 'card paper-head');
  head.innerHTML = `<div class="card-h"><h3>Đang thi đấu · ${esc(sname(s.subject))}</h3>
    <span class="spacer"></span><span class="q-timer" id="sprint-timer">${fmtTime(s.seconds)}</span></div>`;
  root.appendChild(head);

  const body = el('div', 'paper-body');
  const count = el('span', 'submit-count');
  const updateCount = () => {
    const n = s.questions.filter((q) => Grade.answered(q, State.sprintAnswers[q.id])).length;
    count.textContent = `${n}/${s.questions.length} câu`;
  };
  const secondsLeft = () => Math.ceil(s.seconds - (Date.now() - State.sprintStarted) / 1000);
  s.questions.forEach((q, i) => {
    body.appendChild(renderPaperQuestion(q, i, State.sprintAnswers[q.id], (value) => {
      if (State.sprint !== s) return;
      if (secondsLeft() <= 0) { finishSprint(); return; }
      State.sprintAnswers[q.id] = value;
      updateCount();
    }));
  });
  root.appendChild(body);
  updateCount();
  const foot = el('div', 'paper-submit');
  foot.appendChild(count);
  const stop = el('button', 'btn ghost', 'Bỏ lượt');
  stop.addEventListener('click', () => { clearInterval(window.__st); State.sprint = null; paint(false); });
  const goBtn = el('button', 'btn primary', 'Nộp lượt');
  goBtn.addEventListener('click', finishSprint);
  foot.appendChild(stop);
  foot.appendChild(goBtn);
  root.appendChild(foot);

  clearInterval(window.__st);
  window.__st = setInterval(() => {
    const t = $('#sprint-timer');
    if (State.sprint !== s || !t) { clearInterval(window.__st); return; }
    const left = secondsLeft();
    t.textContent = fmtTime(Math.max(0, left));
    if (left <= 0) finishSprint();
  }, 500);
}

function finishSprint() {
  clearInterval(window.__st);
  const s = State.sprint;
  if (!s || s.owner !== Progress.storageKey()) return;
  const elapsed = Math.max(0, Math.min(s.seconds, Math.round((Date.now() - State.sprintStarted) / 1000)));
  const { raw: outOf10, correct, detail } = Grade.paper(s.questions, State.sprintAnswers);
  const wrong = detail.length - correct;
  const base = outOf10 * 10;
  const speed = Math.max(0, Math.min(20, 20 * (1 - elapsed / s.seconds)));
  const score = Math.max(0, Math.min(120, Math.round(base + speed - 5 * wrong)));

  const p = Progress.load();
  p.sprints = p.sprints || [];
  p.sprints.push({ subject: s.subject, score, correct, total: s.questions.length,
    elapsed, at: new Date().toISOString() });
  Progress.reviewAnswers(detail);

  State.sprint = null;
  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả lượt đấu</h2>'));
  const head = el('section', 'card result-head');
  head.innerHTML = `<div class="result-score">${score}<span>đ</span></div>
    <div class="result-meta">
      <p><b>${correct}/${s.questions.length}</b> câu đúng · ${fmtTime(elapsed)}</p>
      <p class="tiny">${wrong} câu sai hoặc bỏ trống · Thưởng tốc độ ${speed.toFixed(1)} điểm</p>
    </div>`;
  root.appendChild(head);

  const pct = Math.round(Math.max(0, Math.min(10, outOf10)) * 10);
  const gain = Progress.finishSprint(outOf10);
  if (gain > 0) {
    Progress.addBoardPoints(s.subject, outOf10);
    root.appendChild(el('p', 'tiny', `+${gain.toFixed(2)} điểm tích luỹ (${pct}% của 10đ)`));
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

  renderReview(root, detail);
  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Lượt khác');
  again.addEventListener('click', () => paint(false));
  act.appendChild(again);
  root.appendChild(act);
  window.scrollTo({ top: 0, behavior: 'auto' });
  paintPoints(head);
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
    `<h2>Tiếng Anh</h2><span class="sub">${Data.vocab().length.toLocaleString('vi-VN')} từ A2–C2 · ${Data.grammar().length} câu ngữ pháp</span>`));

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
      enState.topic = enState.bucket = '';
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
        enState.topic = '';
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
  card.appendChild(opts);
  function showChoice(k, reward) {
    enState.picked = k;
    $$('.opt', opts).forEach((n) => {
      const kk = $('.opt-key', n).textContent.trim();
      n.disabled = true;
      if (kk === q.answer) n.classList.add('right');
      else if (kk === k) n.classList.add('wrong');
    });
    const right = k === q.answer;
    const fb = Practice.feedback(q, k, right);
    card.appendChild(fb);
    if (right && reward) awardEnglish({ word: q.word }, 'vocab', fb);
    const next = el('button', 'btn ghost', 'Từ khác');
    next.style.marginTop = '10px';
    next.addEventListener('click', () => {
      enState.quiz = makeVocabQuiz(enState.quizLevel || '');
      enState.picked = null;
      paint(false);
    });
    fb.appendChild(next);
  }
  Object.keys(q.options).sort().forEach((k) => {
    const b = el('button', 'opt');
    b.innerHTML = `<span class="opt-key">${esc(k)}</span><span class="opt-txt">${esc(q.options[k])}</span>`;
    b.addEventListener('click', () => { if (!enState.picked) showChoice(k, true); });
    opts.appendChild(b);
  });
  if (enState.picked) showChoice(enState.picked, false);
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
    line.textContent = '+' + gain.toFixed(2) + ' điểm tích luỹ · '
      + round2(EN_DAILY_CAP - p.enToday.points).toFixed(2) + '/2.00 còn lại hôm nay';
    feedbackNode.appendChild(line);
  }

  ServerSync.push({
    id,
    kind: 'english', // máy chủ dùng chung trần; id vẫn phân biệt từ vựng và ngữ pháp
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

  const reveal = (wasRight, given = '') => {
    const fb = Practice.feedback(g, given, wasRight);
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
        const fb = reveal(ok, k);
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
      const fb = reveal(ok, given);
      if (ok) awardEnglish(g, 'grammar', fb);
    });

    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) submit.click(); });

    /* Bỏ cuộc vẫn xem được đáp án nhưng KHÔNG được điểm — nếu không, đây là đường tắt
       lấy điểm mà không làm gì. */
    revealBtn.addEventListener('click', () => {
      if (answered) return;
      finish();
      reveal(null);
    });

    nextBtn.addEventListener('click', () => {
      enState.gram = pickGrammar(enState.gramGroup || '');
      paint(false);
    });

    act.appendChild(submit);
    act.appendChild(revealBtn);
    act.appendChild(nextBtn);
    card.appendChild(act);

    if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) inp.focus({ preventScroll: true });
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
    '<h2>Góp ý & báo lỗi</h2><span class="sub">Mô tả vấn đề và gửi kèm ảnh nếu cần.</span>'));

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
    <input type="file" id="fb-file" accept="image/png,image/jpeg,image/gif,image/webp,.pdf,.txt" multiple hidden>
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
        img.width = img.height = 48;
        img.src = 'data:' + f.type + ';base64,' + f.data;
        img.alt = f.name;
        row.appendChild(img);
      } else {
        row.appendChild(el('span', 'file-icon', studyIcon('file')));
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
    <p class="tiny" id="fb-status" role="status" style="margin-top:10px">
      Góp ý được gửi tới máy chủ. Nếu máy chủ không phản hồi, nội dung được lưu trên máy bạn
      và sẽ tự gửi lại khi mở lại trang — hoặc sao chép để gửi qua Zalo.</p>`;
  box.appendChild(send);
  root.appendChild(box);

  const status = $('#fb-status', send);
  const retry = el('button', 'btn sm', 'Gửi lại');
  const retryQueued = async () => {
    retry.disabled = true;
    const n = await Feedback.flushQueue();
    if (n > 0) toast('Đã gửi lại ' + n + ' góp ý lưu tạm', 'ok');
    const count = Feedback.queue().length;
    retry.textContent = `Gửi lại ${count} góp ý chờ gửi`;
    retry.hidden = !count;
    retry.disabled = false;
  };
  retry.hidden = true;
  retry.addEventListener('click', retryQueued);
  send.appendChild(retry);
  if (Feedback.kind === 'baoloi') $('[data-kind="baoloi"]', s1).click();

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

    const files = Feedback.files;
    const r = await Feedback.submit(payload);
    if (Feedback.files !== files) return;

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
      status.textContent = r.saved ? 'Đã lưu trên máy, chưa gửi tới thầy. Web sẽ thử lại khi bạn mở Góp ý.'
        : 'Chưa gửi và không lưu được trên máy. Hãy sao chép nội dung trước khi rời trang.';
      status.style.color = 'var(--warn)';
      if (r.saved) {
        retry.textContent = `Gửi lại ${Feedback.queue().length} góp ý chờ gửi`;
        retry.hidden = false;
        textarea.value = '';
        counter.textContent = '0/4000';
        Feedback.files = [];
        paintFiles();
      }
    }
  });
  retryQueued();
  paintFiles();
}

/* ─────────────────────────────────────────────── tiến độ */

function renderProgress(root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiến độ của bạn</h2><span class="sub">lưu trong máy này</span>'));

  const p = Progress.load();
  const me = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
  const pts = currentPoints();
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
      <span class="row-meta">${s.lessons} bài · ${s.papers} đề · ${s.best.toFixed(2)}/10</span>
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
    ids.sort((a, b) => Date.parse(p.papers[b].at) - Date.parse(p.papers[a].at)).slice(0, 15).forEach((id) => {
      const r = p.papers[id];
      const row = el('div', 'row');
      row.style.borderBottom = '1px solid var(--line)';
      row.innerHTML = `
        <span class="row-name">${esc(r.title || Data.index().find((p) => p.id === id)?.title || id.replace('gen-', 'đề tạo · '))}</span>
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
  document.querySelector('.topbar').inert = true;
  $('#view').inert = true;
  $('.sheet-x', sheet).focus();

  const body = $('#auth-body');
  body.innerHTML = '';

  if (me) {
    const c = Accounts.classOf(me);
    const p = Progress.state('');
    const best = Math.max(Number(me.best) || 0, ...Object.values(Progress.load().best).map(n => Number(n) || 0));
    $('#auth-note').textContent = me.server ? 'Tài khoản trực tuyến · ' + ServerSync.queue().length + ' lượt chờ đồng bộ.'
      : 'Tài khoản và tiến độ chỉ lưu trên trình duyệt này.';
    body.appendChild(el('div', 'card', `
      <div class="card-h"><h3>${esc(me.display)}</h3></div>
      <p class="tiny">@${esc(me.username)}${c ? ' · Lớp ' + esc(c.code) : ''}</p>
      <div class="hero-stats" style="margin-top:12px;grid-template-columns:repeat(3,1fr)">
        <div class="hero-stat"><b data-current-points>${currentPoints().toFixed(2)}</b><span>điểm</span></div>
        <div class="hero-stat"><b>${Math.max(p.lessons, me.lessons)}</b><span>bài</span></div>
        <div class="hero-stat"><b>${best.toFixed(2)}</b><span>/10 cao nhất</span></div>
      </div>`));

    const profile = el('button', 'btn primary wide', 'Xem hồ sơ');
    profile.style.marginTop = '12px';
    profile.addEventListener('click', () => {
      if (State.sprint && !confirm('Rời lượt đấu hiện tại để xem hồ sơ?')) return;
      if (State.exam && !saveExamDraft() && !confirm('Không lưu được bản nháp. Vẫn rời bài?')) return;
      closeAccount();
      goTab('profile');
    });
    body.appendChild(profile);
    const out = el('button', 'btn danger wide', 'Đăng xuất');
    out.style.marginTop = '12px';
    out.addEventListener('click', () => {
      Accounts.logout();
      resetSessionView();
      history.replaceState(null, '', '#home');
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

  closeAccount();
  showGate(mode);
}

function closeAccount() {
  const sheet = $('#sheet-auth');
  if (sheet && !sheet.hidden) {
    sheet.hidden = true;
    $('#auth-body').replaceChildren();
    document.querySelector('.topbar').inert = false;
    $('#view').inert = false;
    $('#avatar-btn')?.focus({ preventScroll: true });
  }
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
  const now = currentPoints();
  $$('[data-current-points]').forEach(n => { n.textContent = now.toFixed(2); });
  const pending = ServerSync.queue().length;
  chip.toggleAttribute('data-pending', pending > 0);
  chip.title = pending ? `${pending} lượt chờ đồng bộ` : 'Điểm tích luỹ';
  chip.textContent = now.toFixed(2);
  paintWho();
  if (Nav.tab === 'profile') paintSyncState();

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

  const icon = studyIcon(kind === 'timeout' ? 'clock' : 'lock');
  const title = kind === 'timeout' ? 'Tạm khoá'
    : kind === 'kicked' ? 'Phiên đã bị đóng'
    : kind === 'pending' ? 'Chờ thầy duyệt'
    : 'Tài khoản bị khoá';

  /* Nút nằm trong chuỗi HTML, không `appendChild` sau — một lần dựng là một cây DOM đầy đủ,
     và không có trạng thái trung gian "khung đã hiện nhưng nút chưa có". */
  const action = kind === 'kicked' ? 'Đăng nhập lại'
    : kind === 'timeout' && Accounts.token() ? 'Kiểm tra lại' : 'Quay lại đăng nhập';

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
      if (kind !== 'timeout' || !Accounts.token()) {
        hideModeration();
        if (typeof Accounts !== 'undefined') Accounts.clear();
        resetSessionView();
        showGate('login');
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
    if (until > Date.now()) { modTick = setInterval(paint, 1000); paint(); }
  }

  /* Đưa tiêu điểm vào nút hành động: người dùng bàn phím không bị kẹt trên một trang
     không có gì focus được. */
  if (btn) btn.focus();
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
  if (!Accounts.token()) {
    hideModeration();
    Accounts.clear();
    resetSessionView();
    showGate('login');
    return;
  }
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

  paintPortrait($('#my-portrait'), me);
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

function resetSessionView() {
  leaveActivity();
  $('#public-profile')?.close();
  closeAccount();
  Progress.data = null;
  lastPoints = null;
  Feedback.reset();
  Object.assign(enState, { quiz: null, picked: null, gram: null, page: 0, query: '' });
  $('#view').replaceChildren();
  $('#toasts').replaceChildren();
  $('#points-chip').textContent = '0.00';
  document.body.classList.remove('exam-mode');
  paintWho();
}

function hasSession() { return !!Accounts.current(); }
function gateOpen() { return !!$('#gate') || !!$('#mod-screen') || !!$('.curtain'); }

function enterSite() {
  if (!hasSession() || Accounts.moderation) return;
  closeGate();
  Progress.data = null;
  lastPoints = null;
  const bonus = Progress.loginBonus();
  if (bonus > 0) toast('Đăng nhập hôm nay: +' + bonus.toFixed(2) + ' điểm', 'ok');
  fromHash();
  paint();
  if (!Accounts.offline) ServerSync.resume();
}

let checkingSession = false;
async function checkSession() {
  if (checkingSession || document.hidden || $('#gate') || Accounts.offline || $('.curtain')) return;
  checkingSession = true;
  try {
    if (Accounts.token()) await Accounts.refresh();
    if ($('#gate')) return;
    if (Accounts.kicked || !hasSession()) {
      resetSessionView();
      if (Accounts.kicked) showModeration({ kind: 'kicked', reason: Accounts.kicked.reason || 'Tài khoản vừa đăng nhập ở thiết bị khác.' });
      else showGate('login');
    } else if (Accounts.moderation) showModeration(Accounts.moderation);
    else if ($('#mod-screen')) { hideModeration(); enterSite(); }
    else {
      const changed = lastPoints !== currentPoints();
      paintPoints();
      if (changed) refreshStandings();
    }
  } finally { checkingSession = false; }
}

async function loadStatus() {
  const status = await Status.load();
  if (!status) return;
  const curtain = $('.curtain');
  if (status.maintenance) {
    if (!curtain) document.body.appendChild(Status.curtain(status.note));
    for (const node of $$('.topbar, #view, #gate, #sheet-auth, #mod-screen')) node.inert = true;
    return;
  }
  if (curtain) { location.reload(); return; }
  const old = $('.annbar');
  if (old && old.querySelector('#ann-text').textContent !== status.announcement) old.remove();
  if (status.announcement && !$('.annbar') && loadStatus.dismissed !== status.announcement) {
    const bar = Status.banner(status.announcement);
    if (bar) {
      $('.annbar-x', bar).addEventListener('click', () => { loadStatus.dismissed = status.announcement; });
      $('.topbar').after(bar);
    }
  }
}

async function connectGate() {
  const pending = Accounts.init();
  gateConnection();
  await pending;
  gateConnection();
  if (Accounts.moderation) return showModeration(Accounts.moderation);
  if (Accounts.kicked) return showModeration({ kind: 'kicked', reason: Accounts.kicked.reason });
  if (hasSession()) enterSite();
}

function boot() {
  ServerSync.onConfirmed = () => { paintPoints(); refreshStandings(); };
  Proctor.start();
  $$('[data-go]').forEach(b => b.addEventListener('click', e => {
    e.preventDefault();
    if (!gateOpen() && hasSession()) goTab(b.dataset.go);
  }));
  $('#avatar-btn').addEventListener('click', () => openAccount('login'));
  $$('[data-close]').forEach(b => b.addEventListener('click', closeAccount));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAccount();
    const sheet = $('#sheet-auth');
    if (!sheet.hidden && e.key === 'Tab') {
      const controls = $$('button:enabled, input:enabled', sheet).filter(b => b.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (e.target.matches('.tabs .tab') && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const tabs = $$('.tabs .tab:not([hidden])');
      const next = tabs[(tabs.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      next.focus(); next.click();
    }
  });
  for (const event of ['pointerdown', 'keydown', 'input']) {
    document.addEventListener(event, () => {
      if (gateOpen() || Accounts.offline) return;
      if (!Accounts.token()) { resetSessionView(); showGate('login'); return; }
      Accounts.touch();
    }, { capture: true, passive: true });
  }
  initScrollShadow();
  window.addEventListener('hashchange', () => {
    if (gateOpen() || !hasSession()) return;
    leaveActivity();
    fromHash();
    paint(false);
  });
  showGate('login');
  connectGate();
  if (Status.api) { loadStatus(); setInterval(loadStatus, 60000); }
  setInterval(checkSession, 60000);
  document.addEventListener('visibilitychange', checkSession);
}

window.addEventListener('DOMContentLoaded', boot);
