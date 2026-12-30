/*
  Hcung · Đẩy điểm lên máy chủ

  ## Vì sao có hàng đợi

  Học sinh Việt Nam học trên điện thoại, và wifi phòng học không ổn định. Một lệnh `fetch`
  gửi thẳng khi vừa làm xong bài sẽ mất im lặng khi mạng chập — điểm đã tính trên máy mà
  máy chủ không biết, nên bảng xếp hạng thiếu người. Không ai báo lỗi, vì lỗi mạng không
  phải lỗi người dùng.

  Hàng đợi làm ba việc:

    gộp      nhiều sự kiện trong 3 giây thành một request
    giữ      sự kiện chưa gửi được vào `localStorage`, sống qua cả lần tải lại trang
    thử lại  khi tab được focus hoặc mạng có lại

  ## Vì sao `id` ổn định là điều kiện sống còn

  Mỗi sự kiện phải có `id` giống nhau ở mọi lần thử. Máy chủ chống cộng trùng bằng
  `(username, id)`. Nếu id đổi mỗi lần gửi thì mất mạng rồi thử lại là cộng hai lần — học
  sinh được điểm vì wifi kém, và bảng xếp hạng thành trò đùa.

  Nên nơi gọi phải sinh id từ **nội dung** (`lesson:<môn>:<chủ đề>`, `paper:<id đề>`), không
  từ `Date.now()`.
*/
'use strict';

const ServerSync = {
  KEY: 'hcung_pending_points_v1',
  FLUSH_MS: 3000,
  MAX_KEEP: 200,

  _q: [],
  _timer: null,
  _sending: false,

  queue() {
    if (this._q.length) return this._q;
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      this._q = Array.isArray(raw) ? raw : [];
    } catch {
      this._q = [];
    }
    return this._q;
  },

  save() {
    try {
      /* Cắt bớt khi quá dài: một tab mở ba ngày có thể sinh hàng nghìn sự kiện, và
         `localStorage` đầy thì `Progress.save` cũng chết theo. Giữ phần mới nhất. */
      if (this._q.length > this.MAX_KEEP) {
        this._q = this._q.slice(-this.MAX_KEEP);
      }
      localStorage.setItem(this.KEY, JSON.stringify(this._q));
    } catch { /* hết chỗ: mất hàng đợi, không mất điểm đã lưu */ }
  },

  /**
   * Xếp một sự kiện vào hàng đợi và hẹn gửi.
   *
   * `extra` là số liệu phụ đi kèm lần gửi kế tiếp (`best` của môn). Không phải sự kiện, nên
   * không có id và không được cộng điểm.
   */
  push(event, extra) {
    if (typeof Accounts === 'undefined' || Accounts.offline || !Accounts.token()) {
      return;                       // chế độ offline: điểm ở lại máy, đúng như trước
    }
    if (!event || !event.id) return;

    const q = this.queue();
    /* Cùng id đã nằm trong hàng đợi thì bỏ qua: nó sẽ được gửi, không cần hai bản. */
    if (!q.some((e) => e.id === event.id)) {
      q.push({
        id: String(event.id),
        kind: String(event.kind || 'lesson'),
        subject: String(event.subject || ''),
        value: Number(event.value) || 0,
      });
      this.save();
    }

    if (extra && Number.isFinite(Number(extra.best))) {
      this._best = Math.max(Number(this._best) || 0, Number(extra.best));
    }

    this.schedule();
  },

  schedule() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, this.FLUSH_MS);
  },

  /** Gửi toàn bộ hàng đợi. Thất bại thì giữ nguyên, lần sau thử lại. */
  async flush() {
    if (this._sending) return;
    if (typeof Accounts === 'undefined' || Accounts.offline || !Accounts.token()) return;

    const q = this.queue();
    if (!q.length) return;

    this._sending = true;
    try {
      const st = (typeof Progress !== 'undefined') ? Progress.state('') : null;
      /* `best` chỉ gửi khi có số thật — nếu không, một lần flush không kèm kết quả đề sẽ
         đẩy `undefined`/0 và máy chủ có thể ghi đè mốc điểm cao nhất của môn. */
      const best = Number.isFinite(Number(this._best)) && Number(this._best) > 0 ? this._best : undefined;

      const out = await Accounts.pushProgress({
        events: q.slice(0, 60),
        lessons: st ? st.lessons : undefined,
        papers: st ? st.papers : undefined,
        best,
      });

      if (out) {
        /* Chỉ xoá những gì đã gửi. Một sự kiện sinh ra trong lúc request đang bay phải
           sống tiếp — xoá cả mảng là mất điểm của học sinh. */
        const sent = new Set(q.slice(0, 60).map((e) => e.id));
        this._q = this.queue().filter((e) => !sent.has(e.id));
        this.save();
        if (typeof bumpPoints === 'function') bumpPoints();
      }
    } finally {
      this._sending = false;
    }
  },

  /** Gọi lúc mở trang: gửi những gì còn sót từ lần trước. */
  resume() {
    if (typeof Accounts === 'undefined' || Accounts.offline) return;
    this.queue();
    if (this._q.length) this.schedule();

    /* Mạng có lại, hoặc người dùng quay lại tab: hai lúc đáng thử nhất. */
    window.addEventListener('online', () => this.flush());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.flush();
    });
  },
};
