/* Trang học và các thành phần dùng chung. Không có bản sao của ngân hàng câu hỏi. */
'use strict';
const STUDY_ICONS = {
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2"/>',
  notebook: '<rect x="5" y="3" width="15" height="18" rx="3"/><path d="M3 7h4m-4 5h4m-4 5h4m4-10h5m-5 4h3"/>',
  audio: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  audioStop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  cards: '<path d="m6 6-3 1a2 2 0 0 0-1 2l3 11a2 2 0 0 0 2 1.5l10-2"/><rect x="7" y="3" width="14" height="13" rx="2"/><path d="M11 7h6m-6 4h3"/>',
  bookmark: '<path d="M6 4.5C6 3.7 6.7 3 7.5 3h9c.8 0 1.5.7 1.5 1.5V21l-6-4-6 4z"/>',
  saved: '<path d="m5 12 5 5L20 6"/>',
  external: '<path d="M14 4h6v6m0-6L10 14M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  hide: '<path d="M3 3l18 18M10 5q7-1 12 7l-3 4M6 6q-3 3-4 6 7 11 15 5m-7-7 4 4"/>',
  user: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2"/>',
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5"/>',
  crown: '<path d="m3 6 5 5 4-7 4 7 5-5-2 12H5zM6 21h12"/>',
  book: '<path d="M2 5q5-2 10 1 5-3 10-1v14q-5-2-10 1-5-3-10-1zM12 6v14"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  school: '<path d="m2 9 10-5 10 5-10 5zM6 11v6q6 4 12 0v-6m4-2v7"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m9 13 2 2 5-5"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
};
function studyIcon(key) {
  return `<svg class="study-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STUDY_ICONS[key]}</svg>`;
}

