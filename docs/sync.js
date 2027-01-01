/* Điểm chờ gửi theo máy chủ và tài khoản. Chỉ bỏ đúng lô đã được xác nhận.
   Không tự gán hàng đợi v1 (không ghi chủ sở hữu) cho người đăng nhập kế tiếp. */
'use strict';
const ServerSync = {
  KEY: 'hcung_pending_points_v2',
  FLUSH_MS: 3000,
  _timer: null,
  // Máy chủ chỉ xử lý 40 sự kiện đầu tiên của một lần gửi.
  BATCH_SIZE: 40,
  _inFlight: null,
  _listening: false,
  _memory: new Map(),

  key() {
    if (typeof Accounts === 'undefined' || Accounts.offline || !Accounts.token()) return '';
    const me = Accounts.current();
    return me?.server ? `${this.KEY}:${Accounts.api}:${me.username}` : '';
  },

  queue(key = this.key()) {
    if (!key) return [];
    if (this._memory.has(key)) return this._memory.get(key);
    try {
      const q = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(q) ? q.filter(e => e?.id) : [];
    } catch { return []; }
  },

  save(key, rows) {
    try {
      if (rows.length) localStorage.setItem(key, JSON.stringify(rows));
      else localStorage.removeItem(key);
      this._memory.delete(key);
    } catch {
      if (!this._memory.has(key) && typeof toast === 'function') {
        toast('Bộ nhớ đầy. Giữ tab mở để đồng bộ điểm.', 'bad');
      }
      this._memory.set(key, rows);
    }
  },

  push(event, extra) {
    const key = this.key();
    if (!key || !event?.id) return;
    const q = this.queue(key);
    let row = q.find(e => e.id === String(event.id));
    if (!row) {
      row = { id: String(event.id), kind: String(event.kind || 'lesson'),
        subject: String(event.subject || ''), value: Number(event.value) || 0 };
      q.push(row);
    }
    if (Number.isFinite(extra?.best)) row.best = Math.max(row.best || 0, extra.best);
    this.save(key, q);
    this.schedule();
  },

  schedule(delay = this.FLUSH_MS) {
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.flush(); }, delay);
  },

  flush() {
    if (!this._inFlight) this._inFlight = this._sendBatch().finally(() => { this._inFlight = null; });
    return this._inFlight;
  },

  async _sendBatch() {
    const key = this.key();
    const batch = this.queue(key).slice(0, this.BATCH_SIZE).map(e => ({ ...e }));
    if (!batch.length) return;
    let accepted = false;
    try {
      const state = Progress.state('');
      const best = Math.max(...batch.map(e => e.best || 0));
      const out = await Accounts.pushProgress({
        events: batch.map(({ best, ...event }) => event),
        lessons: state.lessons, papers: state.papers, best: best || undefined,
      });
      if (!out) return;
      accepted = true;
      const sent = new Map(batch.map(e => [e.id, e]));
      const keep = this.queue(key).filter(e => {
        const old = sent.get(e.id);
        if (!old) return true;
        // Bài làm lại có thể đạt điểm cao hơn khi lô trước đang gửi.
        if ((e.best || 0) > (old.best || 0)) { e.value = 0; return true; }
        return false;
      });
      this.save(key, keep);
      if (this.key() === key) this.onConfirmed?.();
    } finally {
      // Giữ nguyên lô lỗi đến khi có mạng, quay lại tab hoặc người học bấm thử lại.
      if ((accepted || this.key() !== key) && this.queue().length) this.schedule();
    }
  },

  resume() {
    if (this.queue().length) this.schedule();
    if (this._listening) return;
    this._listening = true;
    window.addEventListener('online', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.flush(); });
  },
};
