/*
  Hcung · Web Học Tập — giao diện

  Một tệp, không thư viện, không bước build. Bố cục theo đúng cấu trúc web Vật lí 12:
  thanh tab trên cùng, mỗi khu là một khung, dữ liệu nạp sẵn bằng <script>.

  Năm khu:
    Học         lộ trình + câu hỏi theo môn và bài
    Đề thi      đề cơ bản / nâng cao, chấm ngay, có lưu kết quả
    Đấu trường  10 câu tính giờ, xếp hạng trên máy này
    Tiếng Anh   từ vựng, kiểm tra từ, ngữ pháp
    Tiến độ     điểm, lộ trình, lịch sử làm bài
*/
'use strict';

const State = {
  view: 'home',
  subject: 'toan',
  topic: '',
  question: null,
  answered: false,
  started: 0,
  examOpen: null,      // { paper, answers, started }
  sprint: null,
  sprintAnswers: {},
  sprintStarted: 0,
};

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

const SUBJ = {
  toan: ['Toán', '#60a5fa'], vatly: ['Vật lí', '#a78bfa'], hoa: ['Hoá học', '#f472b6'],
  sinh: ['Sinh học', '#4ade80'], anh: ['Tiếng Anh', '#fbbf24'], van: ['Ngữ văn', '#fb923c'],
  su: ['Lịch sử', '#f87171'], dia: ['Địa lí', '#38bdf8'],
};
const SUBJECTS = Object.keys(SUBJ);
const TERM = { tn: 'Ôn tốt nghiệp', hk2: 'Học kỳ 2', hk1: 'Học kỳ 1', khac: 'Luyện tập' };

function sname(id) { return (SUBJ[id] || [id])[0]; }
function shue(id) { return (SUBJ[id] || ['', '#94a3b8'])[1]; }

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

const VIEWS = {};