function searchTerm(value) {
  return String(value || '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

// Lịch sử chỉ ghi lần học đầu, kết quả cuối mỗi mã đề và từng lượt đấu.
// Không suy ra thời gian sử dụng hoặc chuỗi ngày liên tiếp từ các mốc này.
const StudyJournal = {
  dayKey(date) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  },
  activity(state, subjects, now = new Date()) {
    const bucket = (id, label, title) => ({ id, label, title, lessons:0, papers:0, sprints:0, total:0 });
    const week = Array.from({length:7}, (_, i) => {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
      const label = ['CN','T2','T3','T4','T5','T6','T7'][day.getDay()];
      return bucket(this.dayKey(day), label, `${label}, ${day.getDate()}/${day.getMonth()+1}`);
    });
    const names = { toan:'Toán', vatly:'Lí', hoa:'Hoá', sinh:'Sinh', anh:'Anh', su:'Sử', dia:'Địa', van:'Văn' };
    const bySubject = subjects.map(id => bucket(id, names[id] || sname(id), sname(id)));
    const byDate = new Map(week.map(item => [item.id,item]));
    const byId = new Map(bySubject.map(item => [item.id,item]));
    function add(kind, subject, at) {
      if (!at) return;
      const date = new Date(at);
      if (!Number.isFinite(date.getTime()) || date > now) return;
      if (subject === 'van' && !byId.has(subject)) {
        const extra = bucket(subject, names[subject], sname(subject));
        bySubject.push(extra); byId.set(subject, extra);
      }
      const day = byDate.get(StudyJournal.dayKey(date));
      for (const row of [day, byId.get(subject)]) {
        if (row) { row[kind]++; row.total++; }
      }
    }
    for (const [key, at] of Object.entries(state.lessons || {})) add('lessons', key.split('|')[0], at);
    for (const paper of Object.values(state.papers || {})) add('papers', paper?.subject, paper?.at);
    for (const sprint of state.sprints || []) add('sprints', sprint?.subject, sprint?.at);
    return { week, subjects:bySubject };
  },
  plot(rows, mode) {
    const width = rows.length * 48;
    const peak = Math.max(1, ...rows.map(r => r.total));
    const labels = rows.map(r => `${r.title}: ${r.lessons} bài, ${r.papers} đề, ${r.sprints} lượt đấu`);
    const columns = rows.map((row, i) => {
      const x = 24 + i * 48;
      let top = 94;
      const bars = ['lessons', 'papers', 'sprints'].map(kind => {
        const h = row[kind] / peak * 70;
        top -= h;
        return h ? `<rect class="log-${kind}" x="${x - 9}" width="18" y="${top}" height="${h}" rx="2"/>` : '';
      }).join('');
      const active = mode === 'week' && i === rows.length - 1;
      return `<g${active ? ' class="today"' : ''}><title>${esc(labels[i])}</title>
        ${bars ? `<g class="plot-stack" style="--delay:${i * 32}ms">${bars}</g>` : ''}<text x="${x}" y="${top - 8}" class="plot-value${row.total ? '' : ' zero'}">${row.total}</text>
        <text x="${x}" y="116">${esc(row.label)}</text></g>`;
    });
    return `<svg class="week-plot" role="img" aria-label="${esc(labels.join('; '))}" viewBox="0 0 ${width} 122" width="${width}" height="122">
      <path d="M0 24H${width}M0 59H${width}" class="plot-rule" stroke-dasharray="3 5"/><path d="M0 94H${width}" class="plot-rule"/>
      ${columns.join('')}</svg>`;
  },
  overview(data) {
    const box = el('section','journal-overview');
    const head = el('div','journal-heading', '<h2>Hoạt động</h2>');
    const chart = el('div','journal-chart');
    const filter = Lexicon.segments([['week','7 ngày'],['subjects','Theo môn']], 'week', 'Thống kê trên máy này', update, 'view');
    filter.classList.add('journal-filter');
    head.appendChild(filter);
    const note = el('details', 'journal-info', `<summary>Cách tính trên máy này</summary>
      <p>Mỗi chủ đề ghi một lần vào ngày đầu tiên bạn trả lời đúng. Mỗi mã đề chỉ ghi kết quả mới nhất. Đấu trường tính từng lượt đã nộp. Không tính thẻ từ hay bài đang làm.</p>`);
    box.append(head, chart, note);
    function update(mode) {
      const rows = data[mode];
      const total = kind => rows.reduce((sum, row) => sum + row[kind], 0);
      const range = mode === 'week' ? '7 ngày gần nhất' : 'Tất cả các ngày';
      const label = total('total') ? range : mode === 'week' ? 'Chưa có hoạt động trong 7 ngày qua' : 'Chưa có hoạt động theo môn';
      chart.innerHTML = `<p class="chart-caption" role="status">${label}</p>${StudyJournal.plot(rows, mode)}
        <dl class="chart-key">${[['lessons','Bài học'],['papers','Đề thi'],['sprints','Lượt đấu']].map(([key,title]) =>
          `<div><dt><i class="log-${key}"></i>${title}</dt><dd>${total(key)}</dd></div>`).join('')}</dl>`;
    }
    update('week');
    return box;
  },
  // Lượt luyện do QuestionRun lưu trong sessionStorage; ở đây chỉ ghi đường vào của tài khoản đang học.
  routeKey() { return Progress.storageKey() + ':journal-route-v1'; },
  remember() {
    let route;
    if (Nav.tab === 'home' && State.question && !State.wrongMode && ['lesson','chapter'].includes(Nav.stage)) {
      route = { track:Nav.track, subject:Nav.subject, stage:Nav.stage, topic:State.question.topic };
    } else if (Nav.tab === 'english' && ['quiz','grammar'].includes(enState.tab)) {
      route = { english:enState.tab, filter:enState.tab === 'quiz' ? enState.quizLevel : enState.gramGroup };
    }
    if (route) {
      try { sessionStorage.setItem(this.routeKey(), JSON.stringify(route)); } catch { /* Trình duyệt có thể không cấp bộ nhớ phiên. */ }
    }
  },
  lastRoute() {
    let r;
    try { r = JSON.parse(sessionStorage.getItem(this.routeKey())); } catch { return null; }
    if (!r || typeof r !== 'object') return null;
    if (r.english === 'quiz' || r.english === 'grammar') {
      const quiz = r.english === 'quiz';
      const values = quiz ? Data.vocab().map(q => q.level) : Data.grammar().map(g => g.group);
      if (r.filter && !values.includes(r.filter)) return null;
      return { title:quiz ? 'Kiểm tra từ vựng' : 'Ngữ pháp tiếng Anh',
        description:r.filter ? (quiz ? `Trình độ ${r.filter}` : enLabel(r.filter)) : 'Tất cả câu hỏi',
        action:() => {
          enState.tab = r.english;
          enState[quiz ? 'quizLevel' : 'gramGroup'] = r.filter || '';
          goTab('english');
        } };
    }
    if (!['lesson','chapter'].includes(r.stage) || !['hk1','hk2','tonghop'].includes(r.track)
        || !TRACKS[r.track].subjects.includes(r.subject) || typeof r.topic !== 'string') return null;
    const pool = Data.questionsFor(r.subject, TRACKS[r.track].term).filter(q => q.topic === r.topic);
    if (!pool.length) return null;
    return { title:r.topic, description:`${sname(r.subject)} · ${TRACKS[r.track].name} · ${pool.length} câu`,
      action:() => { go(r.track, r.subject, r.stage); openLesson(r.subject, r.topic); } };
  },
  resume(state, subjects, wrong) {
    const route = this.lastRoute();
    if (route) return { ...route, kicker:'Mở lại bài gần đây', label:'Học tiếp' };
    if (wrong.length) {
      const id = wrong[0].subject;
      const n = wrong.filter(w => w.subject === id).length;
      return { kicker:'Ôn lại câu sai', title:sname(id), description:`Còn ${n} câu cần ôn trong môn này.`, label:'Ôn câu sai',
        action:() => { go('tonghop', id, 'lesson'); openWrongReview(id); } };
    }
    const recent = Object.entries(state.lessons || {}).filter(([key,at]) => subjects.includes(key.split('|')[0]) && Number.isFinite(Date.parse(at)))
      .sort(([,a],[,b]) => Date.parse(b) - Date.parse(a));
    if (recent.length) {
      const id = recent[0][0].split('|')[0];
      const topic = Data.topicsOf(id).find(t => !state.lessons[`${id}|${t.topic}`]);
      if (topic) return { kicker:`Chủ đề tiếp theo · ${sname(id)}`, title:topic.topic,
        description:`${topic.n} câu trong phần Tổng hợp`, label:'Vào bài học',
        action:() => { go('tonghop', id, 'lesson'); openLesson(id, topic.topic); } };
    }
    return { kicker:'Tổng hợp lớp 10–12', title:'Chọn môn để luyện tập',
      description:`${subjects.length} môn học, từ bài giảng đến đề thi.`, label:'Chọn môn học', action:() => go('tonghop') };
  },
  next(state, subjects, wrong) {
    const pick = this.resume(state, subjects, wrong);
    const panel = el('section','journal-resume');
    const text = el('div','journal-copy');
    if (ExamDraft.read()) renderExamDraft(text);
    const start = el('div','journal-intro', `<p class="journal-kicker">${studyIcon('notebook')}${esc(pick.kicker)}</p>
      <h2>${esc(pick.title)}</h2><p>${esc(pick.description)}</p>`);
    const goBtn = el('button','btn primary',`${esc(pick.label)} ${studyIcon('arrow')}`);
    goBtn.addEventListener('click',pick.action);
    start.appendChild(goBtn);
    text.appendChild(start);
    panel.appendChild(text);
    // Sổ, thẻ đánh dấu và bút chì; chỉ minh hoạ, không chứa dữ liệu tiến độ giả.
    panel.appendChild(el('div','journal-art',`<svg role="presentation" aria-hidden="true" width="252" height="208" viewBox="0 0 252 208" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <g transform="rotate(11 139 107)"><rect x="81" y="32" width="119" height="156" rx="11" fill="#396f73"/><rect x="88" y="29" width="109" height="153" rx="8" fill="#77c9b5"/>
        <path d="M108 37v137M119 82h62M119 91h43" stroke="#467b79" stroke-width="2"/></g>
      <g transform="rotate(-12 114 100)"><rect x="45" y="30" width="129" height="153" rx="11" fill="#092435"/>
        <rect x="45" y="26" width="129" height="151" rx="10" fill="#b8cebf"/><rect x="45" y="20" width="129" height="151" rx="10" fill="#f5efdc"/>
        <path d="M63 21v149" stroke="#cdd8cc" stroke-width="2"/><path d="M145 20h15v39l-7-6-8 6z" fill="#ec9656"/>
        <path d="M75 48h51M75 57h34" stroke="#255e69" stroke-width="4"/>
        <path d="M75 80h82M75 94h82M75 108h82M75 122h82M75 136h82M75 150h56" stroke="#b6c9c3" stroke-width="1.5"/>
        <path d="m77 74 3 3 6-8m-9 19 3 3 6-8m-9 19 3 3 6-8" stroke="#278277" stroke-width="2.5"/>
        <path d="M93 74h31m-31 14h47m-47 14h39" stroke="#688b8b" stroke-width="2"/>
        <path d="M39 39h13m-13 17h13m-13 17h13m-13 17h13m-13 17h13m-13 17h13m-13 17h13m-13 17h13" stroke="#8fb7b4" stroke-width="5"/></g>
      <g class="journal-pencil"><g transform="rotate(34 189 119)"><rect x="179" y="45" width="19" height="124" rx="4" fill="#ffc379"/><path d="M192 60h6v109h-6z" fill="#ed9752"/>
        <path d="M179 169h19l-9.5 24z" fill="#ffe3b3"/><path d="m185 185 3.5 8 3.5-8" fill="#243d48"/><path d="M179 56h19v8h-19z" fill="#d5e0d3"/>
        <path d="M179 48a5 5 0 0 1 5-5h9a5 5 0 0 1 5 5v8h-19z" fill="#fa9184"/></g></g>
      <path d="M27 46v14m-7-7h14m175 118v14m-7-7h14" stroke="#88dfcc" stroke-width="2"/></svg>`));
    return panel;
  },
};

function renderTracks(root) {
  const me = Accounts.current();
  if (!me) return;
  root.__homeClockCleanup?.();
  const clockDate = new Intl.DateTimeFormat('vi-VN', { timeZone:'Asia/Ho_Chi_Minh', day:'numeric', month:'numeric' });
  const clockTime = new Intl.DateTimeFormat('vi-VN', { timeZone:'Asia/Ho_Chi_Minh', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' });
  const clockParts = new Intl.DateTimeFormat('en-US', { timeZone:'Asia/Ho_Chi_Minh', weekday:'short' });
  const weekday = { Sun:'Chủ nhật', Mon:'Thứ 2', Tue:'Thứ 3', Wed:'Thứ 4', Thu:'Thứ 5', Fri:'Thứ 6', Sat:'Thứ 7' };
  const clockText = () => {
    const now = new Date();
    const dateParts = Object.fromEntries(clockDate.formatToParts(now).map(part => [part.type, part.value]));
    return { date:`${weekday[clockParts.format(now)] || clockParts.format(now)}, ngày ${dateParts.day} tháng ${dateParts.month}`, time:clockTime.format(now) };
  };
  const stopClock = () => { if (root.__homeClockTimer) clearInterval(root.__homeClockTimer); root.__homeClockTimer = null; root.__homeClockCleanup = null; };
  const state = Progress.load();
  const subjects = TRACKS.tonghop.subjects;
  const lessons = Math.max(Number(me.lessons) || 0, Object.keys(state.lessons).length);
  const papers = Math.max(Number(me.papers) || 0, Object.keys(state.papers).length);
  const bank = Data.bank();
  const valid = new Set(bank.map(q => `${q.subject}|${q.id}`));
  const wrong = Progress.wrongList().filter(w => valid.has(`${w.subject}|${w.id}`));
  const welcome = el('header', 'welcome', `<div class="journal-greeting"><p>${studyIcon('calendar')}<span data-current-date></span><span class="greeting-separator" aria-hidden="true">·</span><time data-current-clock aria-label="Giờ hiện tại"></time></p>
    <h1>Chào ${esc(me.display || me.username)}!</h1></div>
    <dl><div><dt>Điểm tích luỹ</dt><dd data-current-points>${currentPoints().toFixed(2)}</dd></div>
    <div><dt>Bài đã học</dt><dd>${lessons}</dd></div><div><dt>Đề đã làm</dt><dd>${papers}</dd></div></dl>`);
  const refreshClock = () => {
    const current = clockText();
    welcome.querySelector('[data-current-date]').textContent = current.date;
    welcome.querySelector('[data-current-clock]').textContent = current.time;
  };
  refreshClock();
  root.__homeClockCleanup = stopClock;
  root.__homeClockTimer = setInterval(refreshClock, 1000);
  const openProfile = el('button', 'home-profile', `Hồ sơ ${studyIcon('next')}`);
  openProfile.addEventListener('click', () => goTab('profile'));
  welcome.appendChild(openProfile);
  root.appendChild(welcome);

  const grid = el('div', 'study-grid');
  const main = el('div', 'journal-main');
  const aside = el('div', 'journal-side');
  main.appendChild(StudyJournal.next(state, subjects, wrong));
  const section = el('section', 'pathways', '<h2>Lộ trình ôn tập</h2>');
  const box = el('div', 'tracks');
  const details = {
    hk1:['book', 'Học theo chương và luyện đề kỳ 1.'],
    hk2:['layers', 'Ôn từng chủ đề và luyện đề kỳ 2.'],
    tonghop:['school', 'Ôn kiến thức của cả ba lớp.'],
    tn:['list', 'Tự chọn độ dài và thứ tự đáp án.'],
  };
  for (const [id, track] of Object.entries(TRACKS)) {
    const [icon, desc] = details[id];
    const count = id === 'tn' ? track.subjects.reduce((n, subject) => n + examPool(subject).length, 0)
      : bank.filter(q => track.subjects.includes(q.subject) && (!track.term || q.term === track.term)).length;
    const tile = el('button', 'track', `<span class="path-icon">${studyIcon(icon)}</span>
      <b>${esc(track.name)}</b><p>${desc}</p><span class="track-meta">${track.subjects.length} môn · ${count.toLocaleString('vi-VN')} câu</span>${studyIcon('next')}`);
    tile.dataset.track = id;
    tile.addEventListener('click', () => go(id, '', ''));
    box.appendChild(tile);
  }
  section.appendChild(box);
  main.appendChild(section);
  Revision.link(main);
  if (wrong.length) {
    const review = el('section', 'review-shortcuts', `<h2>Câu cần ôn lại <span>${wrong.length}</span></h2>`);
    for (const id of subjects) {
      const n = wrong.filter(w => w.subject === id).length;
      if (!n) continue;
      const b = el('button', 'btn', `${esc(sname(id))} · ${n} câu ${studyIcon('next')}`);
      b.addEventListener('click', () => { go('tonghop', id, 'lesson'); openWrongReview(id); });
      review.appendChild(b);
    }
    main.appendChild(review);
  }
  aside.appendChild(StudyJournal.overview(StudyJournal.activity(state, subjects)));
  const quick = el('section', 'quick-study', `<h2>Tiến độ theo môn</h2>
    <label class="study-search">${studyIcon('search')}<input type="search" autocomplete="off" placeholder="Tìm môn hoặc chủ đề" aria-label="Tìm môn hoặc chủ đề"></label>`);
  const results = el('div', 'quick-list');
  const input = $('input', quick);
  const items = subjects.flatMap(id => {
    const topics = Data.topicsOf(id);
    const done = topics.filter(t => state.lessons[`${id}|${t.topic}`]).length;
    return [{ id, title:sname(id), done, total:topics.length }, ...topics.map(({ topic, n }) => ({ id, title:topic, topic, n }))];
  });
  const note = el('p','quick-note');
  note.setAttribute('role', 'status');
  function find() {
    const q = searchTerm(input.value);
    const matches = items.filter(row => q ? searchTerm(`${sname(row.id)} ${row.title}`).includes(q) : !row.topic);
    results.replaceChildren();
    note.textContent = q ? `${matches.length} kết quả` : 'Chủ đề đã học trên máy này';
    if (!matches.length) results.appendChild(el('p', 'tiny', 'Không có kết quả. Thử tên môn hoặc từ khoá khác.'));
    for (const row of matches) {
      const track = !row.topic ? `<span class="quick-bar"><i style="transform:scaleX(${row.done / (row.total || 1)})"></i></span>` : '';
      const meta = row.topic ? `${sname(row.id)} · ${row.n} câu` : `${row.done}/${row.total}`;
      const b = el('button', 'quick-item', `<span class="quick-label"><b>${esc(row.title)}</b>${row.topic ? `<small>${esc(meta)}</small>` : ''}</span>
        ${track}${row.topic ? '' : `<small>${esc(meta)}</small>`}${studyIcon('next')}`);
      if (row.topic) b.classList.add('quick-topic');
      b.addEventListener('click', () => {
        go('tonghop', row.id, 'lesson');
        if (row.topic) openLesson(row.id, row.topic);
      });
      results.appendChild(b);
    }
    results.scrollTop = 0;
  }
  input.addEventListener('input',find);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) results.querySelector('button')?.click(); });
  find();
  quick.append(note, results);
  aside.appendChild(quick);
  grid.append(main, aside);
  root.appendChild(grid);
}

