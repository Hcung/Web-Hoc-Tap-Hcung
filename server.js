import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createRouter } from "./src/http/router.js";
import { sendJson } from "./src/http/bodyParser.js";
import { createStateStore } from "./src/store/stateStore.js";
import { createFeedbackStream, createFeedbackReader } from "./src/streams/feedbackStream.js";
import { createAdminStream } from "./src/streams/adminStream.js";
import {
  createStaticStream,
  createAdminStaticStream,
  createStatsReader,
} from "./src/streams/staticStream.js";

/**
 * Hcung · Web Học Tập — máy chủ
 *
 *     node server.js
 *
 * Cấu trúc theo đúng bộ khung của VuaLụi.VIen/server:
 *
 *     src/http/router.js       chỉ ánh xạ đường dẫn, không chứa logic
 *     src/http/security.js     CORS, header an toàn, phép thử "từ máy này"
 *     src/http/bodyParser.js   đọc và trả JSON
 *     src/streams/*.js         mỗi tệp lo một nhóm route
 *     src/store/*.js           trạng thái lưu trên đĩa
 *
 * Nhờ vậy thêm một nhóm route là thêm một tệp, không sửa vào thân hàm định tuyến.
 */
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.join(ROOT, "docs");
const ADMIN = path.join(ROOT, "admin");
const STATE_FILE = path.join(ROOT, "admin-state.json");
const FEEDBACK_DIR = path.join(ROOT, "admin-data", "feedback");
const CONFIG_JS = path.join(DOCS, "config.js");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";

const state = createStateStore(STATE_FILE);
const listFeedback = createFeedbackReader({ feedbackDir: FEEDBACK_DIR });
const stats = createStatsReader({ docsDir: DOCS });

/* Địa chỉ máy chủ tài khoản (Render). Đọc từ `docs/config.js` để chỉ có một nguồn sự thật:
   sửa một dòng ở đó là cả web lẫn bảng quản trị cùng trỏ đúng chỗ. */
function remoteBase() {
  if (process.env.HCUNG_API) return String(process.env.HCUNG_API).replace(/\/$/, "");
  try {
    const src = fs.readFileSync(CONFIG_JS, "utf8");
    const m = src.match(/window\.HCUNG_API\s*=\s*['"]([^'"]+)['"]/);
    return m ? m[1].replace(/\/$/, "") : "";
  } catch {
    return "";
  }
}

const streams = {
  admin: createAdminStream({
    state,
    docsDir: DOCS,
    adminDir: ADMIN,
    feedbackDir: FEEDBACK_DIR,
    listFeedback,
    stats,
    tunnelPath: CONFIG_JS,
    remote: { base: remoteBase() },
  }),

  feedback: createFeedbackStream({ feedbackDir: FEEDBACK_DIR }),

  /** Trạng thái công khai: chỉ đọc, không có gì riêng tư. */
  async status(req, res) {
    const s = state.read();
    sendJson(res, 200, {
      maintenance: s.maintenance,
      announcement: s.announcement,
      note: s.maintenanceNote,
      maintenanceRevision: Number(s.maintenanceRevision) || 0,
      maintenanceChangedAt: Number(s.maintenanceChangedAt) || 0,
      // Duy trì định dạng cho trang tĩnh cũ. Lớp hiện hành do HCUNG_API quản lý.
      classes: Object.keys(s.classes || {}),
    }, req);
  },

  static: createStaticStream({ docsDir: DOCS }),
  adminStatic: createAdminStaticStream({ adminDir: ADMIN }),
};

const server = http.createServer({
  headersTimeout: 10_000,
  requestTimeout: 60_000,
  keepAliveTimeout: 5_000,
}, createRouter(streams));

server.listen(PORT, HOST, () => {
  const line = "─".repeat(54);
  console.log("\n  Hcung · Web Học Tập\n  " + line);
  console.log(`  Học sinh    http://${HOST}:${PORT}/`);
  console.log(`  Quản trị    http://${HOST}:${PORT}/admin`);
  console.log("  " + line);
  console.log("  Học sinh vào web qua GitHub Pages, không qua máy này.");
  console.log("  Tắt cửa sổ này chỉ tắt bảng quản trị.");
  console.log("  " + line);
  if (process.env.EXAM_ADMIN_PUBLIC === "1") {
    console.log("  ⚠  Chế độ công khai: /admin MỞ cho mọi người. Chỉ dùng khi thật cần.");
  } else {
    console.log("  /admin chỉ mở từ máy này. Qua tunnel sẽ trả 404.");
  }
  console.log("  Nhận góp ý qua tunnel: bật (POST /api/feedback).");
  console.log("  " + line + "\n");
});
