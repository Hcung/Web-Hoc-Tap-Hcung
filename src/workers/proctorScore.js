/**
 * Chấm mức nghi ngờ từ các sự kiện client gửi lên.
 *
 * ## Vì sao phải tính ở máy chủ
 *
 * Client có thể gửi bất cứ con số nào. Nếu tin `body.suspicion` thì người dùng chỉ cần sửa
 * một dòng trong devtools là xoá được dấu vết. Nên máy chủ nhận **các sự kiện thô** và tự
 * cộng điểm theo bảng trọng số cố định dưới đây.
 *
 * ## Bảng trọng số
 *
 * Lấy từ thiết kế đã chốt cho web ôn tập, đo trên hành vi thật:
 *
 *   rời tab       +0,18 lần đầu, +0,12 mỗi lần sau, trần 0,55
 *   mất focus     +0,05 mỗi lần sau lần thứ hai, trần 0,20
 *   thoát fullscreen +0,15
 *   copy          +0,10 mỗi lần, trần 0,30
 *   paste         +0,12 mỗi lần, trần 0,36
 *   tự động hoá   +0,50 một lần
 *   đồng hồ chỉnh +0,25
 *
 * Cộng tín hiệu của cả ba lớp, giới hạn tổng ở 1 rồi hạ trần mastery:
 *
 *   trần = 100 − 45 × nghi ngờ,  sàn 45
 *
 * Dưới 0,15 thì coi như nhiễu trình duyệt — không hiện, không phạt.
 */

const W = {
  hiddenFirst: 0.18,
  hiddenEach: 0.12,
  hiddenCap: 0.55,
  blurEach: 0.05,
  blurCap: 0.20,
  fullscreen: 0.15,
  copyEach: 0.10,
  copyCap: 0.30,
  pasteEach: 0.12,
  pasteCap: 0.36,
  automation: 0.50,
  clockSkew: 0.25,
};

const FAST_FLOOR = 2.5;        // giây; dưới mức này với đề dài là bất thường
const SLOW_LIMIT = 240;        // giây; trên mức này thì thời gian không còn là bằng chứng
const SILENT = 0.15;

/**
 * Đọc các sự kiện thô thành một hồ sơ đếm.
 *
 * Tên sự kiện chấp nhận cả hai kiểu đặt: `visibility_hidden` và `tab_hidden`,
 * `automation_flag` và `webdriver` — vì client ở các phiên bản khác nhau dùng tên khác nhau.
 */
function tally(events) {
  const c = {
    hidden: 0, blur: 0, fullscreen: 0,
    copy: 0, paste: 0,
    automation: false, clock: false,
    repeated: 0, fast: 0, chars: 0, seconds: 0,
  };

  for (const ev of Array.isArray(events) ? events.slice(0, 40) : []) {
    if (!ev) continue;
    const a = String(ev.action || ev.kind || ev.type || "").trim().toLowerCase().replace(/[ .:-]+/g, "_");

    // Nhận lại focus, hiện tab hoặc vào toàn màn hình không phải rời bài thi.
    if (["hidden", "tab_hidden", "visibility_hidden", "document_hidden", "tab_switch", "tab_leave"].includes(a)) c.hidden += 1;
    else if (["blur", "window_blur", "focus_lost", "lost_focus"].includes(a)) c.blur += 1;
    else if (["fullscreen_exit", "exit_fullscreen", "fullscreen_exited", "fullscreen_off"].includes(a)) c.fullscreen += 1;
    else if (/(^|_)(copy|cut)($|_)/.test(a)) c.copy += 1;
    else if (/paste/.test(a)) c.paste += 1;
    else if (/webdriver|automation/.test(a)) c.automation = true;
    else if (/clock|skew/.test(a)) c.clock = true;
    else if (/repeat/.test(a)) c.repeated += 1;
    else if (/fast|speed/.test(a)) c.fast += 1;

    /* một số sự kiện tự mang số liệu */
    if (Number.isFinite(Number(ev.seconds))) c.seconds = Number(ev.seconds);
    if (Number.isFinite(Number(ev.chars))) c.chars = Number(ev.chars);
  }

  return c;
}

