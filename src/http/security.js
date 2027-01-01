import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

const ALLOWED = new Set([
  "https://hcung.github.io",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
  ...(process.env.EXAM_ALLOW_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
]);

export function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
}

/** Chỉ API công khai cần CORS, bảng quản trị là ứng dụng cùng origin. */
export function setCorsHeaders(res, req) {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");
  if (ALLOWED.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Expose-Headers", "Retry-After");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function isLoopback(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

/** Host và kết nối phải cùng là cục bộ; yêu cầu qua proxy không phải từ máy thầy. */
export function isLocalRequest(req) {
  const host = (req.headers.host || "").toLowerCase();
  const { origin } = req.headers;
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) return false;
  if (process.env.EXAM_ADMIN_PUBLIC === "1") return true;
  if (!isLoopback(req.socket?.remoteAddress)) return false;
  if (["forwarded", "x-forwarded-for", "x-forwarded-host", "cf-connecting-ip", "cf-ray"]
    .some((name) => name in req.headers)) return false;
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
}

/** Một tiến trình cục bộ, không có tài khoản: đếm theo nguồn, không ghi IP vào log/đĩa. */
export function createWriteLimiter({ now = Date.now, windowMs = 60_000, maxClients = 4096 } = {}) {
  const counts = new Map();
  const salt = randomBytes(32);
  let resetAt = 0;
  return function retryAfter(req, admin) {
    const time = now();
    if (time >= resetAt) {
      counts.clear();
      resetAt = time + windowMs;
    }
    const peer = req.socket?.remoteAddress || "unknown";
    const cf = req.headers["cf-connecting-ip"];
    const source = isLoopback(peer) && isIP(cf) ? cf : peer;
    const key = createHmac("sha256", salt).update(`${admin}:${source}`).digest("base64");
    const count = counts.get(key) || 0;
    // Cho phép gửi lại cả hàng đợi ngoại tuyến 20 góp ý trong một đợt.
    if (count >= (admin ? 60 : 30) || (!count && counts.size >= maxClients)) {
      return Math.max(1, Math.ceil((resetAt - time) / 1000));
    }
    counts.set(key, count + 1);
    return 0;
  };
}
