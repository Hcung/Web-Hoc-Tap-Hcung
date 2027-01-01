import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { Readable } from "node:stream";
import { createRouter } from "../src/http/router.js";
import { scoreSession } from "../src/workers/proctorScore.js";
import { withAiScore } from "../src/streams/proctorStream.js";
import { createWriteLimiter } from "../src/http/security.js";
import { createStateStore } from "../src/store/stateStore.js";
import { createAdminStream } from "../src/streams/adminStream.js";
import { createFeedbackReader, createFeedbackStream } from "../src/streams/feedbackStream.js";
import { createStaticStream, createAdminStaticStream, createStatsReader } from "../src/streams/staticStream.js";

// Gọi chính router/stream của máy chủ bằng Readable, không mở cổng hay dùng dữ liệu đang chạy.
async function request(router, url, { method = "GET", body, chunks, headers, address = "127.0.0.1" } = {}) {
  const req = Readable.from(chunks ?? (body === undefined ? [] : [Buffer.from(JSON.stringify(body))]));
  Object.assign(req, { method, url, headers: { host: "localhost:8787", ...headers }, socket: { remoteAddress: address } });
  const res = {
    req, headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    writeHead(status, fields = {}) {
      assert.ok(!this.headersSent);
      this.headersSent = true;
      this.status = status;
      for (const [name, value] of Object.entries(fields)) this.setHeader(name, value);
    },
    end(data) {
      this.writableEnded = true;
      this.body = Buffer.from(data || "");
    },
  };
  await router(req, res);
  assert.ok(res.writableEnded, `${url} chưa kết thúc phản hồi`);
  if (res.body.length && res.headers["content-type"]?.includes("application/json")) res.json = JSON.parse(res.body);
  return res;
}

async function fixture(t, overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "hcung-api-"));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  const docsDir = path.join(root, "docs");
  const adminDir = path.join(root, "admin");
  const feedbackDir = path.join(root, "feedback");
  const tunnelPath = path.join(docsDir, "config.js");
  const statePath = path.join(root, "state.json");
  const state = createStateStore(statePath);
  const stats = createStatsReader({ docsDir });
  await fs.mkdir(path.join(docsDir, "data"), { recursive: true });
  await fs.mkdir(adminDir);
  const router = createRouter({
    static: createStaticStream({ docsDir }),
    adminStatic: createAdminStaticStream({ adminDir }),
    feedback: createFeedbackStream({ feedbackDir }),
    admin: createAdminStream({
      state, docsDir, adminDir, feedbackDir, tunnelPath, stats,
      listFeedback: createFeedbackReader({ feedbackDir }),
      exportPreview: async () => { throw new Error("Test phải cung cấp bản xem trước giả lập."); },
      ...overrides,
    }),
  });
  return {
    docsDir, adminDir, feedbackDir, tunnelPath, statePath, state, stats,
    get: (url, extras) => request(router, url, extras),
    post: (url, body, extras) => request(router, url, { method: "POST", body, ...extras }),
  };
}

