import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

/**
 * Trạng thái admin: thông báo, bảo trì, mã lớp.
 *
 * Một tệp JSON, ghi nguyên khối. Không dùng database vì đây là công cụ của một người: một
 * tệp mở được bằng Notepad, chép đi được, và không hỏng vì một transaction viết dở.
 */
export function createStateStore(file) {
  const DEFAULTS = {
    announcement: "",
    maintenance: false,
    maintenanceNote: "Hệ thống đang nâng cấp. Vui lòng quay lại sau ít phút.",
    classes: {},
  };

  let cache = null;

  function read() {
    if (cache) return cache;
    try {
      cache = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file, "utf8")) };
    } catch {
      cache = { ...DEFAULTS };
    }
    cache.classes = cache.classes || {};
    return cache;
  }

  async function write(patch) {
    const merged = { ...read(), ...patch };
    cache = merged;
    await fsp.writeFile(file, JSON.stringify(merged, null, 2), "utf8");
    return merged;
  }

  return { read, write };
}

/** Ghi một tệp, tạo thư mục nếu chưa có. */
export async function ensureWrite(dir, name, content) {
  await fsp.mkdir(dir, { recursive: true });
  const full = path.join(dir, name);
  await fsp.writeFile(full, content);
  return full;
}
