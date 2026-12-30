/*
  Hcung · Tài khoản học sinh

  ## Thay đổi lớn so với bản trước

  Bản trước lưu tài khoản trong `localStorage`: mỗi máy một danh sách riêng, không ai kiểm
  duyệt được, và xoá cache là mất hết. Bản này nói chuyện với máy chủ.

  Nhưng web này chạy trên GitHub Pages và **phải** chạy được khi máy chủ im lặng — một buổi
  tối mất mạng không được làm cả lớp không học được. Nên có hai đường:

    có máy chủ   → mọi thao tác đi qua `/api/quiz/auth/*`, token giữ trong localStorage
    không có     → rơi về chế độ cũ, lưu tại máy, ghi rõ trên giao diện

  `offline` là cờ cho biết đang ở đường nào. Giao diện đọc nó để nói thật với người học
  thay vì giả vờ đã lưu lên mạng.

  ## Đăng ký không còn tự vào

  Đăng ký xong tài khoản ở trạng thái `pending`. Chỉ khi thầy duyệt trên bảng quản trị thì
  `login` mới trả token. Đây là điểm khác biệt cốt lõi so với bản cũ, và là thứ người dùng
  phải hiểu ngay từ màn đăng ký — nên thông báo nói thẳng "chờ thầy duyệt".
*/
'use strict';

