/* Lớp trực tuyến nhận bản chỉnh sửa trên nền dữ liệu đi kèm. Không thực thi HTML từ máy chủ.
   Chỉ thay bộ đang học khi vào phiên mới hoặc chủ động tải lại ngoài lượt làm bài. */
'use strict';
const Classroom = {
  version:null, changes:new Map(), pending:null, generation:0, message:'',
  base:null,
  originals() {
    return this.base ||= { bank:window.BANK, vocab:window.VOCAB,
      subjects:Object.fromEntries(['hk1','hk2','tonghop'].map(k=>[k,TRACKS[k].subjects.slice()])) };
  },
  merge(source, edits, key) {
    const map=new Map(source.map(item=>[item[key],item]));
    for (const {key:id,item,version} of edits) {
      if (!item) {map.delete(id);continue;}
      if (id!==item[key]) throw new Error('Mã nội dung không khớp.');
      if (key==='word') {
        if (!/^[a-z]+$/.test(id) || !['A2','B1','B2','C1'].includes(item.level) || !Array.isArray(item.collocations)) throw new Error('Từ vựng chưa đúng định dạng.');
        map.set(id,{...item});
      } else {
        const original=map.get(id);
        const {stem,options,statements,type,topic,subject,term,answer,explain}=item;
        if (!stem || !answer || !['mcq','true_false','short_answer'].includes(type)) throw new Error('Câu hỏi chưa đủ nội dung.');
        map.set(id,{...original,id,stem,options,statements,type,topic,subject,term,answer,explain,edition:version});
      }
    }
    return [...map.values()];
  },
  apply(data) {
    if (data.unchanged) return;
    if (!Number.isSafeInteger(data.version) || !Array.isArray(data.vocabulary) || !Array.isArray(data.questions)) throw new Error('Bản lớp không hợp lệ.');
    const base=this.originals();
    const words=this.merge(base.vocab,data.vocabulary,'word');
    const bank=this.merge(base.bank,data.questions.filter(r=>!r.item?.paper),'id');
    const changes=new Map(data.questions.filter(r=>r.item?.paper).map(r=>[r.key,r]));
    if (['A2','B1','B2','C1'].some(level=>words.filter(r=>r.level===level).length<4)) throw new Error('Bộ từ không đủ lựa chọn.');
    this.changes=changes;
    window.BANK=bank;window.VOCAB=words;
    for (const [track,subjects] of Object.entries(base.subjects)) {
      const term=TRACKS[track].term;
      const extra=data.questions.filter(({item})=>item && !item.paper && (!term || item.term===term)).map(({item})=>item.subject);
      TRACKS[track].subjects=[...new Set([...subjects,...extra])];
    }
    this.version=data.version;
    this.resetViews();
  },
  papers(papers) {
    if (!this.changes.size) return papers;
    return papers.map(p=>({...p,questions:p.questions.map(q=>{
      const change=this.changes.get(q.id);
      if (!change || change.item.paper!==p.id || change.item.type!==q.type) return q;
      const {stem,answer,options,statements,explain}=change.item;
      return {...q,stem,answer,options,statements,explain,edition:change.version};
    })}));
  },
  resetViews() {
    Data.loaded=Object.create(null);
    Data.loading=Object.create(null);
    Data.revision=(Data.revision||0)+1;
    enState.runs.clear();
    PaperPicker.last=null;
    Lexicon.state=null;
  },
  leave() {
    this.generation++;
    if (this.base) {
      window.VOCAB=this.base.vocab; window.BANK=this.base.bank;
      for (const [track,subjects] of Object.entries(this.base.subjects)) TRACKS[track].subjects=subjects.slice();
      this.resetViews();
    }
    this.changes=new Map();this.pending=null;this.version=null;this.message='';
  },
  busy() {
    return !!(State.exam || State.sprint || State.question || Nav.tab!=='home' || Nav.track || $('#gate') || $('#mod-screen') || $('.curtain') || !$('#sheet-auth').hidden || $('.journal-filter:focus-within') || $('#view input:focus') || $('.quick-study input')?.value);
  },
  async fetchEdits(manual=false) {
    const me=Accounts.current(), token=Accounts.token();
    if (!me?.server || !token) return;
    const generation=++this.generation;
    const valid=()=>this.generation===generation && token===Accounts.token() && Accounts.current()?.username===me.username;
    try {
      const res=await Accounts.request('/catalog'+(this.version===null?'':'?version='+this.version),{
        headers:{'x-account-token':token},cache:'no-store',
      });
      if (!valid()) return;
      if (!res.ok || !res.data.ok) throw new Error('Chưa tải được học liệu của lớp.');
      if (!res.data.unchanged) {
        if (this.busy()) {this.pending=res.data;return;}
        this.pending=null;
        this.apply(res.data);
      }
      this.message='Đã cập nhật nội dung lớp';
      if (!this.busy() && (!res.data.unchanged || manual)) paint(false);
    } catch {
      if (!valid()) return;
      this.message = this.version===null ? 'Đang dùng nội dung đi kèm' : 'Chưa tải được bản mới';
      const msg=$('.class-sync span');if (msg) msg.textContent=this.message;
      if (manual) toast(this.message,'bad');
    }
  },
  beforeHome() {
    if (!this.pending) return;
    const data=this.pending;this.pending=null;
    try { this.apply(data); this.message='Đã cập nhật nội dung lớp'; }
    catch { this.message='Không áp dụng được bản cập nhật'; }
  },
  footer(host) {
    if (!Accounts.current()?.server) return;
    const bar=el('div','class-sync',`<span role="status">${esc(this.message || 'Nội dung lớp')}</span>`);
    const refresh=el('button','btn ghost',`${studyIcon('reset')} Cập nhật học liệu`);
    refresh.addEventListener('click',async()=>{refresh.disabled=true;await this.fetchEdits(true);refresh.disabled=false;});
    bar.appendChild(refresh);host.appendChild(bar);
  },
};
