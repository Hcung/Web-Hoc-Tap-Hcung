/*
  Hcung · Web Học Tập — máy chấm điểm tại chỗ

  Mọi thứ chạy trong trình duyệt: không server, không tài khoản, không gửi dữ liệu đi đâu.
  Tiến độ lưu trong localStorage của máy đang dùng.

  Bốn thứ được tính ở đây:

    mastery     làm đề / đấu trường: điểm/10 × 1 (= % của 10đ, vd 6,5/10 → +0,65đ)
                bài luyện 1 câu: +0,20 khi trả lời đúng, 0,00 khi sai
    đăng nhập   + random 0,01–0,5 mỗi ngày
    vinh danh   điểm mastery tích theo môn, dùng cho bảng xếp hạng
    lộ trình    đề nâng cao mở khi một đề cơ bản đạt >= 8,5/10

  `localStorage` trả về chuỗi, nên mọi chỗ đọc đều parse và mọi chỗ ghi đều làm tròn
  hai chữ số. Đó là nguồn lỗi số một của kiểu lưu này.
*/
'use strict';


const Progress = {
  data: null,

  /* Khoá lưu trữ nằm trong object: `Progress` phải chạy được cả khi tệp này bị nạp tách
     rời. Trước đây hai hằng số ở phạm vi tệp, nên nạp riêng `Progress` là mọi lần lưu
     đều ném lỗi và im lặng mất điểm của người học. */
  KEY: 'hcung_progress_v2',
  DEVICE_KEY: 'hcung_device_v1',

  /**
   * Khoá lưu trữ, tách theo người dùng.
   *
   * Trên máy dùng chung của lớp, một khoá chung nghĩa là hai học sinh thấy điểm của nhau —
   * và bảng vinh danh cộng dồn công của người khác vào tên mình. Đăng nhập thì khoá có tên
   * người dùng; chưa đăng nhập thì dùng khoá cũ, để dữ liệu đã có không mất.
   */
  storageKey() {
    const who = (typeof Accounts !== 'undefined') ? Accounts.current() : null;
    return who ? this.KEY + ':' + who.username : this.KEY;
  },

  load() {
    if (this.data) return this.data;
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(this.storageKey()) || 'null');
    } catch {
      raw = null;
    }
    this.data = raw && typeof raw === 'object' ? raw : this.blank();
    this.data.lessons = this.data.lessons || {};
    this.data.papers = this.data.papers || {};
    this.data.best = this.data.best || {};
    this.data.board = this.data.board || {};
    this.data.sprints = this.data.sprints || [];
    this.data.enDone = this.data.enDone || {};
    this.data.enToday = this.data.enToday || { day: '', points: 0 };
    this.data.points = Number(this.data.points) || 0;
    this.data.lastLogin = this.data.lastLogin || '';
    return this.data;
  },

  blank() {
    return {
      device: this.deviceId(),
      created: new Date().toISOString(),
      points: 0,
      lessons: {},   // "môn|chủ đề" -> ISO date
      papers: {},    // paper id -> { score, outOf10, ai, at, done }
      best: {},      // môn -> điểm cao nhất trên đề cơ bản, sau phạt
      board: {},     // môn -> điểm vinh danh
      sprints: [],
      lastLogin: '',
      /* Tiếng Anh: câu nào đã được tính điểm (chống cộng trùng) và điểm đã nhận hôm nay
         (chống cày). Hai khoá này phải có mặt trong `blank()` chứ không chỉ được tạo
         lười ở chỗ dùng — nếu không, một tài khoản mới mở tab Tiếng Anh lần đầu sẽ
         ghi thêm khoá vào dữ liệu đã lưu và lần đọc sau có hình dạng khác lần đầu. */
      enDone: {},
      enToday: { day: '', points: 0 },
    };
  },

  save() {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(this.data));
    } catch (e) {
      if (!this.warned) {
        this.warned = true;
        console.warn('không lưu được tiến độ:', e.message);
      }
    }
  },

  deviceId() {
    /* hằng số nằm trong hàm: `Progress` phải dùng được cả khi tệp này bị nạp tách rời
       (test, hoặc một lần tách module sau này), không phụ thuộc biến top-level */
    let id = localStorage.getItem(this.DEVICE_KEY);
    if (!id) {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      id = 'dev_' + Array.from(a, (b) => b.toString(36)).join('').slice(0, 14);
      localStorage.setItem(this.DEVICE_KEY, id);
    }
    return id;
  },

  lessonDone(subject, topic) {
    return !!this.load().lessons[subject + '|' + topic];
  },

  /** Quy đổi điểm thang 10 sang điểm mastery: 6,5/10 (65%) → +0,65. */
  masteryFromScore(outOf10) {
    const s = Number(outOf10);
    if (!Number.isFinite(s) || s <= 0) return 0;
    return round2(Math.min(10, s) / 10);
  },

  /** +0,20 cho một bài luyện 1 câu khi trả lời đúng (một lần duy nhất); sai thì 0. */
  finishLesson(subject, topic, correct = true) {
    if (!correct) return 0;
    const p = this.load();
    const k = subject + '|' + topic;
    if (p.lessons[k]) return 0;
    p.lessons[k] = new Date().toISOString();
    p.points = round2(p.points + 0.2);
    this.save();
    return 0.2;
  },

  /**
   * Cộng điểm mastery cho một đề (một lần duy nhất):
   * làm được bao nhiêu % của 10đ thì cộng tương ứng, ví dụ 6,5/10 (65%) → +0,65.
   */
  finishPaper(paperId, outOf10) {
    const p = this.load();
    if (p.papers[paperId] && p.papers[paperId].paid) return 0;
    const gain = this.masteryFromScore(outOf10);
    if (gain > 0) p.points = round2(p.points + gain);
    if (p.papers[paperId]) {
      p.papers[paperId].paid = true;
      p.papers[paperId].mastery = gain;
    }
    this.save();
    return gain;
  },

  /** Cộng điểm mastery cho một lượt đấu trường theo % đúng trên thang 10. */
  finishSprint(outOf10) {
    const p = this.load();
    const gain = this.masteryFromScore(outOf10);
    if (gain > 0) p.points = round2(p.points + gain);
    this.save();
    return gain;
  },

  /** Thưởng đăng nhập: random 0,01–0,5, mỗi ngày một lần. */
  loginBonus() {
    const p = this.load();
    const today = new Date().toISOString().slice(0, 10);
    if (p.lastLogin === today) return 0;
    const amount = round2(0.01 + Math.random() * 0.49);
    p.points = round2(p.points + amount);
    p.lastLogin = today;
    this.save();
    return amount;
  },

  /**
   * Ghi kết quả một đề.
   *
   * Điểm sau phạt là con số được lưu và được dùng để mở khoá, nên một lượt có AI không
   * thể mở đề nâng cao dù điểm thô đủ 8,5.
   */
  recordPaper(paperId, subject, tier, outOf10raw, ai) {
    const p = this.load();
    const outOf10 = ai ? round2(outOf10raw * 0.6) : round2(outOf10raw);

    /* Giữ các khoá đã có (`paid`, `mastery`) — ghi đè cả object từng làm mất cờ `paid`,
       nên mỗi lần làm lại cùng một đề được cộng mastery thêm lần nữa (QA #2). */
    p.papers[paperId] = {
      ...(p.papers[paperId] || {}),
      score: outOf10,
      raw: round2(outOf10raw),
      ai: !!ai,
      at: new Date().toISOString(),
      done: true,
    };

    if (tier === 'basic') {
      p.best[subject] = Math.max(Number(p.best[subject]) || 0, outOf10);
    }
    this.save();
    return { outOf10, deducted: round2(outOf10raw - outOf10) };
  },

  /**
   * Điểm vinh danh / mastery cho một lượt làm bài.
   *
   * Quy tắc mới: đúng bằng điểm trên thang 10 chia 10 (% của 10đ), ví dụ 6,5/10 → +0,65.
   */
  addBoardPoints(subject, outOf10) {
    const p = this.load();
    const gain = this.masteryFromScore(outOf10);
    if (gain <= 0) return 0;
    p.board[subject] = round2((Number(p.board[subject]) || 0) + gain);
    this.save();
    return gain;
  },

  /** Bảng vinh danh: các môn, sắp theo điểm. */
  board() {
    const p = this.load();
    const rows = [];
    for (const [subject, points] of Object.entries(p.board)) {
      if (!points) continue;
      const papers = Object.keys(p.papers).length;
      rows.push({
        subject,
        points: round2(points),
        best: round2(Number(p.best[subject]) || 0),
        papers,
        me: true,
      });
    }
    return rows.sort((a, b) => b.points - a.points);
  },

  /** Trạng thái lộ trình của một môn. */
  state(subject) {
    const p = this.load();
    const lessons = subject
      ? Object.keys(p.lessons).filter((k) => k.startsWith(subject + '|')).length
      : Object.keys(p.lessons).length;
    const papers = Object.keys(p.papers).length;
    const best = round2(Number(p.best[subject]) || 0);
    return {
      points: round2(p.points),
      lessons,
      papers,
      best,
      advancedOpen: best >= 8.5,
      need: best >= 8.5 ? 0 : round2(8.5 - best),
    };
  },

  reset() {
    this.data = this.blank();
    this.save();
  },
};

