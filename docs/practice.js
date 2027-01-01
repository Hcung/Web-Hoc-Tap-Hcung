/* Nội dung chữa bài lấy từ nguồn; không sinh lời giải cho câu chỉ có đáp án. */
'use strict';

const Practice = {
  text(value) {
    const s = typeof value === 'string' ? value.trim().replace(/\r\n?/g, '\n') : '';
    return /^[.\s…]+$/.test(s) ? '' : s;
  },

  // Chỉ đổi nhãn phương án có ngữ cảnh rõ ràng, không đổi tên điểm hình học, gene hay công thức.
  explanation(q) {
    const source = this.text(q.explain);
    if (!q.optionOrder) return source;
    const labels = Object.keys(q.options || {}).sort();
    const letter = (old) => labels[q.optionOrder.indexOf(old)] || old;
    return source.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$|((?:[Đđ]áp án(?: đúng)?(?: là)?|[Cc]họn|[Pp]hương án(?: nào trong)?)\s*:?\s*)([A-E]\b(?:\s*(?:,|và|hoặc)\s*[A-E]\b)*)/gu,
      (match, prefix, keys) => keys ? prefix + keys.replace(/[A-E]/g, letter) : match);
  },

  // Tách các câu để chọn đúng đoạn liên quan, vẫn giữ nguyên công thức và số thập phân.
  sentences(text) {
    const source = this.text(text);
    if (!source) return [];
    const parts = [];
    let start = 0, math = '', depth = 0;
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === '$' && source[i - 1] !== '\\') {
        const token = source[i + 1] === '$' ? '$$' : '$';
        math = math === token ? '' : token;
        i += token.length - 1;
      } else if (!math) {
        if ('([{'.includes(c)) depth++;
        if (')]}'.includes(c) && depth) depth--;
        if (!depth && (c === '\n' || ('.!?'.includes(c) && /\s/.test(source[i + 1] || '')))) {
          const part = source.slice(start, i + 1).trim();
          if (part) parts.push(part);
          start = i + 1;
        }
      }
    }
    const rest = source.slice(start).trim();
    if (rest) parts.push(rest);
    return parts;
  },

  // Chọn đúng đoạn nói về phương án đang được chữa, không kéo theo phần tổng kết.
  choiceFocus(text, choice) {
    const tokens = this.text(choice).toLocaleLowerCase('vi').match(/[\p{L}\p{N}]{4,}/gu) || [];
    if (!tokens.length) return '';
    const stop = new Set(['phương', 'phần', 'trong', 'được', 'của', 'với', 'một', 'những', 'chất', 'không']);
    const useful = tokens.filter(token => !stop.has(token));
    let best = '', score = 0;
    for (const part of this.sentences(text)) {
      const lower = part.toLocaleLowerCase('vi');
      const current = useful.reduce((sum, token) => sum + (lower.includes(token) ? 1 : 0), 0);
      if (current > score) { score = current; best = part; }
    }
    return score ? best : '';
  },

  // Tách các ý a)/b)/c)/d) để chữa đúng phần người học vừa sai.
  labeledParts(text) {
    const source = this.text(text);
    if (!source) return [];
    const marks = [...source.matchAll(/(?:^|\n)\s*([a-d])[).:]\s*/gi)];
    if (marks.length < 2) return [];
    return marks.map((mark, i) => source.slice(mark.index + mark[0].length, marks[i + 1]?.index ?? source.length).trim()).filter(Boolean).map((part, i) => `${marks[i][1].toLowerCase()}) ${part}`);
  },

  // Bỏ câu tổng kết các phương án khác; phần này không giải thích lựa chọn đang xem.
  trimGeneric(text) {
    return this.text(text).replace(/\s*(?:Các|Những)\s+(?:ý|phương án|câu|đáp án)\s+còn lại\b[^.!?]*(?:[.!?]|$)\s*$/iu, '').trim();
  },

  // Lấy một ý trọn vẹn. Không đoán điểm ngắt trong biểu thức, số thập phân hay ngoặc.
  excerpt(text, focus = '') {
    if (!text) return '';
    const limit = 210;
    if (text.length <= limit && !text.includes('\n')) return text;
    const ideas = [];
    let start = 0, math = '', depth = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '$' && text[i - 1] !== '\\') {
        const token = text[i + 1] === '$' ? '$$' : '$';
        math = math === token ? '' : token;
        i += token.length - 1;
      } else if (!math) {
        if ('([{'.includes(c)) depth++;
        if (')]}'.includes(c) && depth) depth--;
        if (depth) continue;
        if (c === '\n' || ('.!?'.includes(c) && /\s/.test(text[i + 1] || '')
            && !/(?:^|\s)(?:[A-ZĐ]|ThS|TS|TP)\.$/u.test(text.slice(start, i + 1)))) {
          ideas.push(text.slice(start, i + 1).trim());
          start = i + 1;
        }
      }
    }
    if (!depth && !math) ideas.push(text.slice(start).trim());
    const usable = ideas.filter((s) => s.length > 5 && s.length <= limit && !/[:=+–→⇒]$/.test(s));
    if (focus) return usable.find((line) => /^[•\-–]?\s*([a-d])[).:]/i.exec(line)?.[1]?.toLowerCase() === focus) || '';
    return usable.find((line) => !/^(?:Dẫn chứng|Đáp án đúng|Đáp số)\s*:/i.test(line)) || usable[0] || '';
  },

  solution(q, given) {
    const choices = q.shell === 'error' ? q.parts : q.options;
    const mcq = !!choices && Object.keys(choices).length > 0;
    const correct = mcq ? Grade.letter(q.answer) : q.type === 'true_false' ? Grade.marks(q.answer) : String(q.answer ?? '');
    const withText = (value) => mcq && Object.hasOwn(choices, value) ? `${value}. ${choices[value]}` : value;
    const selectedKey = mcq && Object.hasOwn(choices, given) ? given : correct;
    const notes = {};
    if (mcq && q.optionExplanations) {
      // optionExplanations dùng khóa ngân hàng; map ngược về khóa gốc khi đề đã đảo.
      const originalKey = (key) => q.optionOrder
        ? q.optionOrder[Object.keys(choices).sort().indexOf(key)]
        : key;
      for (const key of new Set([selectedKey, correct])) {
        const note = this.text(q.optionExplanations[originalKey(key)] ?? q.optionExplanations[key]);
        if (note) notes[key] = note;
      }
    }
    const explain = this.explanation(q);
    const rawSource = explain || this.text(q.example);
    const attempted = given != null && String(given).trim() !== '';
    const missed = q.type === 'true_false' && attempted
      ? [...correct].flatMap((mark, i) => mark !== given?.[i] ? [i] : [])
      : [];
    const parts = this.labeledParts(rawSource);
    const focusedParts = missed.length && parts.length
      ? missed.map(i => parts.find(part => part.startsWith(`${'abcd'[i]})`))).filter(Boolean)
      : [];
    const selectedNote = notes[selectedKey];
    const correctNote = notes[correct];
    const noteParts = selectedKey !== correct
      ? [selectedNote && `Phương án bạn chọn (${selectedKey}): ${selectedNote}`, correctNote && `Đáp án đúng (${correct}): ${correctNote}`]
      : [correctNote];
    const generic = this.trimGeneric(rawSource);
    const optionFocus = mcq
      ? this.choiceFocus(rawSource, choices[selectedKey] || choices[correct])
      : '';
    const focused = [...focusedParts, ...noteParts.filter(Boolean)].join('\n')
      || optionFocus || generic;
    const concise = focused.replace(/^[Đđ]áp án đúng là [A-E]\b\s*[.:—–-]?\s*/, '')
      .replace(/([a-d][).:]\s*(Đúng|Sai):)\s*\2\.\s*/gi, '$1 ');
    const short = focusedParts.length > 1
      ? focusedParts.map(part => this.excerpt(part) || part).join('\n')
      : this.excerpt(concise);
    const formula = this.text(q.formula);
    const more = !!(formula || rawSource);
    return { correct, answer: withText(correct), given: withText(given), source: rawSource, focused: concise, short, formula, notes, more };
  },

  question(host, q, given, correct) {
    host.appendChild(el('p', 'practice-prompt', esc(q.stem)));
    mountFigure(host, q);
    if (q.type === 'mcq') {
      for (const [key, text] of Object.entries(q.options || {})) {
        const note = key === correct ? ' · Đúng' : key === given ? ' · Bạn chọn' : '';
        host.appendChild(el('p', '', `<b>${esc(key)}.</b> ${esc(text)}<b>${note}</b>`));
      }
    } else if (q.type === 'true_false') {
      q.statements.forEach((s, i) => {
        const mark = correct[i] === 'Đ' ? 'Đúng' : 'Sai';
        host.appendChild(el('p', '', `<b>${esc(s.key)})</b> ${esc(s.text)} · <b>${mark}</b>`));
      });
    }
  },

  renderAnswer(host, q, given, { review = false } = {}) {
    const { correct, answer, given: selected, short, source, focused, formula, notes, more } = this.solution(q, given);
    const panel = el('div', 'practice-answer');
    if (q.type === 'true_false') {
      panel.appendChild(el('p', 'practice-key', 'Đáp án từng ý'));
      const marks = el('div', 'practice-marks');
      [...correct].forEach((mark, i) => {
        const pick = given?.[i];
        const wrong = pick !== mark;
        const yours = pick === 'Đ' ? 'Đúng' : pick === 'S' ? 'Sai' : '';
        const note = wrong ? `<small>${yours ? 'Bạn chọn ' + yours : 'Bỏ trống'}</small>` : '';
        marks.appendChild(el('span', wrong ? 'missed' : '', `<b>${esc(q.statements?.[i]?.key || 'abcd'[i])}) ${mark === 'Đ' ? 'Đúng' : 'Sai'}</b>${note}`));
      });
      panel.appendChild(marks);
    } else {
      const label = q.shell === 'error' ? 'Phần có lỗi' : q.word ? 'Nghĩa đúng' : 'Đáp án';
      panel.appendChild(el('p', 'practice-key', `${label}: <strong>${esc(answer || '—')}</strong>`));
      if (review && selected && selected !== answer) panel.appendChild(el('p', 'practice-given', `Bạn trả lời: ${esc(selected)}`));
    }
    if (short) panel.appendChild(el('p', 'practice-why', `${q.example && !q.explain ? '<b>Ví dụ:</b> ' : ''}${esc(short)}`));
    host.appendChild(panel);
    typeset(panel);
    if (!review && !more) return;
    const det = el('details', 'practice-full' + (review ? ' res-explain' : ''));
    const title = review ? (more ? 'Câu hỏi và lời giải' : 'Xem câu hỏi') : 'Xem lời giải đầy đủ';
    det.appendChild(el('summary', '', title));
    det.addEventListener('toggle', () => {
      if (!det.open || det.childElementCount > 1) return;
      if (review) this.question(det, q, given, correct);
      if (formula) det.appendChild(el('div', 'formula', esc(formula)));
      if (source && more) det.appendChild(el('p', 'practice-source', esc(source)));
      for (const [key, content] of Object.entries(notes)) {
        det.appendChild(el('p', 'practice-note', `<b>${esc(key)}.</b> ${esc(content)}`));
      }
      typeset(det);
    });
    host.appendChild(det);
  },

  feedback(q, given, ok) {
    const fb = el('div', 'feedback practice-feedback' + (ok === null ? '' : ok ? ' ok' : ' bad'));
    fb.setAttribute('role', 'status');
    fb.appendChild(el('h4', '', ok === null ? 'Xem đáp án' : ok ? 'Chính xác' : 'Chưa đúng'));
    this.renderAnswer(fb, q, given);
    return fb;
  },
};

