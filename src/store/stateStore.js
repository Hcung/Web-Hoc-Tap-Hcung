import fs from "node:fs";
import fsp from "node:fs/promises";
import { randomUUID } from "node:crypto";

/** Đổi tên trong cùng thư mục để người đọc không bao giờ thấy nửa tệp. */
export async function writeAtomic(file, content) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await fsp.writeFile(tmp, content, { flag: "wx", flush: true });
    await fsp.rename(tmp, file);
  } catch (err) {
    if (err.code !== "EEXIST") await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

/** Thông báo và bảo trì do một máy chủ cục bộ quản lý. */
export function createStateStore(file) {
  const defaults = {
    announcement: "",
    maintenance: false,
    maintenanceNote: "Hệ thống đang nâng cấp. Vui lòng quay lại sau ít phút.",
    maintenanceRevision: 0,
    maintenanceChangedAt: 0,
    classes: {},
  };
  let cache;
  let pending = Promise.resolve();

  function read() {
    if (cache) return cache;
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Invalid state");
      cache = { ...defaults, ...saved };
    } catch (err) {
      // Không ghi đè tệp hỏng/không đọc được bằng giá trị mặc định.
      if (err.code !== "ENOENT") throw err;
      cache = { ...defaults };
    }
    return cache;
  }

  function write(patch) {
    // Hai tab có thể đồng thời lưu thông báo và bảo trì. Ghép sau lần ghi trước,
    // chỉ công bố bản mới sau khi ghi thành công; một lần lỗi không chặn lần kế.
    const task = pending.then(async () => {
      const current = read();
      const merged = { ...current, ...patch };
      if (patch.maintenance === true && current.maintenance !== true) {
        merged.maintenanceRevision = (Number(current.maintenanceRevision) || 0) + 1;
        merged.maintenanceChangedAt = Date.now();
      }
      await writeAtomic(file, JSON.stringify(merged, null, 2));
      cache = merged;
      return cache;
    });
    pending = task.catch(() => {});
    return task;
  }

  return { read, write };
}