function round2(x) {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}

/* ─────────────────────────────────────────────── chấm đáp án */

/**
 * So khớp đáp án, cùng quy tắc với bản Rust cũ:
 *   mcq          chữ cái đầu, không phân biệt hoa thường
 *   true_false   bốn dấu Đ/S, bỏ qua dấu ngăn
 *   short_answer bỏ khoảng trắng, dấu phẩy = dấu chấm, chịu sai số 0,5%
 */
const Grade = {
  letter(s) {
    const t = String(s || '').trim().replace(/^[^A-Za-z0-9]+/, '');
    const c = (t[0] || '').toUpperCase();
    return 'ABCD'.includes(c) ? c : '';
  },

  marks(s) {
    return String(s || '')
      .split('')
      .map((c) => ({ 'Đ': 'Đ', 'đ': 'Đ', 'D': 'Đ', 'd': 'Đ', 'S': 'S', 's': 'S' }[c] || ''))
      .join('')
      .slice(0, 4);
  },

  /**
   * Chuẩn hoá câu trả lời ngắn.
   *
   * Bỏ ký hiệu không mang nghĩa: ≈ ± ~ và đơn vị đi kèm trong ngoặc. Đề thật viết đáp án
   * kiểu "≈ 9,8" hoặc "9,8 (m/s)", còn học sinh gõ "9,8" — nếu không bỏ thì câu đúng bị
   * chấm sai, và đó là lỗi tệ nhất mà một web học tập có thể mắc.
   */
  short(s) {
    return String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[≈∼~]/g, '')
      .replace(/[±]/g, '')
      .replace(/\([^)]*đơn vị[^)]*\)/gi, '')
      .replace(/,/g, '.')
      .toLowerCase()
      .replace(/\.+$/, '')
      .trim();
  },

  /**
   * So khớp ở mức CÂU — dùng cho câu viết lại (transform).
   *
   * ## Vì sao không dùng `check()`
   *
   * `check()` so chuỗi sau khi bỏ khoảng trắng và dấu chấm cuối. Với một câu dài, học sinh
   * viết đúng từ nhưng đặt dấu phẩy ở chỗ khác — hoặc không đặt — là bị chấm sai. Với câu
   * "If we plant more trees, the air will be cleaner." thì cách viết không dấu phẩy vẫn
   * đúng ngữ pháp, nhưng `check()` từ chối. Đó là lỗi chấm, không phải lỗi học sinh.
   *
   * ## Quy tắc
   *
   *   - bỏ MỌI dấu câu hai bên (phẩy, chấm, chấm than, chấm hỏi, nháy, gạch nối)
   *   - gộp khoảng trắng, viết thường
   *
   * Sau khi bỏ dấu, hai câu chỉ khớp khi **đúng từng từ và đúng thứ tự** — vẫn nghiêm, chỉ
   * không phạt vì cách đặt dấu. Viết lại câu là bài về cấu trúc, không phải về dấu phẩy.
   */
  sentence(expected, given) {
    const norm = (s) => String(s || '')
      .toLowerCase()
      .replace(/[’‘`´]/g, "'")
      .replace(/[.,!?;:"“”()\[\]\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const a = norm(given);
    const b = norm(expected);
    if (!a || !b) return false;
    return a === b;
  },

  check(type, expected, given) {
    const e = String(expected ?? '');
    const g = String(given ?? '');

    if (type === 'mcq') {
      const a = this.letter(g);
      return a !== '' && a === this.letter(e);
    }
    if (type === 'true_false') {
      const a = this.marks(g);
      /* "ĐSĐS" là bốn ký tự, không phải bốn byte: đếm bằng [...str] */
      return [...a].length === 4 && a === this.marks(e);
    }

    const a = this.short(g);
    const b = this.short(e);
    if (a === b) return true;
    const x = parseFloat(a);
    const y = parseFloat(b);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const scale = Math.max(Math.abs(x), Math.abs(y), 1);
      return Math.abs(x - y) / scale < 0.005;
    }
    return false;
  },
};

/* ─────────────────────────────────────────────── giám sát */

/**
 * Tín hiệu giám sát, chạy ngầm. Không chặn ai; chỉ tạo cờ để bước chấm trừ 40%.
 *
 * Ngưỡng đặt cao có chủ đích: không có server để đối chiếu, nên chỉ những dấu hiệu rõ
 * ràng mới bị tính — paste đáp án nhiều lần, hoặc rời tab quá nhiều, hoặc trình duyệt tự
 * động hoá. Rời tab một hai lần là chuyện bình thường, không phạt.
 */
const Proctor = {
  signals: { hidden: 0, paste: 0, copy: 0, automation: false },

  start() {
    this.signals.automation = !!navigator.webdriver;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.signals.hidden += 1;
    });
    document.addEventListener('paste', () => { this.signals.paste += 1; });
    document.addEventListener('copy', () => { this.signals.copy += 1; });
  },

  reset() {
    this.signals.hidden = 0;
    this.signals.paste = 0;
    this.signals.copy = 0;
  },

  flagged() {
    const s = this.signals;
    return s.automation || s.paste >= 2 || s.hidden >= 4;
  },

  reason() {
    const s = this.signals;
    const out = [];
    if (s.automation) out.push('trình duyệt tự động hoá');
    if (s.paste >= 2) out.push('dán đáp án ' + s.paste + ' lần');
    if (s.hidden >= 4) out.push('rời tab ' + s.hidden + ' lần');
    return out.join(' · ');
  },
};