test("healthz, HEAD, CORS và các đường API không rơi vào HTML", async (t) => {
  const { get, post, docsDir } = await fixture(t);
  await fs.writeFile(path.join(docsDir, "index.html"), "Trang chính");
  const live = await get("/healthz");
  assert.equal(live.status, 200);
  assert.deepEqual(live.json, { ok: true });
  assert.equal(live.headers["cache-control"], "no-store");
  assert.equal((await get("/healthz", { method: "HEAD" })).body.length, 0);
  assert.equal((await post("/healthz", {})).status, 405);
  assert.equal((await get("/api/feedback")).status, 405);
  assert.equal((await get("/api/unknown")).json.ok, false);
  const origin = "https://hcung.github.io";
  const preflight = await get("/api/feedback", { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers["access-control-allow-origin"], origin);
  assert.equal((await get("/healthz", { headers: { origin: "https://other.example" } })).headers["access-control-allow-origin"], undefined);
});

test("quản trị chỉ nhận yêu cầu cục bộ, có cả IPv6", async (t) => {
  const { get, post } = await fixture(t);
  const url = "/api/admin/content";
  assert.equal((await get(url, { headers: { host: "[::1]:8787" }, address: "::1" })).status, 200);
  assert.equal((await get(url, { headers: { host: "classroom.example" } })).status, 404);
  assert.equal((await get(url, { address: "192.0.2.7" })).status, 404);
  assert.equal((await get(url, { headers: { "cf-ray": "proxy" } })).status, 404);
  assert.equal((await post(url, { maintenance: true }, { headers: { origin: "https://hcung.github.io" } })).status, 404);
  assert.equal((await get(url)).json.maintenance, false);
});

test("JSON hỏng, giá trị không phải object và thân quá lớn trả đúng 400/413", async (t) => {
  const { post, state } = await fixture(t);
  const url = "/api/admin/content";
  for (const body of [null, [], {}, "abc", { maintenance: "yes" }, { classes: {} }, { announcement: "x".repeat(4001) }]) {
    assert.equal((await post(url, body)).status, 400);
  }
  assert.equal((await post(url, null, { chunks: ["{"] })).status, 400);
  assert.equal((await post(url, {}, { headers: { "content-length": "17000" } })).status, 413);
  assert.equal((await post(url, null, { chunks: [Buffer.alloc(16_384), Buffer.from("x"), Buffer.from("y")] })).status, 413);
  assert.equal(state.read().announcement, "");
});

test("hai cập nhật đồng thời cùng tồn tại sau khi tải lại; lỗi ghi không đổi cache", async (t) => {
  const { post, state, statePath } = await fixture(t);
  const url = "/api/admin/content";
  const requests = await Promise.all([post(url, { announcement: "Kiểm tra" }), post(url, { maintenance: true })]);
  assert.ok(requests.every((r) => r.status === 200));
  const restored = createStateStore(statePath).read();
  assert.equal(restored.announcement, "Kiểm tra");
  assert.equal(restored.maintenance, true);
  await fs.unlink(statePath);
  await fs.mkdir(statePath);
  const failed = await post(url, { maintenance: false });
  assert.equal(failed.status, 500);
  assert.ok(!failed.json.error.includes(statePath));
  assert.equal(state.read().maintenance, true);
  await fs.rmdir(statePath);
  assert.equal((await post(url, { maintenance: false })).status, 200);
  assert.equal(createStateStore(statePath).read().maintenance, false);
});

test("tệp trạng thái hỏng không bị ghi đè bằng dữ liệu mặc định", async (t) => {
  const { post, statePath } = await fixture(t);
  await fs.writeFile(statePath, "{broken");
  assert.equal((await post("/api/admin/content", { maintenance: true })).status, 500);
  assert.equal(await fs.readFile(statePath, "utf8"), "{broken");
});

test("lưu và xoá tunnel giữ nguyên máy chủ tài khoản, không sửa dòng chú thích", async (t) => {
  const { get, post, tunnelPath } = await fixture(t);
  const rest = `// window.HCUNG_ADMIN = 'https://example.org';\nwindow.HCUNG_API = 'https://accounts.example';\n`;
  await fs.writeFile(tunnelPath, rest + `window.HCUNG_ADMIN = "";\n`);
  const url = "/api/admin/tunnel";
  const base = "https://example.trycloudflare.com";
  assert.equal((await post(url, { url: base + "/" })).json.url, base);
  assert.equal((await get(url)).json.url, base);
  assert.equal((await post(url, { url: "https://example.org:70000" })).status, 400);
  assert.equal((await post(url, {})).status, 400);
  assert.equal((await post(url, { url: "" })).json.url, "");
  assert.equal(await fs.readFile(tunnelPath, "utf8"), rest + `window.HCUNG_ADMIN = '';\n`);
});

test("góp ý gửi cùng lúc không ghi đè tệp, phân trang và tải lại đúng byte", async (t) => {
  const { get, post } = await fixture(t);
  const payloads = Array.from({ length: 8 }, (_, i) => ({
    text: `Phản hồi số ${i}`,
    files: [{ name: "câu hỏi.txt", type: "text/plain", data: Buffer.from([i, 0, 255]).toString("base64") }],
  }));
  const reports = await Promise.all(payloads.map((body) => post("/api/feedback", body)));
  assert.ok(reports.every((r) => r.status === 200 && r.json.saved === 1));
  assert.equal(new Set(reports.map((r) => r.json.id)).size, payloads.length);
  const url = "/api/admin/feedback";
  const first = (await get(`${url}?limit=3`)).json;
  const rest = (await get(`${url}?offset=3&limit=500`)).json;
  assert.deepEqual([first.total, first.limit, first.offset, first.hasMore], [8, 3, 0, true]);
  assert.deepEqual([rest.limit, rest.offset, rest.hasMore], [100, 3, false]);
  const rows = [...first.rows, ...rest.rows];
  assert.equal(new Set(rows.map((r) => r.id)).size, payloads.length);
  for (const row of rows) {
    const file = await get(`${url}-file?name=${row.files[0].disk}`);
    const index = reports.findIndex((r) => r.json.id === row.id);
    assert.deepEqual(file.body, Buffer.from([index, 0, 255]));
  }
  assert.equal((await get(`${url}?limit=0`)).status, 400);
  assert.equal((await get(`${url}?offset=-1`)).status, 400);
  assert.equal((await get(`${url}-file?name=metadata.json`)).status, 400);
});

test("dung lượng tính trên byte thật kể cả padding, từ chối base64 sai trước khi ghi", async (t) => {
  const { post, feedbackDir } = await fixture(t);
  const send = (files) => post("/api/feedback", { text: "Lỗi khi làm đề", files });
  for (const files of [[null], [1], [{ data: "#" }], {}, Array(6).fill({ data: "" })]) {
    assert.equal((await send(files)).status, 400);
  }
  await assert.rejects(fs.stat(feedbackDir), { code: "ENOENT" });
  const limit = { name: "ảnh.png", data: Buffer.alloc(4 * 1024 * 1024).toString("base64") };
  assert.equal((await send([limit, { data: "eA==" }])).status, 413);
  assert.equal((await send([limit])).json.saved, 1);
});

test("không báo đã lưu khi không ghi được thư mục góp ý", async (t) => {
  const { post, feedbackDir } = await fixture(t);
  await fs.writeFile(feedbackDir, "Tệp, không phải thư mục");
  const result = await post("/api/feedback", { text: "Không ghi được" });
  assert.equal(result.status, 500);
  assert.equal(result.json.ok, false);
});

test("giới hạn ghi tách admin, hết cửa sổ tự cấp lại và phản hồi có Retry-After", async (t) => {
  let now = 0;
  const retry = createWriteLimiter({ now: () => now });
  const req = { headers: {}, socket: { remoteAddress: "127.0.0.1" } };
  for (let i = 0; i < 30; i++) assert.equal(retry(req, false), 0);
  assert.equal(retry(req, false), 60);
  assert.equal(retry(req, true), 0);
  now = 60_000;
  assert.equal(retry(req, false), 0);
  const { post } = await fixture(t);
  for (let i = 0; i < 30; i++) await post("/api/feedback", {});
  const result = await post("/api/feedback", {});
  assert.equal(result.status, 429);
  assert.ok(Number(result.headers["retry-after"]) >= 1);
});

test("lớp lấy từ API có timeout, gộp yêu cầu và không ghi vào trạng thái cục bộ", async (t) => {
  let calls = 0;
  const remote = {
    base: "https://accounts.example",
    async fetch(url, { signal }) {
      calls++;
      assert.equal(url, "https://accounts.example/api/quiz/auth/classes");
      assert.ok(signal instanceof AbortSignal);
      if (calls > 1) throw new DOMException("Hết giờ", "TimeoutError");
      return { ok: true, json: async () => ({ classes: [{ code: "12A1" }] }) };
    },
  };
  const { get, post } = await fixture(t, { remote });
  const url = "/api/admin/classes";
  const classLists = await Promise.all([get(url), get(url)]);
  assert.equal(calls, 1);
  assert.ok(classLists.every((r) => r.json.rows[0].code === "12A1"));
  assert.equal((await get(url)).status, 504);
  assert.equal((await post(url, { code: "12A2" })).status, 409);
});

test("xuất bản xem trước không chạy hai lần đồng thời và trả lỗi JSON khi thất bại", async (t) => {
  let calls = 0;
  const { post } = await fixture(t, { exportPreview: async () => {
    if (++calls > 1) throw new Error("private filename");
    return "Đã xuất bản xem trước";
  } });
  const url = "/api/admin/export";
  const results = await Promise.all([post(url), post(url)]);
  assert.equal(calls, 1);
  assert.ok(results.every((r) => r.json.exported && r.json.output === "Đã xuất bản xem trước"));
  const failure = await post(url);
  assert.equal(failure.status, 500);
  assert.equal(failure.json.ok, false);
  assert.ok(!failure.json.error.includes("private filename"));
});

test("tệp tĩnh hỗ trợ ETag/HEAD, link chia sẻ và 404 tệp thiếu thay vì treo hoặc trả HTML", async (t) => {
  const { docsDir, get } = await fixture(t);
  assert.equal((await get("/")).status, 404);
  await fs.writeFile(path.join(docsDir, "index.html"), "Trang chính");
  await fs.writeFile(path.join(docsDir, "app.js"), "const a=1;");
  assert.equal((await get("/hoc")).body.toString(), "Trang chính");
  assert.equal((await get("/data/not-found.js")).status, 404);
  assert.equal((await get("/broken%ZZ")).status, 400);
  const file = await get("/app.js");
  const headers = { "if-none-match": `W/${file.headers.etag}` };
  assert.equal((await get("/app.js", { headers })).status, 304);
  assert.equal((await get("/app.js", { method: "HEAD" })).body.length, 0);
  await fs.writeFile(path.join(docsDir, "app.js"), "const a=20;");
  assert.equal((await get("/app.js", { headers })).body.toString(), "const a=20;");
});

test("kiểm tra tĩnh phát hiện JS/CSS cục bộ thiếu, không gọi CDN", async (t) => {
  const { docsDir, adminDir, post } = await fixture(t);
  await fs.writeFile(path.join(adminDir, "index.html"), `<link href='admin.css?123' rel='stylesheet'>`);
  await fs.writeFile(path.join(adminDir, "admin.css"), "body{}");
  await fs.writeFile(path.join(docsDir, "index.html"), `<script src='app.js'></script><script src='https://cdn.example/c.js'></script>`);
  const url = "/api/admin/check-ui";
  const bad = (await post(url)).json;
  assert.equal(bad.ok, false);
  assert.match(bad.output, /docs\/app\.js/);
  await fs.writeFile(path.join(docsDir, "app.js"), "const a=1;");
  assert.equal((await post(url)).json.ok, true);
});

test("kiểm tra sâu đọc lại từng môn, phát hiện đề lệch chỉ mục và đáp án lỗi", async (t) => {
  const { docsDir, stats, post } = await fixture(t);
  const write = (name, key, rows) => fs.writeFile(path.join(docsDir, "data", name + ".js"), `/* a=b */\nwindow.${key}=${JSON.stringify(rows)};`);
  const item = { id: "q1", stem: "Đề bài", type: "mcq", options: { A: "1", B: "2" }, answer: "B." };
  const paper = { id: "e1", subject: "toan", tier: "basic", count: 1 };
  await Promise.all([
    write("bank", "BANK", [item]), write("grammar", "GRAMMAR", [item]),
    write("vocab", "VOCAB", [{ word: "test", meaning: "kiểm tra" }]),
    write("exam-index", "EXAM_INDEX", [paper]),
    write("exam-toan", "EXAM_PART", [{ ...paper, questions: [item] }]),
  ]);
  const same = [stats(), stats()];
  assert.equal(same[0], same[1]);
  const url = "/api/admin/check-data";
  assert.equal((await same[0]).examQuestions, 1);
  assert.equal((await post(url)).json.ok, true);
  await write("exam-toan", "EXAM_PART", [{ ...paper, questions: [item, { ...item, answer: "E" }] }]);
  const bad = (await post(url)).json;
  assert.equal(bad.ok, false);
  assert.match(bad.output, /không khớp chỉ mục/);
  assert.match(bad.output, /đáp án không hợp lệ/);
  await fs.unlink(path.join(docsDir, "data", "exam-toan.js"));
  assert.match((await post(url)).json.output, /exam-toan\.js thiếu/);
});

test("trở về tab, nhận focus, vào toàn màn hình và tín hiệu dưới ngưỡng không hạ trần", () => {
  const actions = ["tab_visible", "visibility_visible", "focus", "focus", "focus", "fullscreen_enter"];
  const active = scoreSession({ events: actions.map((action) => ({ action })) });
  assert.equal(active.suspicion, 0);
  const quiet = scoreSession({ events: [{ action: "copy" }] });
  assert.equal(quiet.silent, true);
  assert.equal(quiet.cap, 100);
  assert.deepEqual(quiet.reasons, []);
  const exit = scoreSession({ events: [{ action: "fullscreen_exit" }] });
  assert.equal(exit.suspicion, 0.15);
  assert.ok(exit.cap < 100);
});

test("giữ ngưỡng và trần phiên trước cho các tên sự kiện khác nhau", () => {
  const session = withAiScore({}, { events: [{ kind: "TAB_HIDDEN" }, { type: "visibility_hidden" }] });
  assert.equal(session.suspicion, 0.3);
  assert.equal(session.aiCap, 86.5);
  assert.equal(withAiScore(session, { events: [] }).aiCap, session.aiCap);
  const pasted = scoreSession({ events: [{ action: "paste" }, { action: "paste" }] });
  assert.equal(pasted.suspicion, 0.24);
  assert.equal(pasted.cap, 89.2);
});