function route(view, push = true) {
  State.view = VIEWS[view] ? view : 'home';
  $$('.tab').forEach((t) => {
    const on = t.dataset.go === State.view;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const v = $('#view');
  v.innerHTML = '';
  VIEWS[State.view](v);
  if (push) {
    const want = '#' + State.view;
    if (location.hash !== want) history.replaceState(null, '', want);
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ─────────────────────────────────────────────── Học */

VIEWS.home = function (root) {
  const st = Progress.state(State.subject);

  /* lộ trình: ba bước, bước đang làm được đánh dấu rõ */
  const now = st.advancedOpen ? 3 : (st.best > 0 ? 2 : (st.lessons > 0 ? 2 : 1));
  const path = el('section', 'path');
  path.innerHTML = `
    <div class="path-head">
      <span class="path-title">Lộ trình · ${esc(sname(State.subject))}</span>
      <span class="path-points">${st.points.toFixed(2)} điểm</span>
    </div>
    <ol class="steps">
      <li class="step ${st.lessons ? 'done' : ''} ${now === 1 ? 'now' : ''}">
        <b>1. Học bài${now === 1 ? ' · bắt đầu ở đây' : ''}</b>
        <span>Chọn một bài bên dưới rồi làm câu hỏi. Xong ${st.lessons} bài · mỗi bài +0,2</span>
      </li>
      <li class="step ${st.best ? 'done' : ''} ${now === 2 ? 'now' : ''} ${now === 1 ? 'locked' : ''}">
        <b>2. Đề cơ bản${now === 2 ? ' · bắt đầu ở đây' : ''}</b>
        <span>Đạt <b>8,5/10 ở MỘT đề cơ bản bất kỳ</b> là mở bước 3.
          Cao nhất hiện tại: ${st.best.toFixed(2)}/10</span>
      </li>
      <li class="step ${st.advancedOpen ? 'now' : 'locked'}">
        <b>3. Đề nâng cao</b>
        <span>${st.advancedOpen
          ? 'đã mở · chọn mức "Nâng cao" trong tab Đề thi'
          : 'còn thiếu ' + st.need.toFixed(2) + ' điểm ở một đề cơ bản'}</span>
      </li>
    </ol>
    <div class="bar"><i style="width:${Math.min(100, (st.best / 8.5) * 100)}%"></i></div>
    <p class="tiny path-note">Mỗi bài học và mỗi đề xong được +0,2 điểm.
      Đăng nhập mỗi ngày được thêm tối đa 0,5 điểm ngẫu nhiên.</p>`;
  root.appendChild(path);

  /* chọn môn */
  const pick = el('section', 'card');
  pick.innerHTML = '<div class="card-h"><h3>Chọn môn</h3></div>';
  const grid = el('div', 'subj-grid');
  SUBJECTS.forEach((id) => {
    const s = Progress.state(id);
    const b = el('button', 'subj' + (id === State.subject ? ' on' : ''));
    b.innerHTML = `
      <div class="subj-top">
        <span class="subj-dot" style="background:${shue(id)}22;color:${shue(id)}">${esc(sname(id)[0])}</span>
        <span class="subj-name">${esc(sname(id))}</span>
      </div>
      <div class="bar"><i style="width:${Math.min(100, (s.best / 8.5) * 100)}%"></i></div>`;
    b.addEventListener('click', () => {
      State.subject = id;
      State.topic = '';
      route('home');
    });
    grid.appendChild(b);
  });
  pick.appendChild(grid);
  root.appendChild(pick);

  /* chọn bài */
  const topics = Data.topicsOf(State.subject);
  const tcard = el('section', 'card');
  tcard.innerHTML = '<div class="card-h"><h3>Ôn theo bài</h3>' +
    '<span class="spacer"></span><span class="tiny">chọn bài để lọc câu</span></div>';
  const chips = el('div', 'chips');
  const all = el('button', 'chip-btn' + (State.topic ? '' : ' on'), 'Tất cả');
  all.addEventListener('click', () => { State.topic = ''; route('home'); });
  chips.appendChild(all);
  topics.slice(0, 24).forEach((t) => {
    const b = el('button', 'chip-btn' + (State.topic === t.topic ? ' on' : ''));
    b.textContent = t.topic.length > 30 ? t.topic.slice(0, 28) + '…' : t.topic;
    b.title = t.topic + ' · ' + t.n + ' câu';
    b.addEventListener('click', () => { State.topic = t.topic; route('home'); });
    chips.appendChild(b);
  });
  if (!topics.length) chips.innerHTML = '<p class="tiny">Môn này chưa chia bài.</p>';
  tcard.appendChild(chips);
  root.appendChild(tcard);

  /* câu hỏi */
  const q = el('section', 'card');
  q.id = 'q-card';
  root.appendChild(q);
  nextQuestion();
};

function nextQuestion() {
  const card = $('#q-card');
  if (!card) return;
  let pool = Data.bank().filter((x) => x.subject === State.subject);
  if (State.topic) pool = pool.filter((x) => x.topic === State.topic);
  if (!pool.length) {
    card.innerHTML = '<div class="empty"><h3>Chưa có câu cho môn này</h3>' +
      '<p>Ngân hàng luyện tập không có câu nào ở mục đang chọn.</p></div>';
    return;
  }
  const q = pool[Math.floor(Math.random() * pool.length)];
  State.question = q;
  State.answered = false;
  State.started = Date.now();
  renderQuestion(card, q);
}

function renderQuestion(card, q) {
  const label = { mcq: 'Trắc nghiệm', true_false: 'Đúng / Sai', short_answer: 'Trả lời ngắn' }[q.type] || q.type;
  card.innerHTML = `
    <div class="q-top">
      <span class="badge acc">${esc(sname(q.subject))}</span>
      <span class="badge">${esc(label)}</span>
      ${q.topic ? `<span class="badge">${esc(String(q.topic).slice(0, 30))}</span>` : ''}
      <span class="q-timer" id="q-timer">0s</span>
    </div>`;

  const stem = el('div', 'stem');
  stem.textContent = q.stem;
  card.appendChild(stem);

  if (q.type === 'mcq') {
    const opts = el('div', 'opts');
    Object.keys(q.options || {}).sort().forEach((k) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="opt-key">${esc(k)}</span>`;
      const t = el('span', 'opt-txt');
      t.textContent = q.options[k];
      b.appendChild(t);
      b.addEventListener('click', () => answer(k, opts));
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
    const go = el('button', 'btn primary', 'Trả lời');
    go.addEventListener('click', () => {
      const order = (q.statements || []).map((s) => marks[s.key] || '?');
      if (order.some((x) => x === '?')) { toast('Chọn đủ 4 mệnh đề', 'bad'); return; }
      answer(order.join(''));
    });
    act.appendChild(go);
    card.appendChild(act);
  } else {
    const inp = el('input', 'short-in');
    inp.placeholder = 'Nhập đáp án…';
    inp.type = 'text';
    inp.inputMode = 'text';
    card.appendChild(inp);
    const act = el('div', 'q-actions');
    const go = el('button', 'btn primary', 'Trả lời');
    go.addEventListener('click', () => {
      if (!inp.value.trim()) { toast('Chưa nhập đáp án', 'bad'); return; }
      answer(inp.value.trim());
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    act.appendChild(go);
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

  /* công thức trước, lời giải sau: đúng thứ tự đã chốt */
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

  const act = el('div', 'q-actions');
  const next = el('button', 'btn primary', 'Câu tiếp →');
  next.addEventListener('click', nextQuestion);
  act.appendChild(next);

  /* đánh dấu bài đã học khi làm xong câu đầu tiên của bài đó */
  if (State.topic) {
    const got = Progress.finishLesson(State.subject, State.topic);
    if (got > 0) toast('+' + got.toFixed(2) + ' điểm · xong bài', 'ok');
  }
  card.appendChild(act);

  paintPoints();
}

/* ─────────────────────────────────────────────── Đề thi */

const examState = { subject: '', term: '', tier: '', query: '' };

VIEWS.papers = function (root) {
  if (State.examOpen) { renderExam(root); return; }

  root.appendChild(el('div', 'sect-title',
    '<h2>Luyện đề</h2><span class="sub">đề cơ bản mở sẵn · nâng cao mở khi đạt 8,5/10</span>'));

  const bar = el('div', 'filters');

  const subj = el('select', 'sel');
  subj.innerHTML = '<option value="">Tất cả môn</option>' +
    ['hoa', 'sinh', 'toan', 'vatly'].map((s) =>
      `<option value="${s}"${examState.subject === s ? ' selected' : ''}>${sname(s)}</option>`).join('');
  subj.addEventListener('change', (e) => { examState.subject = e.target.value; route('papers'); });
  bar.appendChild(subj);

  const term = el('select', 'sel');
  term.innerHTML = '<option value="">Mọi học kỳ</option>' +
    Object.entries(TERM).map(([k, v]) =>
      `<option value="${k}"${examState.term === k ? ' selected' : ''}>${v}</option>`).join('');
  term.addEventListener('change', (e) => { examState.term = e.target.value; route('papers'); });
  bar.appendChild(term);

  const tier = el('select', 'sel');
  tier.innerHTML = '<option value="">Mọi mức</option>' +
    `<option value="basic"${examState.tier === 'basic' ? ' selected' : ''}>Cơ bản</option>` +
    `<option value="advanced"${examState.tier === 'advanced' ? ' selected' : ''}>Nâng cao</option>`;
  tier.addEventListener('change', (e) => { examState.tier = e.target.value; route('papers'); });
  bar.appendChild(tier);

  const search = el('input', 'sel grow');
  search.type = 'search';
  search.placeholder = 'Tìm theo tên đề…';
  search.value = examState.query;
  let deb = null;
  search.addEventListener('input', (e) => {
    clearTimeout(deb);
    deb = setTimeout(() => { examState.query = e.target.value; route('papers'); }, 300);
  });
  bar.appendChild(search);
  root.appendChild(bar);

  const box = el('div');
  root.appendChild(box);
  loadExamList(box);
};

async function loadExamList(box) {
  box.innerHTML = '<div class="skel" style="height:120px"></div>';

  const subjects = examState.subject ? [examState.subject] : ['hoa', 'sinh', 'toan', 'vatly'];
  let papers = [];
  try {
    for (const s of subjects) {
      const part = await Data.loadPapers(s);
      papers = papers.concat(part);
    }
  } catch (e) {
    box.innerHTML = `<div class="empty"><h3>Không tải được đề</h3><p>${esc(e.message)}</p></div>`;
    return;
  }

  let rows = papers;
  if (examState.term) rows = rows.filter((p) => p.term === examState.term);
  if (examState.tier) rows = rows.filter((p) => p.tier === examState.tier);
  if (examState.query) {
    const n = examState.query.toLowerCase();
    rows = rows.filter((p) => p.title.toLowerCase().includes(n) || p.topic.toLowerCase().includes(n));
  }

  /* cổng mở khoá: chỉ chặn khi người học chủ động chọn mức nâng cao */
  const gateSubject = examState.subject;
  if (examState.tier === 'advanced' && gateSubject) {
    const st = Progress.state(gateSubject);
    if (!st.advancedOpen) {
      box.innerHTML = `<div class="empty">
        <h3>Chưa mở đề nâng cao</h3>
        <p>Đạt 8,5/10 ở một đề cơ bản môn ${esc(sname(gateSubject))} để mở.
          Hiện tại ${st.best.toFixed(2)}/10, còn thiếu ${st.need.toFixed(2)}.</p>
      </div>`;
      return;
    }
  }

  box.innerHTML = '';
  box.appendChild(el('p', 'tiny', rows.length + ' đề'));
  if (!rows.length) {
    box.appendChild(el('div', 'empty', '<h3>Không có đề phù hợp</h3><p>Thử bỏ bộ lọc.</p>'));
    return;
  }

  const grid = el('div', 'paper-grid');
  rows.slice(0, 60).forEach((p) => {
    const done = Progress.load().papers[p.id];
    const card = el('button', 'paper');
    card.innerHTML = `
      <div class="paper-top">
        <span class="subj-dot sm" style="background:${shue(p.subject)}22;color:${shue(p.subject)}">
          ${esc(sname(p.subject)[0])}</span>
        <span class="badge">${esc(TERM[p.term] || p.term)}</span>
        <span class="badge ${p.tier === 'advanced' ? 'acc' : ''}">${p.tier === 'advanced' ? 'Nâng cao' : 'Cơ bản'}</span>
      </div>
      <h4>${esc(p.title)}</h4>
      <p class="tiny">${esc(p.topic || '')}${p.author && p.author !== p.topic ? ' · ' + esc(p.author) : ''}</p>
      <div class="paper-foot">
        <span>${p.count} câu</span>
        <span>${done ? 'đã làm · ' + done.score.toFixed(2) + '/10' : 'chưa làm'}</span>
      </div>`;
    card.addEventListener('click', () => openExam(p));
    grid.appendChild(card);
  });
  box.appendChild(grid);
}

async function openExam(meta) {
  const view = $('#view');
  view.innerHTML = '<div class="skel" style="height:200px"></div>';
  const part = await Data.loadPapers(meta.subject);
  const paper = part.find((p) => p.id === meta.id);
  if (!paper) { toast('Không mở được đề', 'bad'); route('papers'); return; }

  State.examOpen = { paper, answers: {}, started: Date.now() };
  Proctor.reset();
  route('papers');
}

function renderExam(root) {
  const { paper } = State.examOpen;
  const qs = paper.questions || [];

  const head = el('section', 'card paper-head');
  head.innerHTML = `
    <div class="card-h"><h3>${esc(paper.title)}</h3><span class="spacer"></span>
      <span class="q-timer" id="exam-timer">0:00</span></div>
    <p class="tiny">${esc(sname(paper.subject))} · ${esc(TERM[paper.term] || paper.term)} ·
      ${qs.length} câu · ${paper.tier === 'advanced' ? 'nâng cao' : 'cơ bản'}</p>`;
  root.appendChild(head);

  const body = el('div', 'paper-body');
  qs.forEach((q, i) => {
    const item = el('section', 'card pq');
    item.innerHTML = `<div class="pq-top"><span class="badge">Câu ${i + 1}</span>
      <span class="badge">${{ mcq: 'Trắc nghiệm', true_false: 'Đúng/Sai', short_answer: 'Ngắn' }[q.type] || q.type}</span></div>`;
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
          State.examOpen.answers[q.id] = k;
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
            State.examOpen.answers[q.id] = (q.statements || [])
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
      inp.addEventListener('input', () => { State.examOpen.answers[q.id] = inp.value.trim(); });
      item.appendChild(inp);
    }
    body.appendChild(item);
    typeset(item);
  });
  root.appendChild(body);

  const foot = el('div', 'paper-submit');
  foot.innerHTML = '<span class="tiny">Làm xong thì nộp. Điểm dưới 8,5 nghĩa là chưa mở được đề nâng cao.</span>';
  const back = el('button', 'btn ghost', 'Quay lại');
  back.addEventListener('click', () => { State.examOpen = null; route('papers'); });
  const go = el('button', 'btn primary', 'Nộp bài');
  go.addEventListener('click', () => submitExam(go));
  foot.appendChild(back);
  foot.appendChild(go);
  root.appendChild(foot);

  clearInterval(window.__et);
  window.__et = setInterval(() => {
    const t = $('#exam-timer');
    if (!t) { clearInterval(window.__et); return; }
    t.textContent = fmtTime(Math.round((Date.now() - State.examOpen.started) / 1000));
  }, 1000);
}

function submitExam(btn) {
  const { paper, answers } = State.examOpen;
  const qs = paper.questions || [];

  const unanswered = qs.filter((q) => !answers[q.id] || String(answers[q.id]).includes('?')).length;
  if (unanswered > 0 && !confirm(`Còn ${unanswered} câu chưa trả lời. Vẫn nộp?`)) return;

  btn.disabled = true;
  clearInterval(window.__et);

  let score = 0;
  let max = 0;
  let correct = 0;
  const detail = [];
  for (const q of qs) {
    const w = q.type === 'true_false' ? 1 : q.type === 'short_answer' ? 0.75 : 0.5;
    max += w;
    const given = answers[q.id] || '';
    const ok = Grade.check(q.type, q.answer, given);
    if (ok) { score += w; correct += 1; }
    detail.push({ q, given, ok, w });
  }

  const raw = max > 0 ? (score / max) * 100 / 10 : 0;   /* thang 10 */
  const ai = Proctor.flagged();
  const { outOf10, deducted } = Progress.recordPaper(paper.id, paper.subject, paper.tier, raw, ai);
  const got = Progress.finishPaper(paper.id);
  const st = Progress.state(paper.subject);

  /* kết quả */
  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả</h2>'));

  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${outOf10.toFixed(2)}<span>/10</span></div>
    <div class="result-meta">
      <p><b>${correct}/${qs.length}</b> câu đúng</p>
      ${ai ? `<p class="tiny" style="color:var(--bad)">Bị trừ 40% do tín hiệu AI:
        ${esc(Proctor.reason())} · mất ${deducted.toFixed(2)} điểm</p>` : ''}
      ${got > 0 ? `<p class="tiny">+${got.toFixed(2)} điểm vì hoàn thành đề</p>` : ''}
      <p class="tiny">Điểm cao nhất môn này trên đề cơ bản: ${st.best.toFixed(2)}/10
        ${st.advancedOpen ? '· đề nâng cao đã mở' : '· còn thiếu ' + st.need.toFixed(2)}</p>
    </div>`;
  root.appendChild(head);

  const list = el('div', 'grid');
  detail.slice(0, 80).forEach((d, i) => {
    const row = el('div', 'card res-row ' + (d.ok ? 'ok' : 'bad'));
    row.innerHTML = `
      <div class="res-top"><span class="badge">Câu ${i + 1}</span>
        <span class="badge ${d.ok ? 'ok' : 'bad'}">${d.ok ? 'Đúng' : 'Sai'}</span></div>
      <p class="tiny">Bạn trả lời: <b>${esc(d.given || '(bỏ trống)')}</b>
        · Đáp án: <b>${esc(d.q.answer)}</b></p>`;
    list.appendChild(row);
  });
  root.appendChild(list);

  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Đề khác');
  again.addEventListener('click', () => { State.examOpen = null; route('papers'); });
  act.appendChild(again);
  root.appendChild(act);

  paintPoints();
}

/* ─────────────────────────────────────────────── Đấu trường */

VIEWS.arena = function (root) {
  if (State.sprint) { renderSprint(root); return; }

  root.appendChild(el('div', 'sect-title',
    '<h2>Đấu trường</h2><span class="sub">10 câu · 4 phút · xếp hạng trên máy này</span>'));

  const intro = el('section', 'card');
  intro.innerHTML = `<p class="tiny">Điểm = độ chính xác cộng thưởng tốc độ tối đa 20,
    trừ 5 mỗi câu sai. Kỷ lục lưu trong máy bạn. Bảng xếp hạng chỉ gồm các lượt trên máy này —
    không có server nên không so được với người khác.</p>`;
  root.appendChild(intro);

  const bar = el('div', 'filters');
  const sel = el('select', 'sel');
  sel.innerHTML = SUBJECTS.map((s) => `<option value="${s}">${sname(s)}</option>`).join('');
  bar.appendChild(sel);
  const go = el('button', 'btn primary', 'Bắt đầu');
  go.addEventListener('click', () => startSprint(sel.value));
  bar.appendChild(go);
  root.appendChild(bar);

  const board = el('section', 'card');
  board.innerHTML = '<div class="card-h"><h3>Kỷ lục trên máy này</h3></div>';
  const box = el('div', 'board');
  const hist = Progress.load().sprints || [];
  if (!hist.length) {
    box.innerHTML = '<p class="tiny">Chưa có lượt nào.</p>';
  } else {
    hist.slice().reverse().slice(0, 10).forEach((h, i) => {
      const row = el('div', 'row');
      row.innerHTML = `<span class="row-rank">${i + 1}</span>
        <span class="row-av">${esc(sname(h.subject)[0])}</span>
        <span class="row-name">${esc(sname(h.subject))}</span>
        <span class="row-meta">${h.correct}/${h.total} · ${fmtTime(h.elapsed)}</span>
        <span class="row-pts">${h.score}</span>`;
      box.appendChild(row);
    });
  }
  board.appendChild(box);
  root.appendChild(board);
};

function startSprint(subject) {
  const pool = Data.bank().filter((q) => q.subject === subject);
  if (pool.length < 10) { toast('Môn này chưa đủ câu để mở đấu trường', 'bad'); return; }

  const picked = [];
  const used = new Set();
  while (picked.length < 10) {
    const i = Math.floor(Math.random() * pool.length);
    if (used.has(i)) continue;
    used.add(i);
    picked.push(pool[i]);
  }

  State.sprint = { subject, questions: picked, seconds: 250 };
  State.sprintAnswers = {};
  State.sprintStarted = Date.now();
  Proctor.reset();
  route('arena');
}

function renderSprint(root) {
  const s = State.sprint;
  const head = el('section', 'card paper-head');
  head.innerHTML = `
    <div class="card-h"><h3>Đang thi đấu · ${esc(sname(s.subject))}</h3>
      <span class="spacer"></span><span class="q-timer" id="sprint-timer">4:10</span></div>`;
  root.appendChild(head);

  const list = el('div', 'grid');
  s.questions.forEach((q, i) => {
    const item = el('section', 'card pq');
    item.innerHTML = `<div class="pq-top"><span class="badge">Câu ${i + 1}</span></div>`;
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
          State.sprintAnswers[q.id] = k;
          $$('.opt', opts).forEach((n) => n.classList.remove('picked'));
          b.classList.add('picked');
        });
        opts.appendChild(b);
      });
      item.appendChild(opts);
    } else if (q.type === 'short_answer') {
      const inp = el('input', 'short-in');
      inp.placeholder = 'Nhập đáp án…';
      inp.type = 'text';
      inp.addEventListener('input', () => { State.sprintAnswers[q.id] = inp.value.trim(); });
      item.appendChild(inp);
    } else {
      item.appendChild(el('p', 'tiny', '(dạng đúng/sai — bỏ qua trong đấu trường)'));
    }
    list.appendChild(item);
    typeset(item);
  });
  root.appendChild(list);

  const foot = el('div', 'paper-submit');
  const stop = el('button', 'btn ghost', 'Bỏ lượt');
  stop.addEventListener('click', () => { clearInterval(window.__st); State.sprint = null; route('arena'); });
  const go = el('button', 'btn primary', 'Nộp lượt');
  go.addEventListener('click', finishSprint);
  foot.appendChild(stop);
  foot.appendChild(go);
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

  let correct = 0;
  let wrong = 0;
  let weighted = 0;
  let earned = 0;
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
  p.sprints.push({
    subject: s.subject, score, correct, total: s.questions.length,
    elapsed, at: new Date().toISOString(),
  });
  Progress.save();

  State.sprint = null;
  const root = $('#view');
  root.innerHTML = '';
  root.appendChild(el('div', 'sect-title', '<h2>Kết quả lượt đấu</h2>'));
  const head = el('section', 'card result-head');
  head.innerHTML = `
    <div class="result-score">${score}<span>đ</span></div>
    <div class="result-meta">
      <p><b>${correct}/${s.questions.length}</b> câu đúng · ${fmtTime(elapsed)}</p>
      <p class="tiny">Điểm này lưu trong máy bạn, không gửi đi đâu.</p>
    </div>`;
  root.appendChild(head);
  const act = el('div', 'paper-submit');
  const again = el('button', 'btn primary', 'Xem bảng');
  again.addEventListener('click', () => route('arena'));
  act.appendChild(again);
  root.appendChild(act);
}

/* ─────────────────────────────────────────────── Tiếng Anh */

const enState = { tab: 'vocab', level: '', topic: '', page: 0, quiz: null, quizPicked: null, gram: null };

VIEWS.english = function (root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiếng Anh</h2><span class="sub">1.969 từ A2–C2 · 806 câu ngữ pháp</span>'));

  const seg = el('div', 'seg');
  [['vocab', 'Từ vựng'], ['quiz', 'Kiểm tra từ'], ['grammar', 'Ngữ pháp']].forEach(([id, label]) => {
    const b = el('button', 'seg-b' + (enState.tab === id ? ' active' : ''), label);
    b.addEventListener('click', () => { enState.tab = id; route('english'); });
    seg.appendChild(b);
  });
  root.appendChild(seg);

  if (enState.tab === 'vocab') return enVocab(root);
  if (enState.tab === 'quiz') return enQuiz(root);
  return enGrammar(root);
};

function enVocab(root) {
  const bar = el('div', 'filters');
  const lv = el('select', 'sel');
  lv.innerHTML = '<option value="">Mọi trình độ</option>' +
    ['A2', 'B1', 'B2', 'C1', 'C2'].map((x) =>
      `<option value="${x}"${enState.level === x ? ' selected' : ''}>${x}</option>`).join('');
  lv.addEventListener('change', (e) => { enState.level = e.target.value; enState.page = 0; route('english'); });
  bar.appendChild(lv);

  const tp = el('select', 'sel');
  const topics = [...new Set(Data.vocab().map((w) => w.topic))].sort();
  tp.innerHTML = '<option value="">Mọi chủ đề</option>' +
    topics.map((x) => `<option value="${x}"${enState.topic === x ? ' selected' : ''}>${x}</option>`).join('');
  tp.addEventListener('change', (e) => { enState.topic = e.target.value; enState.page = 0; route('english'); });
  bar.appendChild(tp);
  root.appendChild(bar);

  let rows = Data.vocab();
  if (enState.level) rows = rows.filter((w) => w.level === enState.level);
  if (enState.topic) rows = rows.filter((w) => w.topic === enState.topic);

  const per = 50;
  const total = rows.length;
  const page = rows.slice(enState.page * per, (enState.page + 1) * per);

  root.appendChild(el('p', 'tiny', `${total} từ · trang ${enState.page + 1}`));

  const grid = el('div', 'vocab-grid');
  page.forEach((w) => {
    const c = el('div', 'vocab');
    c.innerHTML = `
      <div class="vocab-top"><b>${esc(w.word)}</b><span class="badge">${esc(w.level)}</span></div>
      <div class="vocab-ipa">${esc(w.ipa)} <span class="tiny">${esc(w.pos)}</span></div>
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
    prev.addEventListener('click', () => { enState.page -= 1; route('english'); });
    act.appendChild(prev);
  }
  if ((enState.page + 1) * per < total) {
    const next = el('button', 'btn ghost', 'Sau →');
    next.addEventListener('click', () => { enState.page += 1; route('english'); });
    act.appendChild(next);
  }
  root.appendChild(act);
}

function enQuiz(root) {
  const bar = el('div', 'filters');
  const lv = el('select', 'sel');
  lv.innerHTML = '<option value="">Mọi trình độ</option>' +
    ['A2', 'B1', 'B2', 'C1', 'C2'].map((x) => `<option value="${x}">${x}</option>`).join('');
  bar.appendChild(lv);
  const go = el('button', 'btn primary', 'Câu mới');
  go.addEventListener('click', () => { enState.quiz = makeVocabQuiz(lv.value); enState.quizPicked = null; route('english'); });
  bar.appendChild(go);
  root.appendChild(bar);

  if (!enState.quiz) { enState.quiz = makeVocabQuiz(''); enState.quizPicked = null; }
  const q = enState.quiz;

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top"><span class="badge acc">${esc(q.level)}</span>
      <span class="badge">${esc(q.topic)}</span><span class="badge">${esc(q.pos)}</span></div>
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
      if (enState.quizPicked) return;
      enState.quizPicked = k;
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
  root.appendChild(card);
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

  return {
    word: head.word, ipa: head.ipa, pos: head.pos, topic: head.topic, level: head.level,
    options, answer, example: head.example,
  };
}

function enGrammar(root) {
  const bar = el('div', 'filters');
  const grp = el('select', 'sel');
  const groups = [...new Set(Data.grammar().map((g) => g.group))].sort();
  grp.innerHTML = '<option value="">Mọi nhóm</option>' +
    groups.map((g) => `<option value="${g}">${g}</option>`).join('');
  bar.appendChild(grp);
  const go = el('button', 'btn primary', 'Câu mới');
  go.addEventListener('click', () => { enState.gram = pickGrammar(grp.value); route('english'); });
  bar.appendChild(go);
  root.appendChild(bar);

  if (!enState.gram) enState.gram = pickGrammar('');
  const g = enState.gram;

  const card = el('section', 'card');
  card.innerHTML = `
    <div class="q-top"><span class="badge acc">${esc(g.point)}</span>
      <span class="badge">${esc(g.group)}</span><span class="badge">${esc(g.shell)}</span></div>`;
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
    if (g.cue) card.appendChild(el('p', 'tiny', `Từ gợi ý: <b>${esc(g.cue)}</b>`));
    const act = el('div', 'q-actions');
    const show = el('button', 'btn primary', 'Xem đáp án');
    show.addEventListener('click', () => { show.disabled = true; reveal(); });
    act.appendChild(show);
    card.appendChild(act);
  }

  root.appendChild(card);
}

function pickGrammar(group) {
  const all = Data.grammar();
  const pool = group ? all.filter((g) => g.group === group) : all;
  const p = pool.length ? pool : all;
  return p[Math.floor(Math.random() * p.length)];
}

/* ─────────────────────────────────────────────── Tiến độ */

VIEWS.progress = function (root) {
  root.appendChild(el('div', 'sect-title',
    '<h2>Tiến độ của bạn</h2><span class="sub">lưu trong máy này</span>'));

  const p = Progress.load();
  const lessons = Object.keys(p.lessons).length;
  const papers = Object.keys(p.papers).length;

  const stats = el('div', 'hero-stats');
  [
    ['Điểm', p.points.toFixed(2)],
    ['Bài đã học', lessons],
    ['Đề đã làm', papers],
  ].forEach(([label, val]) => {
    const s = el('div', 'hero-stat');
    s.innerHTML = `<b>${esc(String(val))}</b><span>${esc(label)}</span>`;
    stats.appendChild(s);
  });
  root.appendChild(stats);

  const per = el('section', 'card');
  per.innerHTML = '<div class="card-h"><h3>Theo môn</h3></div>';
  SUBJECTS.forEach((id) => {
    const s = Progress.state(id);
    const row = el('div', 'row');
    row.innerHTML = `
      <span class="row-av">${esc(sname(id)[0])}</span>
      <span class="row-name">${esc(sname(id))}</span>
      <span class="row-meta">${s.lessons} bài · cao nhất ${s.best.toFixed(2)}/10</span>
      <span class="badge ${s.advancedOpen ? 'ok' : ''}">${s.advancedOpen ? 'mở nâng cao' : 'chưa mở'}</span>`;
    per.appendChild(row);
  });
  root.appendChild(per);

  const hist = el('section', 'card');
  hist.innerHTML = '<div class="card-h"><h3>Đề đã làm</h3></div>';
  const ids = Object.keys(p.papers);
  if (!ids.length) {
    hist.appendChild(el('p', 'tiny', 'Chưa làm đề nào.'));
  } else {
    ids.slice(-15).reverse().forEach((id) => {
      const r = p.papers[id];
      const row = el('div', 'row');
      row.innerHTML = `
        <span class="row-name">${esc(id)}</span>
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
    route('progress');
  });
  act.appendChild(reset);
  root.appendChild(act);
};

/* ─────────────────────────────────────────────── khởi động */

function paintPoints() {
  const chip = $('#points-chip');
  if (chip) chip.textContent = Progress.state(State.subject).points.toFixed(2);
}

function boot() {
  Progress.load();
  Proctor.start();

  const bonus = Progress.loginBonus();
  paintPoints();
  if (bonus > 0) toast('Đăng nhập hôm nay: +' + bonus.toFixed(2) + ' điểm', 'ok');

  $$('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    route(b.dataset.go);
  }));

  window.addEventListener('hashchange', () => {
    const want = (location.hash || '#home').slice(1);
    if (want !== State.view) route(want, false);
  });

  const fromHash = (location.hash || '').replace(/^#/, '');
  route(VIEWS[fromHash] ? fromHash : 'home');
  paintPoints();

  // Trạng thái công khai: không chặn trang, không bắt buộc có máy chủ.
  if (typeof Status !== 'undefined') {
    Status.load().then((s) => {
      if (!s) return;

      if (s.maintenance) {
        document.body.appendChild(Status.curtain(s.note));
        // thử lại mỗi phút, để khi chủ web tắt bảo trì thì trang tự mở
        setInterval(() => Status.load().then((x) => {
          if (x && !x.maintenance) location.reload();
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
}

window.addEventListener('DOMContentLoaded', boot);