function gateConnection() {
  const net = $('#gate-net');
  if (!net) return;
  const checking = !!Accounts._checking;
  const form = $('#gate-body form');
  const reg = !!$('#gr-u');
  const noClass = Accounts.offline && !!Accounts.api;
  const localChoice = $('#gate-local');
  localChoice.hidden = checking || !noClass;
  const locked = checking || (noClass && !localChoice.querySelector('input').checked);
  if (form) form.setAttribute('aria-busy', String(checking));
  net.className = checking ? '' : Accounts.offline ? 'warn' : 'ok';
  net.textContent = checking ? 'Đang kết nối với lớp…' : Accounts.offline
    ? 'Chế độ trên máy · Điểm chỉ lưu trong trình duyệt này.' : 'Đã kết nối với lớp';
  $('#gate-retry').hidden = checking || !Accounts.offline || !Accounts.api;
  const submit = $('#gate-body [type="submit"]');
  if (submit) submit.disabled = locked || !!form.dataset.wait || !!form.dataset.submitting;
  const note = $('.gate-sub');
  const list = $('#gate-classes');
  if (list) {
    list.replaceChildren();
    for (const c of Accounts.classes()) {
      if (/^12[A-Z]{1,2}\d{1,3}$/.test(c?.code)) list.appendChild(new Option(c.name || c.code, c.code));
    }
  }
  if (!form) return;
  note.textContent = checking ? 'Nhập thông tin tài khoản của bạn.' : Accounts.offline
    ? (reg ? 'Tạo tài khoản riêng trên máy này, không gửi lên lớp.' : 'Đăng nhập bằng tài khoản đã tạo trên máy này.')
    : (reg ? 'Nhập lớp của bạn để gửi yêu cầu duyệt tới Cường.' : 'Dùng tài khoản đã được Cường duyệt để vào học.');
}