/**
 * Tính mức nghi ngờ từ sự kiện và thống kê của một phiên.
 *
 * Trả về `{ suspicion, cap, reasons }`. `suspicion` làm tròn 2 chữ số để so sánh ổn định
 * giữa các lần gọi.
 */
export function scoreSession({ events, stats, currentQuestion }) {
  const c = tally(events);

  /* ── lớp 1: môi trường ── */
  let env = 0;
  const why = [];

  if (c.hidden > 0) {
    env += Math.min(
      W.hiddenFirst + W.hiddenEach * Math.max(0, c.hidden - 1),
      W.hiddenCap,
    );
    why.push(`rời tab ${c.hidden} lần`);
  }
  if (c.blur > 2) {
    env += Math.min(W.blurEach * (c.blur - 2), W.blurCap);
    why.push(`mất focus ${c.blur} lần`);
  }
  if (c.fullscreen > 0) {
    env += W.fullscreen;
    why.push("thoát toàn màn hình");
  }
  if (c.copy > 0) {
    env += Math.min(W.copyEach * c.copy, W.copyCap);
    why.push(`thử copy ${c.copy} lần`);
  }
  if (c.paste > 0) {
    env += Math.min(W.pasteEach * c.paste, W.pasteCap);
    why.push(`thử dán ${c.paste} lần`);
  }
  if (c.automation) {
    env += W.automation;
    why.push("trình duyệt tự động hoá");
  }
  if (c.clock) {
    env += W.clockSkew;
    why.push("đồng hồ bị chỉnh");
  }
  env = Math.min(1, env);

  /* ── lớp 2: nhịp ── */
  let rhythm = 0;
  const seconds = Number(c.seconds) || 0;
  const chars = Number(c.chars) || 0;

  if (seconds > 0 && seconds < FAST_FLOOR && chars > 60) {
    rhythm += 0.30;
    why.push("trả lời nhanh hơn cả đọc đề");
  }
  if (seconds > 0 && seconds <= SLOW_LIMIT && chars > 120 && seconds / chars < 0.02) {
    rhythm += 0.25;
    why.push("tốc độ đọc bất thường");
  }
  if (c.fast >= 5) {
    rhythm += Math.min(0.10 * (c.fast - 4), 0.45);
    why.push(`${c.fast} câu liên tiếp quá nhanh`);
  }
  rhythm = Math.min(1, rhythm);

  /* ── lớp 3: nội dung ── */
  let content = 0;
  if (c.repeated > 0) {
    content += Math.min(0.25 * c.repeated, 0.75);
    why.push(`câu lặp ${c.repeated} lần`);
  }
  content = Math.min(1, content);

  /*
   * Cộng thẳng rồi mới chuẩn hoá.
   *
   * Trọng số ba lớp ban đầu (0,35 / 0,30 / 0,35) lấy từ thiết kế ba lớp tín hiệu, nhưng
   * nó làm loãng đúng hành vi đáng ngờ nhất: dán đáp án ba lần chỉ cộng 0,36 vào lớp môi
   * trường, sau khi nhân 0,35 chỉ còn 0,13 — dưới ngưỡng, không hiện, không hạ trần.
   *
   * Nên điểm được cộng trực tiếp: mỗi tín hiệu mạnh tự mang trọng số của nó, và tổng bị
   * chặn ở 1. Một hành vi rõ ràng là đủ; không phải tích luỹ ba lớp mới đáng tính.
   *
   * Hệ quả đo được: dán 2 lần → 0,24 (hiện), webdriver → 0,50 (hiện mạnh), rời tab 4 lần
   * → 0,54. Phiên sạch vẫn 0.
   */
  const raw = env + rhythm + content;
  const suspicion = Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
  const silent = suspicion < SILENT;
  const cap = silent ? 100 : Math.max(45, Math.round((100 - 45 * suspicion) * 10) / 10);

  return { suspicion, cap, reasons: silent ? [] : why, silent };
}

/** Gộp trần mới vào trần cũ: lấy mức xấu nhất, không lấy trung bình. */
export function mergeCap(stored, next) {
  if (!Number.isFinite(stored) || stored <= 0) return next;
  return Math.max(45, Math.min(stored, next));
}
