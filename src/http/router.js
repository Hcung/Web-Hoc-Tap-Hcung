import { setCorsHeaders, setSecurityHeaders, isLocalRequest } from "./security.js";
import { sendJson } from "./bodyParser.js";

/**
 * Định tuyến, theo đúng khuôn của VuaLụi.VIen/server/src/http/router.js:
 *
 *   router.js   chỉ ánh xạ đường dẫn sang stream, không chứa logic
 *   streams/    mỗi tệp lo một nhóm route, nhận phụ thuộc qua tham số
 *
 * Nhờ vậy thêm một nhóm route là thêm một tệp, không sửa vào thân hàm định tuyến.
 */
export function createRouter(streams) {
  return async function handleRequest(req, res) {
    setSecurityHeaders(res);
    setCorsHeaders(res, req);

    /* Trình duyệt hỏi trước khi gửi POST khác tên miền. */
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    /* ── công khai: web học tập và trạng thái ── */
    if (pathname.startsWith("/api/admin/")) {
      /* Bảng quản trị chỉ mở từ máy này. Tunnel là địa chỉ công khai, nên một request
         qua tunnel không được thấy nó. */
      if (!isLocalRequest(req)) {
        sendJson(res, 404, { ok: false, error: "not found" }, req);
        return;
      }
      await streams.admin(req, res, pathname, url);
      return;
    }

    if (pathname === "/api/status" && req.method === "GET") {
      await streams.status(req, res, pathname, url);
      return;
    }

    if (pathname === "/api/feedback" && req.method === "POST") {
      await streams.feedback(req, res, pathname, url);
      return;
    }

    /* ── bảng quản trị, cũng chỉ từ máy này ── */
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      if (!isLocalRequest(req)) {
        sendJson(res, 404, { ok: false, error: "not found" }, req);
        return;
      }
      await streams.adminStatic(req, res, pathname);
      return;
    }

    /* ── web tĩnh ── */
    if (req.method === "GET") {
      await streams.static(req, res, pathname);
      return;
    }

    sendJson(res, 405, { ok: false, error: "Method not allowed" }, req);
  };
}
