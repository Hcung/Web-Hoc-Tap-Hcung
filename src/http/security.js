/**
 * CORS và các header an toàn.
 *
 * Bản gốc ở `VuaLụi.VIen/server/src/http/security.js`; giữ nguyên hình dạng, chỉ thay
 * danh sách origin cho đúng dự án này và thêm phép thử "request này có phải từ máy nhà
 * không".
 */

const DEFAULT_ORIGINS = [
  "https://hcung.github.io",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
];

/** Origin được phép: mặc định + biến môi trường EXAM_ALLOW_ORIGINS. */
const ALLOWED = (() => {
  const extra = (process.env.EXAM_ALLOW_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...extra]);
})();

export function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
}

export function setCorsHeaders(res, req) {
  const origin = req?.headers?.origin || "";

  /* Chỉ trả origin cụ thể khi nó nằm trong danh sách. Không dùng "*" vì yêu cầu có thân
     và cookie phiên đều không hợp với wildcard. */
  if (origin && ALLOWED.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

/**
 * Request có phải từ máy này?
 *
 * cloudflared đổi `Host` thành tên miền tunnel, nên một request đi qua tunnel không thể
 * giả làm `localhost`. Kiểm tra Host là cách phân biệt chắc chắn nhất mà không cần đọc IP
 * — và không đọc IP là yêu cầu của dự án này.
 *
 * `EXAM_ADMIN_PUBLIC=1` mở bảng quản trị ra ngoài, chỉ dùng khi thật cần.
 */
export function isLocalRequest(req) {
  if (process.env.EXAM_ADMIN_PUBLIC === "1") return true;
  const host = String(req?.headers?.host || "").toLowerCase();
  const name = host.split(":")[0];
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]" || name === "::1";
}

/** Địa chỉ máy gửi, để ghi log. Không lưu vào bất kỳ bảng nào. */
export function extractClientIp(req) {
  const xff = req?.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  const cfIp = req?.headers?.["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  return req?.socket?.remoteAddress || "unknown";
}
