/* Sổ từ dùng chung bộ dữ liệu với Kiểm tra từ. Tự đánh giá không cộng điểm. */
'use strict';
const Lexicon = {
  levels: ['', 'A2', 'B1', 'B2', 'C1'],
  pageSize: 14,
  state: null,
  utterance: null,
  cleanup: null,
  context() {
    const owner = Progress.storageKey();
    if (this.state?.owner !== owner) {
      this.state = { owner, level:'', topic:'', pos:'', status:'', search:'', selected:'', page:0, session:null };
    }
    return this.state;
  },
  flags() {
    const p = Progress.load();
    if (!p.words || typeof p.words !== 'object' || Array.isArray(p.words)) p.words = {};
    return p.words;
  },
  mark(word, patch) {
    const flags = this.flags();
    const next = { ...flags[word], ...patch };
    if (!next.saved && !next.status) delete flags[word];
    else flags[word] = next;
    Progress.save();
    return next;
  },
  filter(all, scope, flags) {
    const term = searchTerm(scope.search);
    const matches = all.filter(q => {
      if (scope.level && q.level !== scope.level) return false;
      if (scope.topic && q.topic !== scope.topic) return false;
      if (scope.pos && q.pos !== scope.pos) return false;
      const mark = flags[q.word];
      if (scope.status === 'saved' && !mark?.saved) return false;
      if (scope.status === 'new' && mark?.status) return false;
      if (['known','again'].includes(scope.status) && mark?.status !== scope.status) return false;
      if (!term) return true;
      return searchTerm([q.word, q.meaning, q.pattern, ...q.collocations].join(' ')).includes(term);
    });
    const priority = q => q.word === term ? 0 : q.word.startsWith(term) ? 1 : 2;
    return matches.sort((a,b) => priority(a) - priority(b) || a.word.localeCompare(b.word, 'en'));
  },
  urls(q) {
    const file = q.source === 'cefrj' ? 'cefrj-vocabulary-profile-1.5.csv' : 'octanove-vocabulary-profile-c1c2-1.0.csv';
    return {
      level:`https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/${file}#L${q.sourceLine}`,
      ipa:`https://github.com/open-dict-data/ipa-dict/blob/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_US.txt#L${q.ipaLine}`,
      dictionary:`https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(q.word)}`,
    };
  },
  release() {
    this.stop();
    this.cleanup?.();
    this.cleanup = null;
  },
  stop() {
    if (!this.utterance) return;
    const { restore } = this.utterance;
    this.utterance = null;
    restore();
    window.speechSynthesis?.cancel();
  },
  speaker(word) {
    const b = el('button','word-sound');
    const synth = window.speechSynthesis;
    const set = playing => {
      const label = playing ? 'Dừng phát âm' : `Nghe phát âm ${word}`;
      b.title = label;
      b.setAttribute('aria-label',label);
      b.setAttribute('aria-pressed',String(playing));
      b.innerHTML = studyIcon(playing ? 'audioStop' : 'audio');
    };
    set(false);
    if (!synth || !window.SpeechSynthesisUtterance) {
      b.disabled = true;
      b.title = 'Thiết bị không hỗ trợ đọc từ. Mở Cambridge để nghe.';
      b.setAttribute('aria-label',b.title);
      return b;
    }
    b.addEventListener('click', () => {
      const same = this.utterance?.button === b;
      this.stop();
      if (same) return;
      const voice = new SpeechSynthesisUtterance(word);
      voice.lang = 'en-US';
      voice.rate = .87;
      const voices = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
      const best = voices.find(v => /^en[-_]US$/i.test(v.lang) && v.localService) || voices.find(v => /^en[-_]US$/i.test(v.lang));
      if (best) voice.voice = best;
      const active = () => this.utterance?.voice === voice;
      const restore = () => { clearTimeout(timer); set(false); };
      const timer = setTimeout(() => { if (active()) this.stop(); }, 10000);
      voice.onend = voice.onerror = event => {
        if (!active()) return;
        restore(); this.utterance = null;
        if (event.type === 'error') toast('Máy chưa đọc được từ này. Bạn có thể nghe trên Cambridge.', 'bad');
      };
      this.utterance = { voice, button:b, restore };
      set(true);
      try { synth.speak(voice); } catch { voice.onerror({type:'error'}); }
    });
    return b;
  },
  // Thanh lựa chọn giữ nguyên vị trí chữ, chỉ dịch nền chọn khi đổi cấp độ.
  segments(entries, selected, label, change, attr) {
    const bar = el('div', 'word-segments');
    bar.setAttribute('role','group');
    bar.setAttribute('aria-label',label);
    bar.style.setProperty('--segments',entries.length);
    const slider = el('i','segment-bg');
    slider.setAttribute('aria-hidden','true');
    bar.appendChild(slider);
    const controls = [];
    function choose(value) {
      const index = entries.findIndex(([key]) => key === value);
      bar.style.setProperty('--chosen',Math.max(0,index));
      controls.forEach((btn,i) => {
        btn.setAttribute('aria-pressed',String(i === index));
        btn.tabIndex = i === index ? 0 : -1;
      });
    }
    entries.forEach(([key,title],i) => {
      const button = el('button','segment',esc(title));
      button.dataset[attr] = key;
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-pressed') === 'true') return;
        choose(key); change(key);
      });
      button.addEventListener('keydown', e => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!dir && !['Home','End'].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        const next = dir ? (i+dir+entries.length)%entries.length : e.key === 'Home' ? 0 : entries.length-1;
        controls[next].click();
        const current = bar.isConnected ? bar : document.querySelector(`.word-segments [data-${attr}]`)?.parentElement;
        current?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      });
      controls.push(button); bar.appendChild(button);
    });
    choose(selected);
    bar.selectValue = choose;
    return bar;
  },
  levelPicker(selected, change) {
    const bar = this.segments(this.levels.map(key => [key,key || 'Tất cả']),selected,'Trình độ từ vựng',change,'filter');
    bar.classList.add('word-levels');
    return bar;
  },
  meter(host, rows, flags = this.flags()) {
    const n = rows.filter(q => flags[q.word]?.status === 'known').length;
    const percent = rows.length ? Math.round(100 * n / rows.length) : 0;
    const title = `${n} / ${rows.length} từ đã nhớ`;
    const meter = $('.word-meter',host);
    if (!meter) return;
    $('span',meter).textContent = title;
    $('b',meter).textContent = `${percent}%`;
    const track = $('[role="progressbar"]',meter);
    track.setAttribute('aria-valuenow',String(percent));
    track.setAttribute('aria-valuetext',title);
    $('i',track).style.transform = `scaleX(${rows.length ? n / rows.length : 0})`;
  },
  meterHTML: '<div class="word-meter"><span></span><b></b><div role="progressbar" aria-label="Tỉ lệ đã nhớ" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>',
  saveButton(q, onChange) {
    const button = el('button','word-save');
    const update = () => {
      const saved = !!this.flags()[q.word]?.saved;
      button.setAttribute('aria-pressed',String(saved));
      button.setAttribute('aria-label',`${saved ? 'Bỏ lưu' : 'Lưu'} từ ${q.word}`);
      button.innerHTML = `${studyIcon(saved ? 'saved' : 'bookmark')}<span>${saved ? 'Đã lưu' : 'Lưu từ'}</span>`;
    };
    button.addEventListener('click', () => {
      this.mark(q.word, {saved:!this.flags()[q.word]?.saved});
      update(); onChange?.();
    });
    update(); return button;
  },
  detail(host, q, onChange, options = {}) {
    const { flash = false, revealed = true } = options;
    const urls = this.urls(q);
    const heading = el('div','word-heading',`<div class="word-meta"><b>${esc(q.level)}</b><span>${esc(enLabel(q.pos))}</span><span>${esc(enLabel(q.topic))}</span></div>`);
    heading.appendChild(this.saveButton(q,onChange));
    const word = el('div','word-title',`<h2 lang="en">${esc(q.word)}</h2>`);
    word.appendChild(this.speaker(q.word));
    host.append(heading,word,el('p','word-ipa',`<span>US</span> ${esc(q.ipa)}`));
    if (!revealed) return;
    const example = q.example.split(new RegExp(`(\\b${q.word}(?:s|es)?\\b)`, 'gi')).map((bit,i) => i%2 ? `<mark>${esc(bit)}</mark>` : esc(bit)).join('');
    const detail = el('div','word-definition',`<p class="word-meaning">${esc(q.meaning)}</p>
      ${q.pattern ? `<div class="word-usage"><h3>Cách dùng</h3><p>${esc(q.pattern)}</p></div>` : ''}
      <div class="word-usage"><h3>Cụm từ thường dùng</h3><div class="word-pairs" lang="en">${q.collocations.map(c=>`<span>${esc(c)}</span>`).join('')}</div></div>
      <div class="word-example"><h3>Ví dụ</h3><p lang="en">${example}</p></div>`);
    host.appendChild(detail);
    if (!flash) {
      const sources = el('details','word-sources',`<summary>Nguồn và cách tra ${studyIcon('next')}</summary>
        <p>Cấp độ áp dụng cho từ và từ loại, có thể thay đổi theo nghĩa. Nghĩa tiếng Việt và câu ví dụ do Hcung biên tập.</p>
        <p>V: động từ nguyên thể. V-ing: động từ thêm -ing.</p>
        <a target="_blank" rel="noopener noreferrer" href="${urls.level}">${q.source === 'cefrj' ? 'CEFR-J 1.5' : 'Octanove 1.0'} · dòng ${q.sourceLine}</a>
        <a target="_blank" rel="noopener noreferrer" href="${urls.ipa}">IPA Mỹ · dòng ${q.ipaLine}</a>
        <a target="_blank" rel="noopener noreferrer" href="assets/vocabulary-sources.txt">Giấy phép dữ liệu</a>`);
      const lookup = el('a','word-lookup',`Tra Cambridge ${studyIcon('external')}`);
      lookup.href = urls.dictionary; lookup.target = '_blank'; lookup.rel = 'noopener noreferrer';
      host.append(lookup, sources);
    }
  },
  mount(root) {
    const state = this.context();
    const all = Data.vocab();
    const size = this.pageSize;
    const sheet = el('dialog','word-sheet');
    sheet.setAttribute('aria-label','Chi tiết từ vựng');
    const close = el('button','word-close','×');
    close.setAttribute('aria-label','Đóng chi tiết từ');
    const sheetContent = el('article','word-detail');
    sheet.append(close,sheetContent);
    const layout = el('section','dictionary');
    const bar = el('div','dictionary-bar');
    const level = this.levelPicker(state.level, value => { state.level = value; change(); });
    const learn = el('button','btn primary word-start',`${studyIcon('cards')} Ôn thẻ`);
    const search = el('label','study-search word-search',`${studyIcon('search')}<input type="search" id="word-search" maxlength="100" autocomplete="off" placeholder="Tìm từ, nghĩa hoặc cụm từ" aria-label="Tìm từ, nghĩa hoặc cụm từ">`);
    const input = $('input',search);
    input.value = state.search;
    const filters = el('div','word-filters');
    const topics = [...new Set(all.map(q=>q.topic))].sort((a,b)=>enLabel(a).localeCompare(enLabel(b),'vi'));
    const labels = {topic:'Chủ đề', pos:'Từ loại', status:'Trạng thái'};
    const statuses = {saved:'Đã lưu',again:'Cần ôn',known:'Đã nhớ',new:'Chưa ôn'};
    const selectors = {};
    const makeSelect = (key, choices) => {
      const control = el('select','word-filter');
      control.setAttribute('aria-label',labels[key]);
      control.dataset.field = key;
      control.add(new Option(labels[key],''));
      for (const value of choices) control.add(new Option(statuses[value] || enLabel(value), value));
      control.value = state[key];
      control.addEventListener('change', () => { state[key] = control.value; change(); });
      selectors[key] = control;
      filters.appendChild(control);
    };
    makeSelect('topic',topics); makeSelect('pos',['n','v','adj','adv','prep']); makeSelect('status',Object.keys(statuses));
    const clear = el('button','btn ghost word-clear','Bỏ lọc');
    filters.append(clear);
    bar.append(level,search,learn,filters);
    const view = el('div','word-columns');
    const panel = el('div','word-directory');
    const toolbar = el('div','word-summary','<span role="status"></span><span>Trình độ</span>');
    const list = el('div','word-list');
    const pager = el('div','word-pager',`<button class="btn" aria-label="Trang trước">${studyIcon('next')}</button><span></span><button class="btn" aria-label="Trang sau">${studyIcon('next')}</button>`);
    const [prev,next] = $$('button',pager);
    panel.append(toolbar,list,pager);
    const aside = el('div','word-preview');
    view.append(panel,aside);
    layout.append(bar,view,sheet);
    root.appendChild(layout);
    const mobile = matchMedia('(max-width:760px)');
    const isActive = () => layout.isConnected && state.owner === Progress.storageKey();
    let results, current;
    const stats = () => this.meter(root.parentNode, all.filter(q => !state.level || q.level === state.level));
    const refreshFlags = () => {
      if (!isActive()) return;
      stats();
      if (state.status === 'saved' && !this.flags()[state.selected]?.saved) {
        if (sheet.open) sheet.close();
        render();
        if (!mobile.matches) ($('.word-row[aria-current=true]',list) || input).focus({preventScroll:true});
        return;
      }
      const row = $('.word-row[aria-current=true]',list);
      if (row) row.classList.toggle('saved', !!this.flags()[state.selected]?.saved);
    };
    const selectWord = (q, show = true) => {
      this.stop();
      state.selected = q.word;
      const buttons = $$('.word-row',list);
      for (const b of buttons) b.setAttribute('aria-current', String(b.dataset.word === q.word));
      if (mobile.matches && show) {
        sheetContent.replaceChildren(); this.detail(sheetContent,q,refreshFlags);
        if (!sheet.open) sheet.showModal();
        sheet.scrollTop = 0; close.focus({preventScroll:true});
      } else if (!mobile.matches) {
        const article = el('article','word-detail');
        this.detail(article,q,refreshFlags);
        aside.replaceChildren(article);
      }
    };
    const render = () => {
      const flags = this.flags();
      results = this.filter(all,state,flags);
      const pages = Math.max(1,Math.ceil(results.length/size));
      state.page = Math.min(state.page,pages-1);
      const from = state.page * size;
      const rows = results.slice(from,from+size);
      $('.word-summary span',panel).textContent = `${results.length} từ`;
      learn.disabled = !results.length;
      learn.title = `Ôn ${results.length} từ đang lọc`;
      for (const control of Object.values(selectors)) control.classList.toggle('is-filtered', !!control.value);
      clear.hidden = !(state.topic || state.pos || state.status || state.search || state.level);
      list.replaceChildren();
      if (!rows.length) {
        list.appendChild(el('div','word-empty','<strong>Không tìm thấy từ</strong><p>Thử từ khoá khác hoặc bỏ bớt bộ lọc.</p>'));
        aside.replaceChildren(); current = null;
      } else {
        current = rows.find(q=>q.word === state.selected) || rows[0];
        for (const q of rows) {
          const button = el('button','word-row',`<span class="word-row-name" lang="en">${esc(q.word)}${studyIcon('bookmark')}</span>
            <small>${esc(q.meaning)}</small><span class="word-tier">${esc(q.level)}</span>${studyIcon('next')}`);
          button.dataset.word = q.word;
          button.classList.toggle('saved',!!flags[q.word]?.saved);
          button.classList.toggle('known',flags[q.word]?.status === 'known');
          button.addEventListener('click', () => { current=q; selectWord(q); });
          list.appendChild(button);
        }
        selectWord(current,false);
      }
      $('span', pager).textContent = `Trang ${state.page+1} / ${pages}`;
      pager.hidden = pages <= 1;
      prev.disabled = !state.page;
      next.disabled = state.page >= pages-1;
      stats();
    };
    const change = () => {
      this.stop();
      state.page = 0; state.selected = '';
      render();
    };
    clear.addEventListener('click', () => {
      state.level = state.search = state.pos = state.topic = state.status = input.value = '';
      for (const s of Object.values(selectors)) s.value = '';
      level.selectValue(''); change(); input.focus({preventScroll:true});
    });
    input.addEventListener('input', () => { state.search = input.value; change(); });
    input.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && current) { e.preventDefault(); selectWord(current); }
      if (e.key === 'ArrowDown') { e.preventDefault(); $('.word-row',list)?.focus(); }
    });
    list.addEventListener('keydown', e => {
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      const buttons = $$('.word-row',list);
      const i = buttons.indexOf(e.target);
      const target = buttons[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (target) { e.preventDefault(); target.focus(); if (!mobile.matches) target.click(); }
      else if (i === 0 && e.key === 'ArrowUp') { e.preventDefault(); input.focus(); }
    });
    function page(delta) {
      state.page += delta; state.selected = ''; render();
      $('.word-row',list)?.focus({ preventScroll:true });
      panel.scrollIntoView({block:'start'});
    }
    prev.addEventListener('click', () => page(-1)); next.addEventListener('click', () => page(1));
    close.addEventListener('click', () => sheet.close());
    sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', () => {
      if (!layout.isConnected) return;
      this.stop(); sheetContent.replaceChildren();
      if (!list.contains(document.activeElement) && document.activeElement !== input) $('.word-row[aria-current=true]',list)?.focus({preventScroll:true});
    });
    const resize = () => { if (sheet.open) sheet.close(); if (current) selectWord(current,false); };
    mobile.addEventListener('change',resize);
    this.cleanup = () => { mobile.removeEventListener('change',resize); if (sheet.open) sheet.close(); };
    learn.addEventListener('click', () => {
      if (!results.length) return;
      const own = results.findIndex(q=>q.word===state.selected);
      state.session = { rows:results.slice(Math.max(0,own)).concat(results.slice(0,Math.max(0,own))), index:0, history:[], revealed:false };
      this.flash(root);
    });
    render();
  },
  flash(root) {
    this.release();
    const s = this.context(), session = s.session;
    const { rows } = session;
    const wrap = el('section','flash-space');
    const head = el('div','flash-bar',`<button class="btn ghost" data-back>${studyIcon('next')} Sổ từ</button><strong role="status"></strong><button class="btn ghost" data-undo>${studyIcon('reset')} Hoàn tác</button>`);
    const body = el('article','word-detail flash-word');
    const hint = el('p','flash-hint',matchMedia('(pointer:coarse)').matches
      ? 'Vuốt trái để ôn lại, vuốt phải nếu đã nhớ.' : '← Ôn lại · → Đã nhớ · Backspace để hoàn tác');
    wrap.append(head,body,hint);
    $('.dictionary',root).replaceWith(wrap);
    const undo = $('[data-undo]',head);
    const meter = () => this.meter(root.parentNode,Data.vocab().filter(q=>!s.level || q.level===s.level));
    const leave = () => {
      const index = this.filter(Data.vocab(),s,this.flags()).findIndex(item=>item.word===s.selected);
      s.page = Math.max(0, Math.floor(index / this.pageSize));
      this.release(); wrap.remove(); this.mount(root); $('#word-search',root)?.focus({preventScroll:true});
    };
    $('[data-back]',head).addEventListener('click',leave);
    const grade = status => {
      const q = rows[session.index];
      if (!session.revealed || !q) return;
      const old = this.flags()[q.word]?.status || '';
      session.history.push({ word:q.word, old });
      this.mark(q.word,{status});
      session.index++;session.revealed=false;
      draw();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        body.animate?.([{ opacity:.35, transform:`translateX(${status==='known'?12:-12}px)` },{ opacity:1, transform:'none' }],{ duration:180,easing:'ease-out' });
      }
    };
    const draw = () => {
      this.stop(); meter();
      const q = rows[session.index];
      undo.disabled = !session.history.length;
      $('strong',head).textContent = `${Math.min(session.index+1,rows.length)} / ${rows.length}`;
      hint.hidden = !session.revealed || !q;
      body.replaceChildren();
      if (!q) {
        const known = session.history.filter(h=>this.flags()[h.word]?.status==='known').length;
        body.appendChild(el('h2','', 'Đã ôn hết lượt'));
        body.appendChild(el('p','', `Đã nhớ ${known} từ · Cần ôn lại ${rows.length-known} từ.`));
        const finish = el('button','btn primary','Về sổ từ');
        finish.addEventListener('click',leave);body.appendChild(finish);finish.focus({preventScroll:true});return;
      }
      s.selected = q.word;
      this.detail(body,q,null,{flash:true,revealed:session.revealed});
      const actions = el('div','flash-actions');
      const action = (text, style, fn) => { const b=el('button','btn '+style,text); b.addEventListener('click',fn); actions.appendChild(b); return b; };
      if (session.revealed) {
        action('Ôn lại','',()=>grade('again'));
        action('Đã nhớ','primary',()=>grade('known'));
      } else action('Hiện nghĩa','primary',()=>{ session.revealed=true; draw(); });
      body.appendChild(actions);
      $('button',actions).focus({preventScroll:true});
      if (head.getBoundingClientRect().top < 0) head.scrollIntoView({block:'start'});
    };
    undo.addEventListener('click',()=>{
      const step=session.history.pop();
      if (!step) return;
      this.mark(step.word,{status:step.old});session.index--;session.revealed=true;draw();
    });
    let start;
    body.addEventListener('pointerdown',e => {
      if (!session.revealed || !e.isPrimary || e.target.closest('button, a, input') || e.pointerType === 'mouse') return;
      start = {id:e.pointerId, x:e.clientX, y:e.clientY};
    });
    body.addEventListener('pointercancel',()=>{start=null;});
    body.addEventListener('pointerup',e => {
      if (!start || start.id !== e.pointerId) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx)>65 && Math.abs(dx)>Math.abs(dy)*1.8) grade(dx<0?'again':'known');
    });
    const key = e => {
      if (!wrap.isConnected || gateOpen() || !$('#sheet-auth').hidden || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target.closest?.('.word-segments, .word-filter, input, textarea, [contenteditable]')) return;
      if (e.key==='ArrowLeft' || e.key==='ArrowRight') { e.preventDefault();grade(e.key==='ArrowLeft'?'again':'known'); }
      if (e.key==='Backspace') { e.preventDefault();undo.click(); }
    };
    document.addEventListener('keydown',key);
    this.cleanup = () => { document.removeEventListener('keydown',key); s.session = null; };
    draw(); wrap.scrollIntoView({block:'nearest'});
  },
};
