/*
  Hcung · Web Học Tập — máy chấm điểm tại chỗ

  Mọi thứ chạy trong trình duyệt: không có server, không có tài khoản, không có dữ liệu
  gửi đi đâu. Tiến độ lưu trong localStorage của máy đang dùng.

  Ba thứ được tính ở đây, khớp với thiết kế đã chốt:

    điểm        +0,2 mỗi bài học xong, +0,2 mỗi đề xong,
                đăng nhập mỗi ngày + random 0,01–0,5
    lộ trình    đề nâng cao mở khi một đề cơ bản đạt >= 8,5/10
    phạt AI     40% số điểm, và điểm sau phạt mới là điểm dùng để mở khoá

  Điểm lưu bằng số thực. localStorage trả về chuỗi, nên mọi chỗ đọc đều parse và mọi
  chỗ ghi đều làm tròn 2 chữ số — đó là nguồn lỗi số 1 của kiểu lưu này.
*/
'use strict';

const KEY = 'hcung_progress_v1';
const DEVICE_KEY = 'hcung_device_v1';

const Progress = {
  data: null,

  load() {
    if (this.data) return this.data;
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      raw = null;
    }
    this.data = raw && typeof raw === 'object' ? raw : this.blank();
    // bảo đảm mọi trường tồn tại, kể cả khi bản lưu cũ thiếu
    this.data.lessons = this.data.lessons || {};
    this.data.papers = this.data.papers || {};
    this.data.points = Number(this.data.points) || 0;
    this.data.lastLogin = this.data.lastLogin || '';
    this.data.best = this.data.best || {};
    return this.data;
  },

  blank() {
    return {
      device: this.deviceId(),
      created: new Date().toISOString(),
      points: 0,
      lessons: {},   // "môn|chủ đề" -> ISO date
      papers: {},    // paper id -> { score, outOf10, ai, at }
      best: {},      // môn -> điểm cao nhất trên đề cơ bản, sau phạt
      lastLogin: '',
    };
  },

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      // hết dung lượng: không làm sập trang, chỉ báo một lần
      if (!this.warned) {
        this.warned = true;
        console.warn('không lưu được tiến độ:', e.message);
      }
    }
  },

  deviceId() {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      id = 'dev_' + Array.from(a, (b) => b.toString(36)).join('').slice(0, 14);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  },

  /** +0,2 cho một bài, một lần duy nhất. Trả về số điểm vừa cộng. */
  finishLesson(subject, topic) {
    const p = this.load();
    const k = subject + '|' + topic;
    if (p.lessons[k]) return 0;
    p.lessons[k] = new Date().toISOString();
    p.points = round2(p.points + 0.2);
    this.save();
    return 0.2;
  },

  /** +0,2 cho một đề, một lần duy nhất. */
  finishPaper(paperId) {
    const p = this.load();
    if (p.papers[paperId] && p.papers[paperId].done) return 0;
    p.points = round2(p.points + 0.2);
    this.save();
    return 0.2;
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
   * `ai` đến từ cờ giám sát của client. Điểm sau phạt là con số được lưu và được dùng để
   * mở khoá, nên một lượt có AI không thể mở đề nâng cao dù điểm thô đủ 8,5.
   */
  recordPaper(paperId, subject, tier, outOf10raw, ai) {
    const p = this.load();
    const outOf10 = ai ? round2(outOf10raw * 0.6) : round2(outOf10raw);

    p.papers[paperId] = {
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

  /** Trạng thái lộ trình của một môn. */
  state(subject) {
    const p = this.load();
    const lessons = Object.keys(p.lessons).filter((k) => k.startsWith(subject + '|')).length;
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
 * So khớp đáp án, cùng quy tắc với bản Rust:
 *   mcq          chữ cái đầu, không phân biệt hoa thường
 *   true_false   bốn dấu Đ/S, bỏ qua dấu ngăn
 *   short_answer bỏ khoảng trắng, dấu phẩy = dấu chấm, chịu sai số làm tròn 0,5%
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

  short(s) {
    return String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/,/g, '.')
      .toLowerCase()
      .replace(/\.+$/, '');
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
      // "ĐSĐS" là 4 ký tự, không phải 4 byte: đếm bằng [...str] chứ không dùng .length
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
 * Tín hiệu giám sát, chạy ngầm. Không chặn ai; chỉ tạo ra một cờ để bước chấm trừ 40%.
 *
 * Ngưỡng thấp có chủ đích: đây là môi trường không có server để đối chiếu, nên chỉ những
 * dấu hiệu rõ ràng mới bị tính — rời tab nhiều lần, paste đáp án, hoặc trình duyệt tự động.
 */
const Proctor = {
  signals: {
    hidden: 0,
    paste: 0,
    copy: 0,
    automation: false,
  },

  start() {
    this.signals.automation = !!navigator.webdriver;

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.signals.hidden += 1;
    });
    document.addEventListener('paste', () => { this.signals.paste += 1; });
    document.addEventListener('copy', () => { this.signals.copy += 1; });
    document.addEventListener('contextmenu', (e) => {
      if (State.examOpen) { e.preventDefault(); this.signals.copy += 1; }
    });
  },

  reset() {
    this.signals.hidden = 0;
    this.signals.paste = 0;
    this.signals.copy = 0;
  },

  /** Cờ AI: hai tín hiệu mạnh là đủ, không cộng dồn nhiễu. */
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
