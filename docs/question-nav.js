/* Một lượt có thứ tự cố định. Chuyển câu chỉ đọc lại kết quả; chỉ thao tác
   trả lời mới được gọi bộ chấm và cộng điểm. Không ghi gì vào sổ điểm khi thử lại. */
'use strict';

class QuestionRun {
  constructor(items, { scope = '', shuffle = false, make = item => item } = {}) {
    this.owner = Progress.storageKey();
    this.key = scope ? `${this.owner}:practice-v1:${scope}` : '';
    this.index = 0;
    this.records = new Map();
    this.make = make;
    this.seed = Math.floor(Math.random() * 4294967296);
    // Không ghép đáp án cũ với dữ liệu mới nếu bộ lọc, thứ tự hoặc đáp án đã đổi.
    if (this.key) {
      let fingerprint = 0;
      for (const q of items) {
        const mark = [q.id, q.word, q.stem, q.answer, q.meaning, q.edition].join('|');
        for (let n = 0; n < mark.length; n++) fingerprint = (Math.imul(fingerprint, 31) + mark.charCodeAt(n)) | 0;
      }
      this.version = `${items.length}:${fingerprint}`;
      this.restore(items.length);
    }
    this.items = shuffle ? QuestionRun.shuffle(items, this.seed) : items;
    this.cache = new Map();
    this.save();
  }

