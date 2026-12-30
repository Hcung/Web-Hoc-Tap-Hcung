/**
 * Gắn điểm nghi ngờ vào phiên, để bảng quản trị đọc được.
 *
 * ## Vấn đề
 *
 * `telemetryWorker` đã tách `events[]` ra khỏi thân request nhưng **không tính gì từ đó**.
 * Phiên chỉ có `fbStatus`, `currentQuestion`, `subject`. Bảng quản trị hỏi `s.suspicion`
 * thì nhận `undefined` → mọi cột AI bằng 0, và người quản trị tưởng không ai dùng trợ giúp
 * trong khi thực tế có thể có.
 *
 * ## Cách sửa
 *
 * Tính ở máy chủ, từ chính mảng sự kiện ấy, rồi ghi ba trường vào phiên:
 *
 *     suspicion  0..1, mức nghi ngờ
 *     aiCap      trần mastery suy ra từ mức đó
 *     aiWhy      mảng lý do ngắn, để admin hiện cạnh con số
 *
 * Ghi cả `aiAt` để admin biết con số cũ hay mới.
 *
 * ## Không tin client
 *
 * Không đọc `body.suspicion`. Client sửa được trường đó trong devtools, còn `events[]` thì
 * phải gửi đúng loại sự kiện mới có tác dụng — nên tính từ sự kiện là đường duy nhất không
 * bị xoá dấu vết bằng một dòng sửa.
 */
import { scoreSession, mergeCap } from "../workers/proctorScore.js";

/**
 * Trả về bản sao phiên đã có điểm AI. Không sửa tại chỗ để chỗ gọi tự quyết định ghi.
 */
export function withAiScore(session, payload) {
  if (!session || typeof session !== "object") return session;

  const events = Array.isArray(payload?.events) ? payload.events : [];
  const stats = payload?.stats && typeof payload.stats === "object" ? payload.stats : null;

  const verdict = scoreSession({
    events,
    stats,
    currentQuestion: session.currentQuestion,
  });

  /* Trần chỉ hạ, không nâng: một lượt sạch không xoá dấu một lượt bẩn trước đó. */
  const cap = mergeCap(Number(session.aiCap) || 0, verdict.cap);

  return {
    ...session,
    suspicion: verdict.suspicion,
    aiCap: cap,
    aiWhy: verdict.reasons.slice(0, 4),
    aiAt: Date.now(),
  };
}

/** Rút gọn để nhật ký không phình: chỉ giữ lý do, không giữ toàn bộ sự kiện. */
export function aiLogLine(session) {
  const s = Number(session?.suspicion) || 0;
  if (s < 0.15) return "";
  const why = Array.isArray(session?.aiWhy) ? session.aiWhy.join(", ") : "";
  return `nghi ${(s * 100).toFixed(0)}% · trần ${session.aiCap}%${why ? " · " + why : ""}`;
}