function passwordField(id, mode) {
  return `<div class="fld"><label for="${id}">Mật khẩu</label><div class="gate-input">${studyIcon('lock')}
    <input id="${id}" type="password" autocomplete="${mode}-password" required ${mode === 'new' ? 'minlength="6" maxlength="128" placeholder="Ít nhất 6 ký tự"' : 'placeholder="Nhập mật khẩu"'}>
    <button type="button" class="reveal-pass" aria-label="Hiện mật khẩu" aria-pressed="false">${studyIcon('eye')}</button></div></div>`;
}
function gatePane(mode) {
  const body = $('#gate-body');
  const reg = mode === 'register';
  const id = reg ? 'gr' : 'gk';
  gateMsg('');
  $('.gate-title').textContent = reg ? 'Tạo tài khoản' : 'Đăng nhập';
  body.innerHTML = `<form class="gate-form">
    <div class="fld"><label for="${id}-u">Tên đăng nhập</label><div class="gate-input">${studyIcon('user')}
      <input id="${id}-u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required placeholder="${reg ? '3–24 ký tự, chữ thường, số hoặc _' : 'Nhập tên đăng nhập'}"></div></div>
    ${passwordField(id + '-p', reg ? 'new' : 'current')}
    ${reg ? `<div class="fld"><label for="gr-confirm">Nhập lại mật khẩu</label><div class="gate-input">${studyIcon('lock')}
      <input id="gr-confirm" autocomplete="new-password" type="password" maxlength="128" placeholder="Nhập lại để xác nhận" required></div></div>
    <div class="gate-pair"><div class="fld"><label for="gr-d">Tên hiển thị</label><div class="gate-input"><input id="gr-d" autocomplete="nickname" minlength="2" maxlength="24" placeholder="Minh Anh" required></div></div>
      <div class="fld"><label for="gr-c">Lớp</label><div class="gate-input"><input id="gr-c" list="gate-classes" maxlength="10" placeholder="12A1" autocapitalize="characters" required><datalist id="gate-classes"></datalist></div></div></div>` : ''}
    <button class="btn primary wide" type="submit" id="${id}-go">${reg ? 'Tạo tài khoản' : 'Vào học'} ${studyIcon('arrow')}</button>
    </form><div class="gate-seg">${reg ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}<button class="seg-b" type="button">${reg ? 'Đăng nhập' : 'Tạo tài khoản'}</button></div>`;
  const pass = $(`#${id}-p`);
  const confirm = $('#gr-confirm');
  confirm?.addEventListener('input', () => {
    if (confirm.hasAttribute('aria-invalid')) {
      confirm.removeAttribute('aria-invalid');
      gateMsg('');
    }
  });
  const reveal = $('.reveal-pass', body);
  reveal.addEventListener('click', () => {
    const hidden = pass.type === 'password';
    pass.type = hidden ? 'text' : 'password';
    if (confirm) confirm.type = pass.type;
    reveal.innerHTML = studyIcon(hidden ? 'hide' : 'eye');
    reveal.setAttribute('aria-label', hidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
    reveal.setAttribute('aria-pressed', String(hidden));
  });
  const toggle = $('.seg-b', body);
  toggle.addEventListener('click', () => {
    const username = $(`#${id}-u`).value;
    gatePane(reg ? 'login' : 'register');
    const field = $('input', body);
    field.value = username;
    if (matchMedia('(pointer:fine)').matches) field.focus();
  });
  gateConnection();
  const form = $('form', body);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = $('button[type="submit"]', form);
    if (submit.disabled || form.dataset.submitting === 'true' || !form.isConnected) return;
    gateMsg('');
    if (reg && pass.value !== confirm.value) {
      gateMsg('Hai mật khẩu chưa khớp. Kiểm tra lại ô xác nhận.');
      confirm.setAttribute('aria-invalid', 'true');
      confirm.setAttribute('aria-describedby', 'gate-msg');
      confirm.focus();
      return;
    }
    confirm?.removeAttribute('aria-invalid');
    if (reg && !/^12[A-Z]{1,2}\d{1,3}$/.test($('#gr-c').value.trim().toUpperCase().replace(/[ -]/g, ''))) {
      gateMsg('Nhập lớp theo mẫu 12A1 hoặc 12C12.');
      $('#gr-c').focus();
      return;
    }
    form.dataset.submitting = 'true';
    const local = $('#gate-local input');
    local.disabled = true;
    submit.disabled = toggle.disabled = $('#gate-retry').disabled = true;
    const label = submit.innerHTML;
    submit.textContent = reg ? 'Đang tạo…' : 'Đang đăng nhập…';
    try {
      const username = $(`#${id}-u`).value;
      const user = reg ? await Accounts.register({ username, password: pass.value, display: $('#gr-d').value, cls: $('#gr-c').value })
        : await Accounts.login(username, pass.value);
      if (!form.isConnected) return;
      if (user.pending) {
        $('.gate-title').textContent = 'Đã gửi đăng ký';
        $('.gate-sub').textContent = `Tài khoản @${user.username} đang chờ Cường duyệt.`;
        body.innerHTML = '<button class="btn primary wide" type="button">Quay lại đăng nhập</button>';
        const back = $('button', body);
        back.addEventListener('click', () => { gatePane('login'); $('#gk-u').value = user.username; $('#gk-p').focus(); });
        back.focus();
        return;
      }
      enterSite();
      toast(`Chào ${user.display}`, 'ok');
    } catch (e) {
      if (e.moderation && e.moderation.kind !== 'pending') {
        Accounts.moderation = e.moderation;
        showModeration(e.moderation);
      } else {
        gateMsg(e.message);
        if (e.retryAfterSec) {
          const until = Date.now() + e.retryAfterSec * 1000;
          const countdown = setInterval(() => {
            if (!form.isConnected) { clearInterval(countdown); return; }
            const n = Math.max(0, Math.ceil((until - Date.now()) / 1000));
            if (!n) {
              clearInterval(countdown);
              delete form.dataset.wait;
              submit.innerHTML = label;
              gateConnection(); gateMsg('');
            } else submit.textContent = `Thử lại sau ${n} giây`;
          }, 1000);
          form.dataset.wait = 'true';
        }
      }
    } finally {
      if (form.isConnected) {
        delete form.dataset.submitting;
        submit.innerHTML = label;
        submit.disabled = !!form.dataset.wait;
        local.disabled = toggle.disabled = $('#gate-retry').disabled = false;
      }
    }
  });
}