  // Chỉ phục vụ xáo trộn câu và phương án; cùng lượt, cùng câu thì cùng vị trí.
  static random(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(1664525, value) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  static shuffle(values, seed) {
    const roll = QuestionRun.random(seed);
    const out = values.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  restore(size) {
    try {
      const data = JSON.parse(sessionStorage.getItem(this.key));
      if (data?.version !== this.version || !Number.isInteger(data.seed) || !Array.isArray(data.records)) return;
      this.seed = data.seed;
      if (Number.isInteger(data.index) && data.index >= 0 && data.index < size) this.index = data.index;
      for (const row of data.records) {
        if (!Array.isArray(row)) continue;
        const [index, answer] = row;
        if (!Number.isInteger(index) || index < 0 || index >= size || typeof answer?.value !== 'string') continue;
        if (['right','wrong','seen','draft'].includes(answer.state)) this.records.set(index, answer);
      }
    } catch { /* Trình duyệt có thể không cho lưu phiên. */ }
  }

  save() {
    if (!this.key || this.owner !== Progress.storageKey()) return;
    try {
      sessionStorage.setItem(this.key, JSON.stringify({ version:this.version, seed:this.seed,
        index:this.index, records:[...this.records] }));
    } catch { /* Tiếp tục trong bộ nhớ đến khi rời màn hình. */ }
  }

  get question() {
    const i = this.index;
    if (!this.cache.has(i)) this.cache.set(i, this.make(this.items[i], this.seed ^ Math.imul(i + 1, 2654435761)));
    return this.cache.get(i);
  }
  get current() { return this.records.get(this.index); }
  get checked() { return !!this.current && this.current.state !== 'draft'; }
  get correct() { return this.count('right'); }
  count(state) {
    let n = 0;
    for (const answer of this.records.values()) if (answer.state === state) n++;
    return n;
  }
  move(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.items.length || index === this.index) return false;
    this.index = index;
    this.save();
    return true;
  }
  draft(value) {
    if (this.checked) return;
    if (value) this.records.set(this.index, { state:'draft', value });
    else this.records.delete(this.index);
    this.save();
  }
  finish(value, correct, elapsed = 0) {
    if (this.checked || this.owner !== Progress.storageKey()) return false;
    this.records.set(this.index, { value, state:correct === null ? 'seen' : correct ? 'right' : 'wrong', elapsed });
    this.save();
    return true;
  }
  retry(which = 'one') {
    if (which === 'all') {
      this.records.clear();
      this.index = 0;
    } else if (which === 'wrong') {
      const missed = [...this.records].filter(([, a]) => a.state === 'wrong');
      if (!missed.length) return false;
      this.index = Math.min(...missed.map(([i]) => i));
      for (const [i] of missed) this.records.delete(i);
    } else this.records.delete(this.index);
    this.save();
    return true;
  }
}

const QuestionNav = {
  pageSize:20,
  active:null,
  detach() {
    this.active?.close();
    this.active = null;
  },
  key(event) {
    const nav = this.active;
    if (!nav?.root.isConnected || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (gateOpen() || !$('#sheet-auth').hidden || document.querySelector('dialog[open]')) return;
    if (event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role="tablist"], [contenteditable]')) return;
    const direction = {ArrowLeft:-1, ArrowRight:1, '.':1, ',':-1}[event.key];
    if (direction && !event.repeat) {
      event.preventDefault();
      nav.move(nav.run.index + direction);
    }
  },
  mount(root, run, draw, { paper = false, onRetry, onMove, onEnd } = {}) {
    this.detach();
    if (!run.items.length) { root.appendChild(el('p', 'empty', 'Chưa có câu hỏi cho lựa chọn này.')); return; }
    const total = run.items.length;
    const shell = el('div', 'question-workspace' + (paper ? ' paper-run' : ' practice-run'));
    const stage = el('div', 'question-stage');
    const header = el('div', 'question-meter', `<strong role="status" aria-live="polite"></strong>
      <span class="question-score"></span><button type="button" id="nav-toggle-btn" class="btn" aria-haspopup="dialog" aria-expanded="false">${studyIcon('list')} Danh sách</button>`);
    const content = el('div', 'question-slot');
    content.tabIndex = -1;
    const footer = el('nav', 'q-footer', `
      <button class="btn" id="prev-btn" aria-keyshortcuts="ArrowLeft">${studyIcon('next')} Câu trước</button>
      <button class="btn ghost" id="retry-one-btn">${studyIcon('reset')} Làm lại câu này</button>
      <button class="btn primary" id="next-btn" aria-keyshortcuts="ArrowRight">Câu sau ${studyIcon('next')}</button>`);
    footer.setAttribute('aria-label','Chuyển câu');
    const prev = $('#prev-btn',footer), next = $('#next-btn',footer), retry = $('#retry-one-btn',footer);
    const end = el('button','btn primary','Kết thúc');
    if (onEnd) { end.addEventListener('click', onEnd); footer.appendChild(end); }
    const side = el('aside', 'question-panel');
    const panel = el('div','number-panel', `<div class="number-heading"><h3>Danh sách câu hỏi</h3>
      <button type="button" class="btn ghost" id="nav-close-btn" aria-label="Đóng danh sách">×</button></div>
      <div class="number-legend"><span data-status="current">Đang xem</span>${paper ? '<span data-status="answered">Đã làm</span>' : '<span data-status="right">Đúng</span><span data-status="wrong">Sai</span>'}
      <span data-status="empty">Chưa làm</span></div>
      <div class="number-pages"><button class="btn" aria-label="Nhóm câu trước">${studyIcon('next')}</button>
        <select aria-label="Chọn nhóm câu"></select><button class="btn" aria-label="Nhóm câu sau">${studyIcon('next')}</button></div>
      <nav id="q-grid" class="q-grid" aria-label="Chọn nhanh câu hỏi"></nav>
      <div class="retry-group"><button class="btn" id="retry-wrong-btn">Làm lại câu sai</button><button class="btn ghost" id="reset-btn">Làm lại tất cả</button></div>`);
    const trigger = $('#nav-toggle-btn', header);
    const dialog = el('dialog','question-drawer');
    dialog.setAttribute('aria-label','Danh sách câu hỏi');
    const numbers = $('#q-grid',panel), pages = $('.number-pages',panel);
    const select = $('select',pages), [back, forward] = $$('button',pages);
    const wrong = $('#retry-wrong-btn',panel), reset = $('#reset-btn',panel);
    $('.retry-group',panel).hidden = paper;
    stage.append(header,content,footer);
    side.appendChild(panel);
    shell.append(stage,side,dialog);
    root.appendChild(shell);
    const { pageSize:size } = this;
    const group = () => Math.floor(run.index/size);
    const last = Math.ceil(total/size) - 1;
    let page = group();
    let shown = -1;
    const labels = { empty:'chưa làm', right:'đúng', wrong:'sai', seen:'đã xem đáp án', draft:'đang làm', answered:'đã trả lời' };
    pages.hidden = !last;
    for (let i=0; i<=last; i++) select.add(new Option(`Câu ${i*size+1}–${Math.min(total,(i+1)*size)}`, String(i)));
    function grid() {
      if (shown !== page) {
        shown = page;
        numbers.replaceChildren();
        select.value = String(page);
        back.disabled = page === 0;
        forward.disabled = page === last;
        for (let i=page*size; i<Math.min(total,(page+1)*size); i++) {
          const b = el('button','q-num-btn',String(i+1));
          b.addEventListener('click', () => { close(); if (!move(i)) focusQuestion(); });
          numbers.appendChild(b);
        }
      }
      Array.from(numbers.children).forEach((b,j) => {
        const i = page*size+j;
        const state = run.records.get(i)?.state || 'empty';
        b.dataset.status = state;
        b.setAttribute('aria-label', `Câu ${i+1}, ${labels[state]}`);
        if (i === run.index) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
      });
    }
    function update() {
      const correct = run.correct, mistakes = run.count('wrong');
      const label = `Câu ${run.index+1} / ${total}`;
      if ($('strong',header).textContent !== label) $('strong',header).textContent = label;
      $('.question-score',header).textContent = paper ? `${run.count('answered')} đã làm` : `${correct} đúng · ${mistakes} sai`;
      prev.disabled = run.index === 0;
      const atEnd = run.index === total - 1;
      next.disabled = atEnd;
      next.hidden = !!onEnd && atEnd;
      end.hidden = !atEnd;
      retry.disabled = !run.current;
      wrong.disabled = !mistakes;
      reset.disabled = !run.records.size;
      wrong.textContent = mistakes ? `Làm lại câu sai (${mistakes})` : 'Làm lại câu sai';
      grid();
    }
    function close() {
      if (dialog.open) {
        dialog.close();
        side.appendChild(panel);
        trigger.setAttribute('aria-expanded','false');
      }
    }
    function focusQuestion() {
      content.focus({ preventScroll:true });
      const position = header.getBoundingClientRect().top;
      const top = document.querySelector('.topbar');
      const sticky = getComputedStyle(top).position === 'sticky' ? top.getBoundingClientRect().bottom : 0;
      if (position < sticky || position > innerHeight * .38) {
        window.scrollBy({ top:position - sticky - 12, behavior:'instant' });
      }
    }
    function render(focus = true) {
      page = group();
      content.replaceChildren();
      draw(content, run, update);
      update();
      if (focus) focusQuestion();
    }
    function move(i) {
      if (!shell.isConnected || !run.move(i)) return false;
      onMove?.(i);
      render();
      return true;
    }
    function redo(mode) {
      if (!shell.isConnected || (paper && mode !== 'one') || (mode === 'all' && !confirm('Làm lại tất cả câu trong phần này? Điểm đã nhận vẫn được giữ.'))) return;
      if (onRetry && !onRetry(run.index)) return;
      if (!run.retry(mode)) return;
      close(); render();
    }
    select.addEventListener('change', () => { page = Number(select.value); grid(); });
    back.addEventListener('click', () => { if (page > 0) { page--; grid(); } });
    forward.addEventListener('click', () => { if (page < last) { page++; grid(); } });
    prev.addEventListener('click', () => move(run.index - 1));
    next.addEventListener('click', () => move(run.index + 1));
    retry.addEventListener('click', () => redo('one'));
    wrong.addEventListener('click', () => redo('wrong'));
    reset.addEventListener('click', () => redo('all'));
    trigger.addEventListener('click', () => {
      page = group(); grid();
      dialog.appendChild(panel);
      trigger.setAttribute('aria-expanded','true');
      dialog.showModal();
      $('#nav-close-btn',panel).focus();
    });
    $('#nav-close-btn',panel).addEventListener('click',close);
    dialog.addEventListener('cancel',e => { e.preventDefault(); close(); });
    dialog.addEventListener('click',e => { if (e.target === dialog) close(); });
    this.active = { root:shell, run, move, close, update, render, focus:focusQuestion };
    render(false);
    return this.active;
  },
};
