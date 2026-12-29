# Chạy web ở nhà, đăng trang lên GitHub

Mô hình gồm hai phần tách rời:

```
GitHub Pages                     Máy ở nhà
─────────────                    ──────────
index.html  ─── gọi API ───────►  exam-server.exe
app.css                           data/exam.db
app.js                            data/*.json
config.js  (địa chỉ server)
```

GitHub Pages chỉ phục vụ tệp tĩnh. Nó không chạy được chương trình, không giữ được điểm,
không chấm được bài. Toàn bộ việc đó nằm ở máy bạn.

---

## 1. Chạy server ở nhà

```
run.bat
```

Mở http://localhost:8787 để dùng ngay trên máy mình. Phần này không liên quan GitHub.

Lần chạy đầu in ra **mật khẩu admin một lần**. Chép lại.

---

## 2. Đưa trang lên GitHub Pages

### Bật Pages

Trên GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: `main`,
folder: `/docs` → Save**.

Sau khoảng một phút, trang có địa chỉ:

```
https://hcung.github.io/Web-Hoc-Tap-Hcung/
```

### Trỏ trang về server ở nhà

Mở `docs/config.js` trên GitHub (nút bút chì), sửa một dòng:

```js
window.HCUNG_API = 'https://dia-chi-server-cua-ban';
```

Commit. Pages tự cập nhật sau khoảng một phút.

Để trống `''` thì trang gọi API cùng tên miền — chỉ đúng khi bạn mở web từ chính server,
không đúng trên Pages.

---

## 3. Làm sao để máy ở nhà có địa chỉ công khai

Ba cách, chọn một. Cách 1 dễ nhất.

### Cách 1 — Cloudflare Tunnel (không mở cổng, không cần IP tĩnh)

```
cloudflared tunnel --url http://localhost:8787
```

Lệnh in ra một địa chỉ dạng `https://abc-xyz.trycloudflare.com`. Dán địa chỉ đó vào
`docs/config.js`. Miễn phí, không cần mở cổng router, không lộ IP nhà.

Địa chỉ tạm này đổi mỗi lần chạy. Muốn cố định thì tạo tunnel có tên trong tài khoản
Cloudflare và gán một tên miền con.

### Cách 2 — mở cổng router + DDNS

Mở cổng 8787 trên router, trỏ về máy chạy server. Dùng một dịch vụ DDNS (No-IP,
DuckDNS) để có tên miền trỏ về IP nhà. Địa chỉ điền vào `config.js`:

```js
window.HCUNG_API = 'http://ten-mien-ddns-cua-ban:8787';
```

Lưu ý: dùng `http://` trên một trang `https://` sẽ bị trình duyệt chặn (mixed content).
Cần HTTPS thì phải có chứng chỉ, tức là quay lại cách 1 hoặc dùng một reverse proxy có
HTTPS.

### Cách 3 — chỉ dùng trong mạng nhà

Không cần địa chỉ công khai. Mở thẳng `http://192.168.x.y:8787` từ máy khác trong nhà.
Trang trên GitHub sẽ không dùng được, nhưng bản chạy từ server thì đầy đủ.

---

## 4. Khi tắt server

Đây là hành vi đã thiết kế, không phải lỗi:

| Trạng thái | Người xem thấy gì |
|---|---|
| Server chạy | Web đầy đủ |
| Server tắt | Màn hình "Server đang tắt", tự thử lại mỗi 20 giây |
| Bảo trì bật trong admin | Màn hình với tiêu đề và nội dung bạn viết |

Khác biệt giữa hai trường hợp cuối: tắt server là **mất kết nối** nên trang không biết
bạn muốn nói gì; bật bảo trì là **server còn sống** nên nó đọc được nội dung bạn đặt
trong Quản trị → Hệ thống.

Muốn web công khai hiện đúng thông báo của mình thay vì "Server đang tắt": giữ server
chạy và bật chế độ bảo trì.

---

## 5. Cập nhật trang trên GitHub sau khi sửa giao diện

```
python study-and-docs/build_pages.py
git add docs
git commit -m "update pages"
git push
```

`build_pages.py` chép `web/` sang `docs/`, thêm `config.js` và giữ nguyên địa chỉ server
bạn đã điền — nhưng nếu bạn sửa `config.js` trực tiếp trên GitHub thì lần build sau sẽ ghi
đè. Sửa trong `build_pages.py` (biến `CONFIG`) rồi build lại thì bền hơn.

---

## 6. Sao lưu

Toàn bộ dữ liệu người dùng nằm trong một tệp:

```
data/exam.db
```

Chép tệp đó là sao lưu xong. Muốn chuyển sang máy khác: chép cả thư mục, gồm
`exam-server.exe`, `data/`, `web/`, `secrets.txt`.

`secrets.txt` chứa khoá Gemini. **Không** đưa tệp này lên GitHub — nó đã nằm trong
`.gitignore`.