function showGate(mode) {
  if ($('#gate')) return;
  const gate = el('div', 'gate', `
    <aside class="study-scene">
      ${studyScene()}
      <div class="scene-copy"><div class="gate-brand"><img src="assets/book.svg" alt="" width="40" height="40">Hcung</div>
        <h2>Sổ học tập<br>của bạn</h2>
        <p>Ôn từng chương, luyện đề và xem lại câu sai.</p>
      </div>
    </aside>
    <main class="gate-column"><section class="gate-box" aria-labelledby="gate-title">
      <p class="gate-edition">${studyIcon('notebook')} Ôn thi tốt nghiệp THPT</p>
      <h1 id="gate-title" class="gate-title">Đăng nhập</h1>
      <p class="gate-sub"></p>
      <label id="gate-local" hidden><input type="checkbox">Dùng tài khoản riêng trên máy này, không đồng bộ với lớp</label>
      <div id="gate-body"></div>
      <p class="auth-msg" role="alert" id="gate-msg" hidden></p>
      <div class="gate-foot"><span role="status" id="gate-net"></span><button id="gate-retry" type="button" hidden>Thử lại</button></div>
    </section></main>`);
  bindStudyScene(gate.querySelector('.study-scene'));
  gate.id = 'gate';
  document.body.appendChild(gate);
  document.body.classList.add('gated');
  $('#gate-retry').addEventListener('click', () => {
    // Không mang mật khẩu vừa nhập ở chế độ trên máy sang máy chủ.
    for (const field of $$('#gate-body input[autocomplete$="-password"]')) field.value = '';
    $('#gate-local input').checked = false;
    gateMsg('');
    connectGate();
  });
  $('#gate-local input').addEventListener('change', gateConnection);
  gatePane(mode || 'login');
}
