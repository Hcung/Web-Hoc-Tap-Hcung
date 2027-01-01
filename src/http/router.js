import { setCorsHeaders, setSecurityHeaders, isLocalRequest, createWriteLimiter } from "./security.js";
import { RequestError, sendJson } from "./bodyParser.js";

/** Mọi stream dùng chung giới hạn ghi, xử lý lỗi và chính sách admin. */
export function createRouter(streams) {
  const retryAfter = createWriteLimiter();

  async function dispatch(req, res) {
    let url;
    try {
      url = new URL(req.url || "/", "http://localhost");
    } catch {
      throw new RequestError(400, "Địa chỉ không hợp lệ.");
    }
    const { pathname } = url;
    const adminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
    const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
    const read = req.method === "GET" || req.method === "HEAD";
    if (adminApi || adminPage) {
      if (!isLocalRequest(req)) throw new RequestError(404, "not found");
    } else {
      setCorsHeaders(res, req);
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    if (!read && (adminApi || pathname === "/api/feedback")) {
      const seconds = retryAfter(req, adminApi);
      if (seconds) {
        req.resume();
        res.setHeader("Retry-After", String(seconds));
        throw new RequestError(429, "Đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.");
      }
    }

    if (adminApi) return streams.admin(req, res, pathname, url);
    if (read && adminPage) return streams.adminStatic(req, res, pathname);
    if (read && pathname === "/healthz") return sendJson(res, 200, { ok: true }, req);
    if (read && pathname === "/api/status") return streams.status(req, res, pathname, url);
    if (req.method === "POST" && pathname === "/api/feedback") {
      return streams.feedback(req, res, pathname, url);
    }
    if (["/healthz", "/api/status", "/api/feedback"].includes(pathname)) {
      res.setHeader("Allow", pathname === "/api/feedback" ? "POST, OPTIONS" : "GET, HEAD, OPTIONS");
      throw new RequestError(405, "Method not allowed");
    }
    if (pathname === "/api" || pathname.startsWith("/api/")) throw new RequestError(404, "not found");
    if (read) return streams.static(req, res, pathname);
    throw new RequestError(405, "Method not allowed");
  }

  // http.createServer không tự chuyển Promise bị reject thành phản hồi HTTP.
  return async function handleRequest(req, res) {
    try {
      setSecurityHeaders(res);
      await dispatch(req, res);
    } catch (err) {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) return res.destroy();
      const expected = err instanceof RequestError;
      sendJson(res, expected ? err.status : 500, {
        ok: false, error: expected ? err.message : "Máy chủ không xử lý được yêu cầu.",
      }, req);
    }
  };
}
