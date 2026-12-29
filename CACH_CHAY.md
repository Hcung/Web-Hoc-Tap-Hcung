# Chạy web ở nhà, đăng trang lên GitHub

Mô hình gồm hai phần tách rời:

```
GitHub Pages                     Máy ở nhà
─────────────                    ──────────
docs/index.html                  server.js
docs/app.js       ← độc lập →    admin/
docs/data/*.js                   admin-data/feedback/
```

GitHub Pages phục vụ tệp tĩnh. Nó không chạy được chương trình, nhưng web học tập cũng
không cần chương trình: mọi câu hỏi nằm trong `docs/data/*.js`, việc chấm điểm chạy trong
trình duyệt, điểm lưu trong `localStorage`.

Máy ở nhà chỉ làm bốn việc mà trình duyệt không làm được: nhận góp ý, bật bảo trì, xuất dữ
liệu, chạy kiểm tra.

**Hệ quả quan trọng:** tắt máy ở nhà thì học sinh **không** bị ảnh hưởng.

---

## 1. Chạy trên máy

```
run.bat
```

Mở http://localhost:8787 để xem web, http://localhost:8787/admin để quản lý.

Không cần cài gì ngoài Node 22+.

---

## 2. Đưa web lên GitHub

### Lần đầu

Trên GitHub: **Settings → Pages → Source: Deploy from a branch → Branch `main`, folder
`/docs` → Save**.

Sau khoảng một phút, trang có địa chỉ:

```
https://hcung.github.io/Web-Hoc-Tap-Hcung/
```

### Các lần sau

```
run.bat push
```

Hoặc bằng tay: `git add docs && git commit -m "update" && git push`.

Chỉ thư mục `docs/` được đẩy. `admin/`, `server.js`, `admin-data/` nằm lại trên máy.

---

## 3. Thông báo và bảo trì trên bản công khai

Mặc định bản trên GitHub chạy hoàn toàn tĩnh: không gọi đi đâu, không cần máy ở nhà. Đó là
cấu hình đúng cho học sinh.

Muốn bản công khai hiện thông báo hoặc màn hình bảo trì do mình viết, phải cho nó biết địa
chỉ của máy ở nhà. Ba cách, chọn một:

### Cách 1 — Cloudflare Tunnel (không mở cổng, không cần IP tĩnh)

```
cloudflared tunnel --url http://localhost:8787
```

Lệnh in ra địa chỉ dạng `https://abc-xyz.trycloudflare.com`. Điền vào `docs/config.js`:

```js
window.HCUNG_ADMIN = 'https://abc-xyz.trycloudflare.com';
```

Địa chỉ tạm này đổi mỗi lần chạy. Muốn cố định thì tạo tunnel có tên trong tài khoản
Cloudflare và gán một tên miền con.

### Cách 2 — mở cổng router + DDNS

Mở cổng 8787 trên router, trỏ về máy chạy `server.js`. Dùng No-IP hoặc DuckDNS để có tên
miền trỏ về IP nhà.

Lưu ý: `http://` trên một trang `https://` sẽ bị trình duyệt chặn (mixed content). Cần
HTTPS thì phải có chứng chỉ — tức là quay lại cách 1.

### Cách 3 — không cần

Bỏ trống `docs/config.js`. Web chạy đầy đủ, chỉ không có thông báo và bảo trì. Học sinh
vẫn học, vẫn làm đề, vẫn có điểm và bảng vinh danh.

---

## 4. Ba trạng thái

| Tình huống | Học sinh thấy |
|---|---|
| Bình thường | web đầy đủ, **kể cả khi máy ở nhà tắt** |
| Bảo trì bật trong admin | màn hình bảo trì với đúng nội dung mình viết |
| `config.js` trống | không có dải thông báo, mọi thứ khác bình thường |

Khác biệt cần nhớ: bảo trì là do **mình chủ động bật** và nội dung do **mình viết**. Tắt máy
không làm web hỏng, vì web không phụ thuộc máy.

---

## 5. Góp ý của học sinh

Học sinh gửi từ tab **Góp ý**. Hai đường:

| Tình huống | Chuyện gì xảy ra |
|---|---|
| `config.js` có địa chỉ, máy chạy | gửi thẳng, lưu vào `admin-data/feedback/` |
| `config.js` trống, hoặc máy tắt | lưu vào máy học sinh; em ấy bấm "Sao chép nội dung" và gửi qua Zalo |

Không có bước nào giả vờ đã gửi. Màn hình nói rõ là chưa tới được.

Đọc góp ý: admin → tab **Góp ý**. Ảnh hiện thẳng, bấm vào mở bản đầy đủ. Muốn mở thư mục
thì vào tab **Công cụ** → "Mở thư mục góp ý".

Mỗi báo cáo gồm một tệp `.json` và các ảnh cùng tiền tố. Chép cả cặp ra ngoài là gửi được
cho người khác, không cần mở gì.

---

## 6. Cập nhật giao diện

1. Sửa tệp trong `exam-server/docs/`
2. `run.bat` để xem thử trên máy
3. `run.bat push` để đẩy lên GitHub

Không có bước build. Sửa tệp là thấy ngay sau khi tải lại trang.

---

## 7. Cập nhật dữ liệu

Sửa `exam-server/data/*.json`, rồi:

```
run.bat export
```

Lệnh này chạy `../study-and-docs/export_data_js.py`, sinh lại `docs/data/*.js`. Sau đó
`run.bat push`.

Hoặc bấm **Xuất lại** trong admin → tab **Dữ liệu**.

---

## 8. Sao lưu

Ba thứ cần giữ:

| Đường dẫn | Chứa gì |
|---|---|
| `admin-data/feedback/` | góp ý của học sinh |
| `admin-state.json` | thông báo và trạng thái bảo trì |
| `data/*.json` | nguồn câu hỏi, đề, từ vựng |

Điểm của học sinh **không** nằm trên máy này — nó ở `localStorage` trên máy từng em. Đó là
cái giá của việc không có tài khoản: không thu thập dữ liệu, nhưng cũng không sao lưu hộ
được. Xoá dữ liệu trình duyệt là mất điểm.

---

## 9. Chuyển sang máy khác

Chép nguyên thư mục `exam-server/`, gồm `server.js`, `docs/`, `admin/`, `data/`. Chạy
`run.bat`. Không cần cài lại gì.

`secrets.txt` chứa khoá Gemini — không đưa lên GitHub, nó đã nằm trong `.gitignore`.