const Accounts = {
  KEY: 'hcung_accounts_v1',       // kho tài khoản cũ, chỉ đọc để di trú
  SESSION: 'hcung_session_v1',    // phiên cũ
  TOKEN: 'hcung_token_v1',        // token máy chủ cấp
  ME: 'hcung_me_v1',              // bản sao hồ sơ, để mở trang là có tên ngay
  CFG: 'hcung_server_v1',         // địa chỉ máy chủ đã chốt

  ITER: 210000,
  api: '',
  offline: true,

  /* Phiên hết hạn sau 5 phút không thao tác. Đủ dài để không cắt ngang một câu hỏi
     (làm một câu mất 1-3 phút), đủ ngắn để đúng ý "quá 5 phút vào lại phải đăng nhập".
     Đang làm đề thì `touch()` được gọi liên tục nên không bị đá giữa chừng. */
  IDLE_MS: 5 * 60 * 1000,
  SEEN: 'hcung_seen_v1',
  _db: null,
  _me: null,
  moderation: null,   // { kind, reason, until, retryAfterSec } khi bị gián hạn

  /* ─────────────────────────────────────────────── khởi tạo */

  /**
   * Chốt địa chỉ máy chủ và thử một lần gọi nhẹ.
   *
   * `window.HCUNG_API` do `config.js` đặt. Không có nó thì mọi thứ chạy offline — đó là
   * mặc định đúng cho bản trên GitHub khi thầy chưa cấu hình gì.
   */
  async init() {
    const cfg = (typeof window !== 'undefined' && (window.HCUNG_API || window.HCUNG_ADMIN)) || '';
    this.api = String(cfg).replace(/\/$/, '');

    if (!this.api) {
      this.offline = true;
      return { online: false };
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(this.api + '/api/quiz/auth/classes', {
        signal: ctrl.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error('máy chủ trả ' + res.status);
      const data = await res.json();
      this.offline = false;
      this._classes = Array.isArray(data.classes) ? data.classes : [];

      /* Có token thì hỏi lại hồ sơ: token có thể đã chết vì bị khoá hoặc bị từ chối. */
      const token = this.token();
      if (token) await this.refresh();
      return { online: true };
    } catch {
      this.offline = true;
      return { online: false };
    }
  },

  /** Hỏi lại hồ sơ từ máy chủ. Trả `null` và xoá token nếu token đã chết. */
  async refresh() {
    const token = this.token();
    if (!token || this.offline) return this._me;
    try {
      const res = await fetch(this.api + '/api/quiz/auth/session', {
        headers: { 'x-account-token': token },
        cache: 'no-store',
      });
      if (res.status === 401) {
        /* Phân biệt hai chuyện: token hỏng (vào lại là xong) và phiên bị thay vì đăng nhập
           ở máy khác (cần báo rõ, nếu không người học tưởng máy mình hỏng). */
        let payload = null;
        try { payload = await res.json(); } catch { payload = null; }
        if (payload && payload.status === 'kicked') {
          this.kicked = { at: Number(payload.kickedAt) || 0, reason: payload.error || '' };
          this.clear();
          this.kicked = { at: Number(payload.kickedAt) || 0, reason: payload.error || '' };
          return null;
        }
        this.clear();
        return null;
      }
      /* 403 kèm `moderation` là bị gián hạn, không phải token hỏng. Giữ token và hồ sơ
         để giao diện còn tên người học mà hiện lý do; xoá token ở đây sẽ đẩy họ về màn
         đăng nhập trống, không biết vì sao. */
      if (res.status === 403) {
        let payload = null;
        try { payload = await res.json(); } catch { payload = null; }
        this.moderation = payload?.moderation
          || { kind: payload?.status || 'blocked', reason: payload?.error || '' };
        return this._me;
      }
      if (!res.ok) return this._me;

      /* Máy chủ vừa xác nhận phiên còn sống -> gia hạn mốc thời gian. Đây là nhịp duy
         nhất cần thiết: vòng kiểm định kỳ 60 giây gọi hàm này, nên ai đang mở tab thì
         phiên không bao giờ hết hạn dù không bấm gì. */
      this.touch();
      const data = await res.json();
      if (data?.account) {
        this._me = data.account;
        try {
          localStorage.setItem(this.ME, JSON.stringify(data.account));
        } catch { /* hết chỗ: hồ sơ chỉ là bản sao, không sao */ }
      }
      return this._me;
    } catch {
      return this._me;
    }
  },

  /* ─────────────────────────────────────────────── token và phiên */

  /**
   * Bị đá vì đăng nhập ở nơi khác. `null` = không bị đá.
   * `{ at: <ms>, reason: '<câu>' }` khi máy chủ trả 401 kèm `status: 'kicked'`.
   */
  kicked: null,

  /**
   * Token của phiên hiện tại, hoặc chuỗi rỗng nếu phiên đã hết.
   *
   * ## Vì sao đọc từ `sessionStorage` chứ không `localStorage`
   *
   * `localStorage` không có hạn: nó tồn tại cho tới khi người dùng tự xoá. Token nằm đó
   * nên mở lại web sau một tuần vẫn vào thẳng — người dùng báo đúng hiện tượng này.
   * `sessionStorage` sống theo tab: đóng tab, đóng trình duyệt là mất.
   *
   * ## Vì sao còn phải kiểm mốc thời gian
   *
   * Safari trên iOS đôi khi khôi phục `sessionStorage` khi mở lại tab đã đóng. Nên riêng
   * việc đổi nơi lưu là chưa đủ: còn một mốc `lastSeen`, quá `IDLE_MS` thì coi như hết.
   */
  token() {
    try {
      const t = sessionStorage.getItem(this.TOKEN) || '';
      if (!t) return '';

      const seen = Number(sessionStorage.getItem(this.SEEN)) || 0;
      if (seen && Date.now() - seen > this.IDLE_MS) {
        /* Hết hạn vì không thao tác. Xoá luôn để lần sau không phải kiểm lại. */
        this.setToken('');
        return '';
      }
      return t;
    } catch {
      return '';
    }
  },

  /**
   * Ghi token và mốc thời gian. `t` rỗng nghĩa là xoá phiên.
   *
   * Xoá cả bản `localStorage` cũ: nếu máy này từng lưu token ở đó (bản trước), nó phải
   * chết cùng, nếu không thì "đăng nhập lại" vẫn dùng lại token cũ.
   */
  setToken(t) {
    try {
      if (t) {
        sessionStorage.setItem(this.TOKEN, t);
        sessionStorage.setItem(this.SEEN, String(Date.now()));
        localStorage.removeItem(this.TOKEN);   // dọn bản cũ nếu có
      } else {
        sessionStorage.removeItem(this.TOKEN);
        sessionStorage.removeItem(this.SEEN);
        localStorage.removeItem(this.TOKEN);
      }
    } catch { /* không lưu được: phiên chỉ sống trong trang này */ }
  },

  /**
   * Gia hạn phiên. Gọi ở mỗi thao tác thật của người dùng và ở mỗi vòng kiểm định kỳ.
   *
   * Không gọi ở đây thì phiên chết sau 5 phút kể từ lúc đăng nhập, kể cả khi người học
   * đang làm bài — đó là hành vi sai.
   */
  touch() {
    try {
      if (!sessionStorage.getItem(this.TOKEN)) return;
      sessionStorage.setItem(this.SEEN, String(Date.now()));
    } catch { /* không sao */ }
  },

  clear() {
    this.setToken('');
    this._me = null;
    this.moderation = null;
    /* `this.kicked` CỐ Ý không bị xoá ở đây: `refresh()` gọi `clear()` ngay sau khi biết
       mình bị đá, và màn hình cần đọc lại cờ đó để biết hiện gì. Xoá ở đây là tự xoá lý do
       ngay trước khi dùng. Cờ này được xoá ở `login()` khi vào được phiên mới. */
    try {
      localStorage.removeItem(this.ME);
      localStorage.removeItem(this.SESSION);
      /* Token đã bị `setToken('')` xoá ở trên; dòng này dọn nốt bản cũ nếu máy này từng
         lưu token trong `localStorage` trước khi đổi sang `sessionStorage`. */
      localStorage.removeItem(this.TOKEN);
      try {
        sessionStorage.removeItem(this.SEEN);
      } catch { /* chế độ riêng tư chặn sessionStorage */ }
    } catch { /* không sao */ }
  },

  /**
   * Người đang đăng nhập.
   *
   * Trả về object có `username`, `display`, `cls`, `points` — cùng hình dạng với bản cũ,
   * để `core.js` và `app.js` không phải sửa. Khác một chỗ: `points` ở đây là điểm **của
   * máy chủ** khi đang online, và `Progress` không được ghi đè lên nó.
   */
  current() {
    /* Đang online mà không còn token nghĩa là phiên đã hết: quá 5 phút không thao tác,
       hoặc bị đá ở máy khác. Bản sao hồ sơ trong `localStorage` không có hạn, nên nếu chỉ
       dựa vào nó thì mở lại web sau một ngày vẫn thấy mình đang đăng nhập. Token là thứ
       duy nhất có hạn; nó chết thì hồ sơ phải chết theo. */
    if (!this.offline && !this.token()) {
      this._me = null;
      try { localStorage.removeItem(this.ME); } catch { /* không sao */ }
      return null;
    }
    if (this._me) return this._localShape(this._me);
    try {
      const raw = JSON.parse(localStorage.getItem(this.ME) || 'null');
      if (raw && raw.username) {
        this._me = raw;
        return this._localShape(raw);
      }
    } catch { /* hỏng: coi như chưa đăng nhập */ }
    return null;
  },

  /** Chuyển hồ sơ máy chủ sang hình dạng mà phần còn lại của web đang dùng. */
  _localShape(me) {
    return {
      username: me.username,
      display: me.display || me.username,
      cls: me.cls || '',
      points: Number(me.points) || 0,
      lessons: Number(me.lessons) || 0,
      papers: Number(me.papers) || 0,
      best: Number(me.best) || 0,
      server: !this.offline && !!me.server,
      status: me.status || 'approved',
    };
  },

  /* ─────────────────────────────────────────────── lớp */

  classes() {
    return Array.isArray(this._classes) ? this._classes : [];
  },

  classOf(user) {
    if (!user || !user.cls) return null;
    const c = this.classes().find((x) => x.code === user.cls);
    return c || { code: user.cls, name: 'Lớp ' + user.cls };
  },

  /* ─────────────────────────────────────────────── đăng ký */

  async register({ username, password, display, cls }) {
    const u = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(u)) {
      throw new Error('tên đăng nhập 3–24 ký tự, chỉ chữ thường, số và gạch dưới');
    }
    if (String(password || '').length < 6) throw new Error('mật khẩu ít nhất 6 ký tự');

    /*
     * Kiểm tên lớp ngay tại client, trước khi gửi.
     *
     * Máy chủ cũng kiểm — nhưng bắt lỗi ở đây thì người dùng thấy ngay, không phải chờ một
     * vòng mạng. Và thông báo viết cùng một câu ở cả hai nơi, nên không có chuyện client
     * báo một đằng, server báo một nẻo.
     */
    const code = String(cls || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (!code) throw new Error('chưa nhập lớp — ví dụ 12A1, 12C12');
    if (!code.startsWith('12')) throw new Error('tên lớp phải bắt đầu bằng 12 — ví dụ 12A1, 12C12');
    if (!/^12[A-Z]{1,2}\d{1,3}$/.test(code)) {
      throw new Error('tên lớp dạng 12A1, 12C12, 12D05 — chữ cái rồi số thứ tự');
    }

    if (this.offline) return this._registerLocal({ username: u, password, display, cls: code });

    const res = await fetch(this.api + '/api/quiz/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password, display: String(display || '').trim(), cls: code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'không đăng ký được');

    return {
      username: data.username || u,
      display: String(display || '').trim() || u,
      cls: code,
      pending: true,
      message: data.message || 'Đã gửi đăng ký. Thầy sẽ duyệt rồi em mới đăng nhập được.',
    };
  },

  /* ─────────────────────────────────────────────── đăng nhập */

  async login(username, password) {
    const u = String(username || '').trim().toLowerCase();
    if (!u) throw new Error('chưa nhập tên đăng nhập');

    if (this.offline) return this._loginLocal(u, password);

    const res = await fetch(this.api + '/api/quiz/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      /* 403 có `status` riêng để giao diện phân biệt "chờ duyệt" với "sai mật khẩu" —
         hai chuyện rất khác nhau với người đang đứng trước màn hình. */
      const err = new Error(data.error || 'không đăng nhập được');
      err.code = data.status || (res.status === 403 ? 'pending' : 'bad_credentials');
      /* Kèm nguyên khối gián hạn: mã trạng thái không nói được "còn 12 phút" hay "khoá
         vì lý do gì", mà người học cần đúng hai thứ đó để biết phải làm gì. */
      if (data.moderation) err.moderation = data.moderation;
      throw err;
    }

    this.setToken(data.token);
    /* Phiên mới thì cờ bị-đá cũ không còn nghĩa — xoá để không hiện màn cũ. */
    this.kicked = null;
    this._me = data.account || null;
    try {
      localStorage.setItem(this.ME, JSON.stringify(this._me || {}));
    } catch { /* không sao */ }

    return this._localShape(this._me || { username: u, display: u });
  },

  logout() {
    const token = this.token();
    if (token && !this.offline) {
      /* Không chờ: token là HMAC không trạng thái, máy chủ chỉ ghi log. */
      fetch(this.api + '/api/quiz/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-token': token },
        body: '{}',
      }).catch(() => {});
    }
    this.clear();
  },

  /**
   * Đổi mật khẩu cho chính mình.
   *
   * Phải gõ mật khẩu cũ — đó là hàng rào thật, không phải thủ tục: máy dùng chung của lớp,
   * tab bỏ quên, một người ngồi vào là chiếm được tài khoản nếu chỉ cần phiên đang mở.
   *
   * Máy chủ cấp **token mới** trong phản hồi, vì đổi mật khẩu làm mọi token cũ chết (kể cả
   * token đang dùng). Không nhận token mới thì người vừa đổi bị đá ra ở lần gọi kế tiếp.
   */
  async changePassword(oldPassword, newPassword) {
    if (String(newPassword || '').length < 6) {
      throw new Error('mật khẩu mới phải từ 6 ký tự');
    }
    if (newPassword === oldPassword) {
      throw new Error('mật khẩu mới trùng mật khẩu cũ');
    }

    if (this.offline) return this._changePasswordLocal(oldPassword, newPassword);

    const res = await fetch(this.api + '/api/quiz/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-account-token': this.token() },
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'không đổi được mật khẩu');

    if (data.token) this.setToken(data.token);
    return data;
  },

  /** Đổi mật khẩu ở chế độ offline — cùng một luật, khác nơi lưu. */
  async _changePasswordLocal(oldPassword, newPassword) {
    const me = this.current();
    if (!me) throw new Error('chưa đăng nhập');
    const db = this.db();
    const user = db.users[me.username];
    if (!user) throw new Error('không tìm thấy tài khoản trên máy này');

    const got = await this.hash(oldPassword, user.salt);
    if (got !== user.pass) throw new Error('mật khẩu hiện tại không đúng');

    const salt = this.salt();
    user.salt = salt;
    user.pass = await this.hash(newPassword, salt);
    this.save();
    return { ok: true };
  },

  /* ─────────────────────────────────────────────── gửi điểm */

  /**
   * Đẩy một lô sự kiện điểm lên máy chủ.
   *
   * `id` phải **ổn định cho cùng một sự kiện** — sinh từ nội dung, không từ thời điểm.
   * Gửi lại sau khi mất mạng là chuyện bình thường, và máy chủ chống cộng trùng bằng id.
   * Nếu id đổi mỗi lần gọi thì mất mạng rồi thử lại sẽ cộng hai lần, và học sinh được
   * điểm miễn phí vì wifi kém.
   */
  async pushProgress({ events, lessons, papers, best }) {
    if (this.offline || !this.token()) return null;
    try {
      const res = await fetch(this.api + '/api/quiz/auth/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-token': this.token() },
        body: JSON.stringify({ events: events || [], lessons, papers, best }),
      });
      if (res.status === 401) {
        /* Phân biệt hai chuyện: token hỏng (vào lại là xong) và phiên bị thay vì đăng nhập
           ở máy khác (cần báo rõ, nếu không người học tưởng máy mình hỏng). */
        let payload = null;
        try { payload = await res.json(); } catch { payload = null; }
        if (payload && payload.status === 'kicked') {
          this.kicked = { at: Number(payload.kickedAt) || 0, reason: payload.error || '' };
          this.clear();
          this.kicked = { at: Number(payload.kickedAt) || 0, reason: payload.error || '' };
          return null;
        }
        this.clear();
        return null;
      }
      if (!res.ok) return null;
      const data = await res.json();
      if (data && Number.isFinite(data.points)) {
        this._me = { ...(this._me || {}), ...data };
        try {
          localStorage.setItem(this.ME, JSON.stringify(this._me));
        } catch { /* không sao */ }
      }
      return data;
    } catch {
      return null;
    }
  },

  /* ─────────────────────────────────────────────── bảng xếp hạng */

  /** Bảng theo lớp, đọc từ máy chủ. Offline thì trả rỗng — không bịa số. */
  async boardOfClass(code) {
    if (this.offline) return [];
    try {
      const res = await fetch(this.api + '/api/quiz/auth/board?cls=' + encodeURIComponent(code || ''), {
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.rows) ? data.rows : [];
    } catch {
      return [];
    }
  },

  async boardAll() {
    if (this.offline) return [];
    try {
      const res = await fetch(this.api + '/api/quiz/auth/board?limit=200', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.rows) ? data.rows : [];
    } catch {
      return [];
    }
  },

  async classSummary() {
    if (this.offline) return [];
    try {
      const res = await fetch(this.api + '/api/quiz/auth/classes-board', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.rows) ? data.rows : [];
    } catch {
      return [];
    }
  },

  /* ═══════════════════════════════════════════════ chế độ cũ (localStorage)
     Giữ nguyên để web vẫn học được khi máy chủ im lặng. Không có duyệt ở đây — đó là
     giới hạn thật của chế độ offline, và giao diện nói rõ. */

  db() {
    if (this._db) return this._db;
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(this.KEY) || 'null');
    } catch {
      raw = null;
    }
    this._db = raw && typeof raw === 'object' ? raw : { users: {}, classes: {} };
    this._db.users = this._db.users || {};
    this._db.classes = this._db.classes || {};
    return this._db;
  },

  save() {
    try {
      localStorage.setItem(this.KEY, JSON.stringify(this._db));
    } catch (e) {
      console.warn('không lưu được tài khoản:', e.message);
    }
  },

  async hash(password, salt) {
    const enc = new TextEncoder();
    if (!globalThis.crypto?.subtle) {
      let h = 0;
      const s = salt + password;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return 'weak:' + h.toString(36);
    }
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: this.ITER, hash: 'SHA-256' },
      key,
      256,
    );
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
  },

  salt() {
    const a = new Uint8Array(12);
    const c = globalThis.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      c.getRandomValues(a);
    } else {
      for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    }
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  },

  async _registerLocal({ username, password, display, cls }) {
    const db = this.db();
    const code = String(cls || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (!code) throw new Error('chưa nhập lớp — ví dụ 12A1, 12C12');
    if (!/^12[A-Z]{1,2}\d{1,3}$/.test(code)) {
      throw new Error('tên lớp dạng 12A1, 12C12, 12D05 — chữ cái rồi số thứ tự');
    }
    /* Lớp chưa có thì tạo — học sinh gõ tên lớp của mình, không cần thầy phát mã trước. */
    if (!db.classes[code]) {
      db.classes[code] = { code, name: 'Lớp ' + code };
    }
    if (db.users[username]) throw new Error('tên đăng nhập đã có người dùng');

    const salt = this.salt();
    const pass = await this.hash(password, salt);
    db.users[username] = {
      username,
      display: String(display || '').trim() || username,
      salt,
      pass,
      cls: code,
      created: new Date().toISOString(),
      role: 'student',
    };
    this.save();
    /* Chỉ trả hình dạng công khai — `salt`/`pass` không rời khỏi tầng lưu trữ, và offline
       cũng phải báo `pending` để cổng đăng ký hiện đúng màn "chờ duyệt". */
    return { username, display: db.users[username].display, cls: code, pending: true, local: true };
  },

  async _loginLocal(username, password) {
    const user = this.db().users[username];
    if (!user) throw new Error('sai tên đăng nhập hoặc mật khẩu');
    const got = await this.hash(password, user.salt);
    if (got !== user.pass) throw new Error('sai tên đăng nhập hoặc mật khẩu');

    this._me = {
      username: user.username,
      display: user.display,
      cls: user.cls,
      points: 0,
      status: 'approved',
      server: false,   // tai khoan may nay: diem lay tu Progress, khong phai may chu
    };
    try {
      localStorage.setItem(this.ME, JSON.stringify(this._me));
      localStorage.setItem(this.SESSION, JSON.stringify({ u: username, at: new Date().toISOString() }));
    } catch { /* không sao */ }
    return this._localShape(this._me);
  },
};
