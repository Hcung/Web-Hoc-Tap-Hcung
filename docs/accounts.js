/*
  Hcung · Tài khoản, lớp và bảng xếp hạng

  ## Vì sao có lớp

  Một bảng xếp hạng toàn trường chỉ có nghĩa khi có đủ người. Với một lớp 40 em thì nó có
  nghĩa ngay từ ngày đầu: em biết mình đứng thứ mấy trong lớp mình. Nên lớp là đơn vị đầu
  tiên, và bảng xếp hạng có hai tầng — trong lớp, và toàn bộ những người cùng dùng web.

  ## Tài khoản

  Đăng ký bằng tên đăng nhập, mật khẩu, tên hiển thị và **mã lớp**. Ba thông tin, không có
  email, không số điện thoại, không ngày sinh. Mã lớp do thầy tạo và phát — nó vừa gắn em
  vào đúng lớp, vừa chặn người ngoài tự vào.

  Mật khẩu được băm bằng PBKDF2-SHA256 (Web Crypto, 210.000 vòng). Không có server giữ
  mật khẩu, nhưng nếu để nguyên văn trong `localStorage` thì một script lạ trên trang cũng
  đọc được — băm làm việc đó vô nghĩa.

  ## Nơi lưu

  `localStorage`, một khoá `hcung_accounts_v1`. Ai dùng máy này thì thấy tài khoản trên máy
  này. Đó là giới hạn thật của một web không server, và nó được nói rõ trong giao diện thay
  vì để người dùng tự phát hiện.
*/
'use strict';

const Accounts = {
  KEY: 'hcung_accounts_v1',
  SESSION: 'hcung_session_v1',
  ITER: 210000,

  _db: null,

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

  /* ─────────────────────────────────────────────── băm mật khẩu */

  /**
   * PBKDF2-SHA256. `crypto.subtle` chỉ có trong secure context — trên `file://` nó không
   * tồn tại, nên có đường lùi rõ ràng thay vì ném lỗi giữa form đăng ký.
   */
  async hash(password, salt) {
    const enc = new TextEncoder();
    if (!globalThis.crypto?.subtle) {
      /* Không có Web Crypto: băm nhẹ, chỉ để không lưu nguyên văn. Ghi rõ trong tài liệu
         rằng đường này yếu hơn — nó chỉ xảy ra khi mở bằng file://. */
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
    /* Gọi qua `globalThis.crypto.getRandomValues(a)`, không tách hàm ra khỏi object.
       Tách ra rồi gọi riêng làm mất `this`, và trình duyệt ném "Illegal invocation" —
       đăng ký sẽ hỏng ở mọi máy. */
    const c = globalThis.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      c.getRandomValues(a);
    } else {
      for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    }
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  },

  /* ─────────────────────────────────────────────── lớp */

  /** Tạo lớp, trả về mã lớp để thầy phát cho học sinh. */
  createClass(name, code) {
    const db = this.db();
    const c = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (c.length < 4) throw new Error('mã lớp phải có ít nhất 4 ký tự');
    if (db.classes[c]) throw new Error('mã lớp đã tồn tại');
    db.classes[c] = {
      code: c,
      name: String(name || '').trim() || ('Lớp ' + c),
      created: new Date().toISOString(),
    };
    this.save();
    return db.classes[c];
  },

  classes() {
    return Object.values(this.db().classes).sort((a, b) => a.code.localeCompare(b.code));
  },

  classOf(user) {
    const db = this.db();
    return user && user.cls ? db.classes[user.cls] || null : null;
  },

  /* ─────────────────────────────────────────────── tài khoản */

  async register({ username, password, display, cls }) {
    const db = this.db();
    const u = String(username || '').trim().toLowerCase();

    if (!/^[a-z0-9_]{3,24}$/.test(u)) {
      throw new Error('tên đăng nhập 3–24 ký tự, chỉ chữ thường, số và gạch dưới');
    }
    if (String(password || '').length < 6) throw new Error('mật khẩu ít nhất 6 ký tự');

    const code = String(cls || '').trim().toUpperCase();
    if (!db.classes[code]) throw new Error('mã lớp không đúng — hỏi thầy mã của lớp bạn');

    if (db.users[u]) throw new Error('tên đăng nhập đã có người dùng');

    const salt = this.salt();
    const pass = await this.hash(password, salt);

    db.users[u] = {
      username: u,
      display: String(display || '').trim() || u,
      salt,
      pass,
      cls: code,
      created: new Date().toISOString(),
      role: 'student',
    };
    this.save();
    return db.users[u];
  },

  async login(username, password) {
    const db = this.db();
    const u = String(username || '').trim().toLowerCase();
    const user = db.users[u];
    if (!user) throw new Error('sai tên đăng nhập hoặc mật khẩu');

    const got = await this.hash(password, user.salt);
    if (got !== user.pass) throw new Error('sai tên đăng nhập hoặc mật khẩu');

    this.setSession(u);
    return user;
  },

  setSession(username) {
    try {
      localStorage.setItem(this.SESSION, JSON.stringify({
        u: username, at: new Date().toISOString(),
      }));
    } catch { /* hết chỗ: phiên không lưu, vẫn dùng được trong tab này */ }
  },

  current() {
    let s = null;
    try {
      s = JSON.parse(localStorage.getItem(this.SESSION) || 'null');
    } catch {
      s = null;
    }
    if (!s || !s.u) return null;
    return this.db().users[s.u] || null;
  },

  logout() {
    try { localStorage.removeItem(this.SESSION); } catch { /* không sao */ }
  },

  /* ─────────────────────────────────────────────── bảng xếp hạng */

  /**
   * Xếp hạng trong một lớp.
   *
   * Điểm lấy từ `Progress.board()` — cùng nguồn với bảng vinh danh của chính người học, nên
   * hai nơi không thể lệch nhau.
   */
  boardOfClass(code) {
    const db = this.db();
    const rows = [];
    for (const u of Object.values(db.users)) {
      if (u.cls !== code) continue;
      const p = Progress.state(u.username);
      rows.push({
        username: u.username,
        display: u.display,
        cls: u.cls,
        points: p.points,
        best: p.best,
        lessons: p.lessons,
      });
    }
    return rows.sort((a, b) => b.points - a.points || b.best - a.best);
  },

  /** Xếp hạng toàn bộ người dùng trên máy này, gom theo lớp. */
  boardAll() {
    const db = this.db();
    const rows = [];
    for (const u of Object.values(db.users)) {
      const p = Progress.state(u.username);
      rows.push({
        username: u.username,
        display: u.display,
        cls: u.cls,
        className: db.classes[u.cls]?.name || u.cls,
        points: p.points,
        best: p.best,
      });
    }
    return rows.sort((a, b) => b.points - a.points || b.best - a.best);
  },

  /** Đếm theo lớp, cho bảng tổng quan. */
  classSummary() {
    const db = this.db();
    return this.classes().map((c) => {
      const members = Object.values(db.users).filter((u) => u.cls === c.code);
      const total = members.reduce((n, u) => n + Progress.state(u.username).points, 0);
      return {
        code: c.code,
        name: c.name,
        members: members.length,
        points: Math.round(total * 100) / 100,
        average: members.length ? Math.round((total / members.length) * 100) / 100 : 0,
      };
    }).sort((a, b) => b.points - a.points);
  },
};
