/* Tài liệu giao theo đợt. Chỉ nạp nội dung khi người học bấm mở, không nhét lời giải
   hay tệp PDF vào kho tiến độ. Mỗi bộ phát hành có một mã ổn định. */
'use strict';
const Revision = {
  periods: { gk2: 'Giữa kỳ 2', ck2: 'Cuối kỳ 2', gk1: 'Giữa kỳ 1', ck1: 'Cuối kỳ 1' },
  period: 'gk2',
  subject: '',
  route(period, subject) {
    this.period = Object.hasOwn(this.periods, period) ? period : 'gk2';
    this.subject = Object.hasOwn(SUBJ, subject) ? subject : '';
  },
  url() { return `#library/${this.period}${this.subject ? '/' + this.subject : ''}`; },
  open(period, subject) {
    this.route(period, subject);
    goTab('library');
  },
  async read(id = '') {
    const token = Accounts.token();
    if (!token || Accounts.offline) throw new Error('Đăng nhập bằng tài khoản lớp để nhận tài liệu của Cường.');
    const response = await Accounts.request('/library' + (id ? '?id=' + encodeURIComponent(id) : ''), {
      cache: 'no-store', headers: { 'x-account-token': token },
    }, id ? 30000 : 5000);
    if (token !== Accounts.token()) throw new Error('Phiên đã thay đổi.');
    if ([401, 403].includes(response.status)) checkSession();
    if (!response.ok) throw new Error(response.data.error || 'Chưa tải được học liệu.');
    if (id) {
      if (response.data.item?.id !== id) throw new Error('Bộ ôn đã thay đổi. Hãy tải lại.');
      return response.data.item;
    }
    if (!Array.isArray(response.data.rows)) throw new Error('Danh sách tài liệu không hợp lệ.');
    return response.data.rows;
  },
  // section = -1: cả bộ. Luyện lẻ dùng mã khác và không cộng điểm thi đua.
  paper(item, section = -1) {
    if (!/^rev-[a-f0-9]{24}$/.test(item?.id) || !Array.isArray(item.questions)
        || !Object.hasOwn(SUBJ, item.subject) || !Object.hasOwn(this.periods, item.period)
        || !Number.isInteger(section) || section < -1 || section >= item.sections.length) return null;
    const part = section === -1 ? '' : item.sections[section];
    const questions = item.questions.flatMap((q, index) => {
      if (part && q.topic !== part) return [];
      // Dữ liệu tải lên không dùng cơ chế HTML hình nội bộ của ngân hàng đã biên tập.
      const { type, stem, options, statements, answer, explain, topic, optionExplanations, supplement, acceptedAnswers, tolerance } = q;
      return [{ type, stem, options, statements, answer, explain, topic, optionExplanations, supplement, acceptedAnswers, tolerance,
        id:`${item.id}-${index}`, subject:item.subject, revision:true }];
    });
    if (!questions.length) return null;
    return { id:item.id + (part ? ':' + section : ''), title: item.title + (part ? ' · ' + part : ''),
      subject:item.subject, term:this.periods[item.period], period:item.period, tier:'basic', revision:true, practiceOnly:!!part, questions };
  },
  async restore(draft) {
    const match = /^(rev-[a-f0-9]{24})(?::(\d+))?$/.exec(draft.id);
    if (!match || draft.generated) return null;
    const item = await this.read(match[1]);
    const paper = this.paper(item, match[2] == null ? -1 : Number(match[2]));
    if (!paper || paper.id !== draft.id || paper.subject !== draft.subject || paper.questions.length !== draft.total
        || !paper.questions.every((q, i) => q.id === draft.ids[i])) return null;
    return paper;
  },
  supplement(host, raw) {
    if (typeof raw !== 'string' || !raw) return;
    // Chỉ sao chép các thành phần tĩnh. Không gắn trực tiếp thuộc tính HTML từ tệp.
    const template = document.createElement('template');
    template.innerHTML = raw;
    const box = el('div', 'revision-reference');
    const allowed = new Set(['p','b','strong','em','i','u','br','sub','sup','div','span','table','thead','tbody','tr','th','td','ol','ul','li','details','summary']);
    function copy(src, dest, depth) {
      if (depth > 30) return;
      for (const child of src.childNodes) {
        if (child.nodeType === 3) { dest.appendChild(document.createTextNode(child.data)); continue; }
        const tag = child.localName;
        if (tag === 'svg') {
          const img = document.createElement('img');
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(child));
          img.alt = 'Hình minh hoạ của câu hỏi'; img.loading = 'lazy';
          dest.appendChild(img);
        } else if (tag === 'math') {
          const latex = child.querySelector('annotation')?.textContent;
          dest.append(document.createTextNode(latex ? `$${latex}$` : child.textContent));
        } else if (allowed.has(tag) && !child.classList.contains('katex-html')) {
          const clean = document.createElement(tag);
          if (tag === 'details') clean.open = true;
          if (tag === 'td' || tag === 'th') {
            clean.colSpan = Math.min(30, child.colSpan || 1);
            clean.rowSpan = Math.min(50, child.rowSpan || 1);
          }
          copy(child, clean, depth + 1);
          dest.appendChild(clean);
        }
      }
    }
    copy(template.content, box, 0);
    host.appendChild(box);
    typeset(box);
  },
  link(root, term = '') {
    const box = el('div', 'revision-entry', `<div>${studyIcon('file')}<strong>Ôn theo đợt</strong></div>`);
    for (const [key, title] of Object.entries(this.periods)) {
      if (key[2] !== (term === 'hk1' ? '1' : '2')) continue;
      const b = el('button', 'btn', title);
      b.addEventListener('click', () => this.open(key));
      box.appendChild(b);
    }
    root.appendChild(box);
  },
  async show(root) {
    if (State.exam) return renderExamPaper(root);
    crumb(root, [{ text:'Trang chủ', go:() => goTab('home') }, { text:'Ôn theo đợt' }]);
    const head = el('div', 'sect-title', '<h2>Ôn theo đợt</h2><span class="sub">Đề và tài liệu do Cường phát hành</span>');
    const wrap = el('section', 'revision-view');
    const controls = el('div', 'revision-controls');
    const periods = el('div', 'revision-periods');
    const select = el('select', 'sel');
    select.setAttribute('aria-label', 'Môn học');
    select.add(new Option('Tất cả môn', ''));
    for (const [id, [name]] of Object.entries(SUBJ)) select.add(new Option(name, id));
    select.value = this.subject;
    const reload = el('button', 'btn', `${studyIcon('reset')} Tải lại`);
    const body = el('div');
    controls.append(periods, select, reload);
    wrap.append(controls, body);
    root.append(head, wrap);
    for (const key of ['gk1','ck1','gk2','ck2']) {
      const b = el('button', 'btn', this.periods[key]);
      b.dataset.period = key;
      b.setAttribute('aria-pressed', String(this.period === key));
      b.addEventListener('click', () => { this.route(key, select.value); refreshFilter(); });
      periods.appendChild(b);
    }
    let catalog = null;
    const refreshFilter = () => {
      this.subject = select.value;
      history.replaceState(null, '', this.url());
      for (const b of periods.children) b.setAttribute('aria-pressed', String(this.period === b.dataset.period));
      if (catalog) this.renderList(body, catalog);
    };
    select.addEventListener('change', refreshFilter);
    const load = async () => {
      reload.disabled = true;
      catalog = null;
      body.replaceChildren(el('p', 'tiny', 'Đang tải tài liệu…'));
      try {
        catalog = await this.read();
        if (wrap.isConnected) this.renderList(body, catalog);
      } catch (err) {
        const home = el('button', 'btn', 'Ôn bằng ngân hàng có sẵn');
        home.addEventListener('click', () => go(this.period.endsWith('1') ? 'hk1' : 'hk2'));
        body.replaceChildren(el('p', 'revision-note', esc(err.message)), home);
      } finally { reload.disabled = false; }
    };
    reload.addEventListener('click', load);
    await load();
  },
  renderList(body, catalog) {
    const rows = catalog.filter(item => item.period === this.period && (!this.subject || item.subject === this.subject));
    body.replaceChildren();
    const count = el('p', 'tiny', `${this.periods[this.period]} · ${rows.length} tài liệu`);
    count.setAttribute('role', 'status');
    body.appendChild(count);
    if (!rows.length) {
      body.appendChild(el('p', 'revision-note', 'Chưa có tài liệu cho lựa chọn này. Thử đổi môn hoặc đợt ôn.'));
      return;
    }
    const grid = el('div', 'revision-list');
    body.appendChild(grid);
    const done = Progress.load().papers;
    const draft = ExamDraft.read();
    for (const item of rows) {
      const pdf = item.kind === 'pdf';
      const card = el('article', 'card revision-card');
      card.innerHTML = `<p class="tiny">${esc(sname(item.subject))} · ${pdf ? 'PDF' : `${Number(item.count)} câu`}</p>
        <h3>${esc(item.title)}</h3>`;
      const action = el('div', 'revision-actions');
      const section = el('select','sel');
      if (!pdf && item.sections.length > 1) {
        section.setAttribute('aria-label', `Chọn phần trong ${item.title}`);
        section.add(new Option('Cả bộ · Tính điểm', '-1'));
        item.sections.forEach((name, i) => section.add(new Option(name, String(i))));
        card.appendChild(section);
      }
      const status = el('p', 'tiny');
      const open = el('button', 'btn primary');
      const update = () => {
        if (pdf) { open.textContent = 'Tải PDF'; return; }
        const partial = section.value && section.value !== '-1';
        const id = item.id + (partial ? ':' + section.value : '');
        const resume = id === draft?.id;
        open.textContent = resume ? 'Tiếp tục làm bài' : partial ? 'Luyện phần này' : done[id] ? 'Làm lại' : 'Làm cả bộ';
        status.textContent = resume ? `Đã làm ${draft.answered}/${draft.total} câu` : partial ? 'Luyện riêng không cộng điểm xếp hạng.'
          : done[id] ? `Lần gần nhất: ${done[id].score.toFixed(2)}/10` : 'Chưa làm';
      };
      if (draft?.id.startsWith(item.id + ':')) section.value = draft.id.split(':')[1];
      section.addEventListener('change', update);
      update();
      open.addEventListener('click', async () => {
        const part = section.value && section.value !== '-1' ? Number(section.value) : -1;
        const id = item.id + (part >= 0 ? ':' + part : '');
        open.disabled = section.disabled = true;
        open.textContent = 'Đang mở…';
        try {
          if (draft?.id === id) return await resumeExamDraft();
          const file = await this.read(item.id);
          if (!card.isConnected || State.exam) return;
          if (pdf) {
            const link = document.createElement('a');
            link.download = item.title + '.pdf';
            link.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(file.pdf), c => c.charCodeAt(0))], { type:'application/pdf' }));
            document.body.appendChild(link); link.click(); link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 60000);
          } else {
            const paper = this.paper(file, part);
            if (!paper) throw new Error('Tài liệu đã thay đổi. Hãy tải lại.');
            startExam(paper);
          }
        } catch (err) { toast(err.message, 'bad'); }
        finally { open.disabled = section.disabled = false; update(); }
      });
      action.append(status, open);
      card.appendChild(action);
      grid.appendChild(card);
    }
  },
};
