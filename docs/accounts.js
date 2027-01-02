/*
  Hcung · Tài khoản học sinh

  ## Thay đổi lớn so với bản trước

  Bản trước lưu tài khoản trong `localStorage`: mỗi máy một danh sách riêng, không ai kiểm
  duyệt được, và xoá cache là mất hết. Bản này nói chuyện với máy chủ.

  Nhưng web này chạy trên GitHub Pages và **phải** chạy được khi máy chủ im lặng — một buổi
  tối mất mạng không được làm cả lớp không học được. Nên có hai đường:

    có máy chủ   → mọi thao tác đi qua `/api/quiz/auth/*`, token giữ trong sessionStorage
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
  ME: 'hcung_me_v1',              // bản sao hồ sơ của phiên tab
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

  // Chỉ máy chủ tài khoản nhận thông tin đăng nhập. HCUNG_ADMIN chỉ phục vụ thông báo.
  async init() {
    if (this._checking) return this._checking;
    const config = String(globalThis.window?.HCUNG_API || '').replace(/\/$/, '');
    if (this.api && this.api !== config) this.clear();
    this.api = config;
    this._checking = this._connect();
    try { return await this._checking; }
    finally { this._checking = null; }
  },

  async _connect() {
    this.offline = true;
    this._classes = [];
    if (!this.api) return { online: false };
    try {
      const res = await this.request('/classes', { cache: 'no-store' });
      if (!res.ok) return { online: false };
      const { data } = res;
      if (!Array.isArray(data.classes)) return { online: false };
      this._classes = data.classes.filter(c => typeof c === 'string' || typeof c?.code === 'string')
        .map(c => typeof c === 'string' ? { code: c, name: c } : c);
      this.offline = false;
      if (this.token()) await this.refresh();
      return { online: true };
    } catch { return { online: false }; }
  },

  // Hạn chờ gồm cả đọc thân JSON. Không tự phát lại POST sau khi mất kết nối.
  async request(path, options = {}, timeoutMs = 5000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.api + '/api/quiz/auth' + path, { ...options, signal: controller.signal });
      let data;
      try { data = await res.json(); } catch {
        if (res.ok && path !== '/logout') throw new Error('Máy chủ trả về dữ liệu không hợp lệ.');
        data = {};
      }
      if (res.status === 429) {
        const seconds = Math.min(3600, Math.max(1, Number(res.headers?.get('Retry-After')) || Number(data?.retryAfterSec) || 60));
        const error = new Error(`Có quá nhiều yêu cầu. Thử lại sau ${seconds} giây.`);
        error.retryAfterSec = seconds;
        throw error;
      }
      return { ok: res.ok, status: res.status, data: data || {} };
    } catch (e) {
      if (controller.signal.aborted || e instanceof TypeError) {
        throw new Error('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.');
      }
      throw e;
    } finally { clearTimeout(timer); }
  },

  _cacheProfile(profile) {
    this._revision = (this._revision || 0) + 1;
    this._me = profile;
    try { sessionStorage.setItem(this.ME, JSON.stringify(profile)); } catch { /* tab hiện tại */ }
  },

  _endSession(data) {
    this.clear();
    if (data?.status === 'kicked') this.kicked = { at: Number(data.kickedAt) || 0, reason: data.error || '' };
  },

  /** Hỏi lại hồ sơ từ máy chủ. Trả `null` và xoá token nếu token đã chết. */
  async refresh() {
    const token = this.token();
    if (!token || this.offline) return this._me;
    const revision = this._revision;
    try {
      const res = await this.request('/session', { headers: { 'x-account-token': token }, cache: 'no-store' });
      const { data } = res;
      if (this.token() !== token) return null;
      if (res.status === 401) {
        this._endSession(data);
        return null;
      }
      if (res.status === 403) {
        this.moderation = data.moderation || { kind: data.status || 'blocked', reason: data.error || '' };
      } else if (res.ok && data.account?.username && this._revision === revision) {
        this.moderation = null;
        this._cacheProfile({ ...data.account, server: true });
      }
    } catch { /* mất mạng: chỉ giữ hồ sơ trong cùng phiên tab */ }
    return this._me;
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
      if (!seen || Date.now() - seen > this.IDLE_MS) {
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
   * Gia hạn phiên. Chỉ gọi khi có thao tác thật hoặc đang làm đề, không gia hạn bằng kiểm tra nền.
   *
   * Không gọi ở đây thì phiên chết sau 5 phút kể từ lúc đăng nhập, kể cả khi người học
   * đang làm bài — đó là hành vi sai.
   */
  touch() {
    try {
      if (!this.token()) return;
      sessionStorage.setItem(this.SEEN, String(Date.now()));
    } catch { /* không sao */ }
  },

  clear() {
    this.setToken('');
    this._me = null;
    this._revision = (this._revision || 0) + 1;
    this.moderation = null;
    try {
      sessionStorage.removeItem(this.ME);
      sessionStorage.removeItem(this.SESSION);
    } catch { /* không có phiên lưu */ }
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
    // Không dùng hồ sơ localStorage chung của máy làm bằng chứng đăng nhập.
    if (!this.offline && !this.token()) return null;
    try {
      const me = this._me || JSON.parse(sessionStorage.getItem(this.ME) || 'null');
      if (!me?.username) return null;
      if (this.offline) {
        if (me.server !== false || sessionStorage.getItem(this.SESSION) !== me.username) return null;
      } else if (me.server !== true) return null;
      this._me = me;
      return this._localShape(me);
    } catch { return null; }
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
      created: me.created || 0,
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
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) throw new Error('Mật khẩu cần từ 6 đến 128 ký tự.');
    if (!this.offline && !String(display || '').trim()) throw new Error('Nhập tên hiển thị để Cường nhận ra bạn.');
    display = String(display ?? u).normalize('NFC').trim().replace(/\s+/g, ' ');
    if (display.length < 2 || display.length > 24) throw new Error('Tên hiển thị cần 2–24 ký tự.');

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

    if (this._checking) throw new Error('Đang kiểm tra kết nối. Vui lòng chờ.');
    if (this.offline) return this._registerLocal({ username: u, password, display, cls: code });

    const res = await this.request('/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password, display: String(display || '').trim(), cls: code }),
    });
    const { data } = res;
    if (!res.ok || data.ok === false || data.status !== 'pending') throw new Error(data.error || 'Máy chủ chưa xác nhận đăng ký. Hãy kiểm tra lại.');

    return {
      username: data.username || u,
      display: String(display || '').trim() || u,
      cls: code,
      pending: true,
      message: data.message || 'Đã gửi đăng ký. Cường sẽ duyệt rồi em mới đăng nhập được.',
    };
  },

  /* ─────────────────────────────────────────────── đăng nhập */

  async login(username, password) {
    const u = String(username || '').trim().toLowerCase();
    if (!u || !password) throw new Error('Nhập tên đăng nhập và mật khẩu.');
    if (!/^[a-z0-9_]{3,24}$/.test(u)) throw new Error('Tên đăng nhập cần 3–24 ký tự: chữ không dấu, số hoặc gạch dưới.');
    if (this._checking) throw new Error('Đang kiểm tra kết nối. Vui lòng chờ.');

    if (this.offline) return this._loginLocal(u, password);

    const res = await this.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password }),
    });
    const { data } = res;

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

    if (data.ok === false || !data.token || !data.account?.username || data.account.username !== u) throw new Error('Máy chủ chưa xác nhận tài khoản. Vui lòng đăng nhập lại.');
    this.clear();
    this.setToken(data.token);
    if (!this.token()) throw new Error('Hãy cho phép trình duyệt lưu phiên rồi thử lại.');
    /* Phiên mới thì cờ bị-đá cũ không còn nghĩa — xoá để không hiện màn cũ. */
    this.kicked = null;
    this._cacheProfile({ ...data.account, server: true });
    return this._localShape(this._me);
  },

  logout() {
    const token = this.token();
    if (token && !this.offline) {
      this.request('/logout', {
        keepalive: true,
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
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      throw new Error('Mật khẩu mới cần 6–128 ký tự.');
    }
    if (newPassword === oldPassword) {
      throw new Error('mật khẩu mới trùng mật khẩu cũ');
    }

    if (this.offline) return this._changePasswordLocal(oldPassword, newPassword);

    const token = this.token();
    const res = await this.request('/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-account-token': this.token() },
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    const { data } = res;
    if (!res.ok || data.ok === false || !data.token) throw new Error(data.error || 'Chưa xác nhận được mật khẩu mới. Hãy đăng nhập lại.');

    if (!token || token !== this.token()) throw new Error('Phiên đã thay đổi.');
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
  async pushProgress({ events, lessons, papers, best, results }) {
    const token = this.token();
    if (this.offline || !token) return null;
    try {
      const res = await this.request('/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-token': token },
        body: JSON.stringify({ events: events || [], lessons, papers, best, results }),
      });
      const { data } = res;
      if (this.token() !== token) return null;
      if (res.status === 401) this._endSession(data);
      if (res.status === 403 && data.moderation) this.moderation = data.moderation;
      if (!res.ok || data.ok === false || !Number.isFinite(data.points)) return null;
      this._cacheProfile({ ...this._me, points: data.points,
        lessons: data.lessons ?? this._me?.lessons, papers: data.papers ?? this._me?.papers,
        best: data.best ?? this._me?.best });
      return data;
    } catch { return null; }
  },

  /* ─────────────────────────────────────────────── bảng xếp hạng */

  // null là không kết nối được, [] là bảng hợp lệ chưa có ai.
  async _board(path) {
    if (this.offline) return null;
    try {
      const res = await this.request(path, { cache: 'no-store' });
      const { data } = res;
      return res.ok && Array.isArray(data.rows) ? data.rows : null;
    } catch { return null; }
  },

  BOARD_LIMIT: 500,
  boardOfClass(code) { return this._board(`/board?limit=${this.BOARD_LIMIT}&cls=` + encodeURIComponent(code || '')); },
  boardAll() { return this._board(`/board?limit=${this.BOARD_LIMIT}`); },
  classSummary() { return this._board('/classes-board'); },

  hasLocalUser(username) { return Object.hasOwn(this.db().users, username); },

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
      this._db = null;
      throw new Error('Không lưu được tài khoản. Hãy kiểm tra dung lượng trình duyệt.');
    }
  },

  async hash(password, salt) {
    const enc = new TextEncoder();
    if (!globalThis.crypto?.subtle) {
      throw new Error('Để dùng tài khoản trên máy, hãy mở trang qua HTTPS hoặc localhost.');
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
    if (this.hasLocalUser(username) || username === '__proto__') throw new Error('tên đăng nhập đã có người dùng');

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
    return { ...this._startLocalSession(db.users[username]), local: true, pending: false };
  },

  _startLocalSession(user) {
    this.clear();
    this.kicked = null;
    try { sessionStorage.setItem(this.SESSION, user.username); }
    catch { throw new Error('Hãy cho phép trình duyệt lưu phiên rồi đăng nhập lại.'); }
    this._cacheProfile({ username: user.username, display: user.display, cls: user.cls, created: user.created,
      points: 0, status: 'approved', server: false });
    return this._localShape(this._me);
  },

  async _loginLocal(username, password) {
    const user = this.db().users[username];
    if (!this.hasLocalUser(username)) throw new Error('sai tên đăng nhập hoặc mật khẩu');
    const got = await this.hash(password, user.salt);
    if (got !== user.pass) throw new Error('sai tên đăng nhập hoặc mật khẩu');

    return this._startLocalSession(user);
  },
};