const PaperPicker = {
  pageSize: 12,
  last: null,

  normalize(value) {
    return searchTerm(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  },

  entries(papers, saved, draft) {
    return papers.map((paper) => {
      const result = saved[paper.id];
      const resume = draft?.id === paper.id && draft.subject === paper.subject;
      const status = resume ? 'draft' : result ? 'done' : 'new';
      const words = this.normalize([paper.title, paper.author, paper.topic, paper.term, TERM[paper.term]].join(' '));
      return { paper, words, status, result, draft: resume ? draft : null };
    });
  },

  page(entries, filters) {
    const words = this.normalize(filters.query).split(' ').filter(Boolean);
    const rows = entries.filter((row) => (!filters.term || row.paper.term === filters.term)
      && (!filters.status || row.status === filters.status) && words.every((word) => row.words.includes(word)));
    const total = rows.length;
    const pages = Math.ceil(total / this.pageSize);
    const page = Math.min(pages, Math.max(1, Math.trunc(filters.page) || 1));
    const start = page ? (page - 1) * this.pageSize : 0;
    return { page, pages, total, first: total ? start + 1 : 0, last: Math.min(total, start + this.pageSize),
      rows: rows.slice(start, start + this.pageSize) };
  },

  tile(entry, open) {
    const { paper, status, result, draft } = entry;
    const size = paper.questions?.length ?? paper.count;
    const text = draft ? `Đang làm · ${draft.answered}/${size}` : result ? `Đã làm · ${Number(result.score).toFixed(2)}/10` : 'Chưa làm';
    const author = [...new Set([paper.author, paper.topic].filter(Boolean))].join(' · ');
    const btn = el('button', `paper is-${status}`);
    btn.innerHTML = `<span class="paper-top"><span>${esc(TERM[paper.term] || paper.term || 'Luyện tập')}</span><span>${esc(size)} câu</span></span>
      <h4>${esc(paper.title)}</h4>${author ? `<span class="paper-author">${esc(author)}</span>` : ''}
      <span class="paper-foot"><span>${esc(text)}</span><strong>${draft ? 'Làm tiếp' : result ? 'Làm lại' : 'Bắt đầu'} ${studyIcon('next')}</strong></span>`;
    btn.addEventListener('click', () => open(entry, btn));
    return btn;
  },

  render(box, papers, subject, stage, term) {
    const owner = Progress.storageKey();
    const key = `${owner}:${Nav.track}:${subject}:${stage}`;
    if (this.last?.key !== key) this.last = { key, term, status: '', query: '', page: 1 };
    const filters = this.last;
    const entries = this.entries(papers, Progress.load().papers, ExamDraft.read());
    const terms = Object.entries(TERM).filter(([id]) => id === term || papers.some((p) => p.term === id));
    box.innerHTML = `<div class="paper-tools">
      <label class="paper-field">Tìm đề<span class="study-search">${studyIcon('search')}
        <input type="search" autocomplete="off" id="paper-search" placeholder="Tên đề, chủ đề hoặc giáo viên"></span></label>
      <label class="paper-field">Học kỳ<select id="paper-term"><option value="">Tất cả</option>
        ${terms.map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join('')}</select></label>
      <label class="paper-field">Trạng thái<select id="paper-status"><option value="">Tất cả</option>
        <option value="new">Chưa làm</option><option value="draft">Đang làm</option><option value="done">Đã làm</option></select></label>
      </div><div class="paper-totals"><span role="status" tabindex="-1"></span>
        <button type="button" class="paper-reset">Bỏ lọc</button></div>
      <div class="paper-grid"></div><nav class="paper-pager" aria-label="Phân trang danh sách đề">
        <button class="btn" type="button" data-direction="-1">Trước</button>
        <select aria-label="Chọn trang"></select><button class="btn" type="button" data-direction="1">Sau</button></nav>`;
    const input = $('#paper-search', box), period = $('#paper-term', box), status = $('#paper-status', box);
    const counter = $('.paper-totals [role="status"]', box), reset = $('.paper-reset', box);
    const grid = $('.paper-grid', box), pager = $('.paper-pager', box);
    const pages = $('select', pager), [prev, next] = $$('button', pager);
    input.value = filters.query;
    period.value = filters.term;
    status.value = filters.status;
    const active = () => box.isConnected && owner === Progress.storageKey();
    const open = async ({ paper, draft }, button) => {
      if (!active() || button.disabled) return;
      if (draft) {
        const current = ExamDraft.read();
        if (current?.id !== paper.id || current.started !== draft.started) { paint(false); return; }
        await resumeExamDraft();
        return;
      }
      if (paper.questions) { startExam(paper); return; }
      // Tìm bằng mục lục, chỉ tải tệp của môn khi học sinh mở một đề.
      const action = $('strong', button);
      const previous = action.innerHTML;
      action.textContent = 'Đang mở…';
      button.disabled = true;
      try {
        const loaded = await Data.loadPapers(subject);
        if (!active() || !button.isConnected) return;
        const full = loaded.find((p) => p.id === paper.id && p.tier === stage && p.subject === subject);
        if (full) startExam(full);
        else toast('Không tìm thấy đề. Hãy tải lại danh sách.', 'bad');
      } catch (error) {
        if (active()) toast(error.message || 'Không mở được đề. Hãy thử lại.', 'bad');
      } finally {
        button.disabled = false;
        action.innerHTML = previous;
      }
    };
    const update = (page = 1, move = false) => {
      Object.assign(filters, { query: input.value, term: period.value, status: status.value, page });
      const result = this.page(entries, filters);
      filters.page = result.page;
      counter.textContent = result.pages > 1 ? `${result.first}–${result.last} trong ${result.total} đề` : `${result.total} đề`;
      reset.hidden = !(filters.query || filters.term || filters.status);
      grid.replaceChildren(...result.rows.map((row) => this.tile(row, open)));
      if (!result.total) {
        const message = entries.length ? 'Không có đề khớp bộ lọc' : 'Chưa có đề cho phần này';
        const detail = entries.length ? 'Thử từ khoá ngắn hơn hoặc bấm Bỏ lọc.' : 'Bạn có thể luyện theo từng chủ đề trong mục Bài giảng.';
        grid.appendChild(el('div', 'empty', `<h3>${message}</h3><p>${detail}</p>`));
      }
      pager.hidden = result.pages < 2;
      prev.disabled = result.page <= 1;
      next.disabled = result.page >= result.pages;
      pages.innerHTML = Array.from({ length: result.pages }, (_, i) => `<option value="${i + 1}">Trang ${i + 1}/${result.pages}</option>`).join('');
      pages.value = String(result.page);
      if (move) {
        counter.focus({ preventScroll: true });
        counter.scrollIntoView({ block: 'start', behavior: 'auto' });
      }
    };
    input.addEventListener('input', () => update());
    period.addEventListener('change', () => update());
    status.addEventListener('change', () => update());
    reset.addEventListener('click', () => { input.value = period.value = status.value = ''; update(); input.focus(); });
    prev.addEventListener('click', () => update(filters.page - 1, true));
    next.addEventListener('click', () => update(filters.page + 1, true));
    pages.addEventListener('change', () => update(Number(pages.value), true));
    update(filters.page);
  },
};
