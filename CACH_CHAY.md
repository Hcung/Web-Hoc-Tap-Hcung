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
không cần: mọi câu hỏi nằm trong `docs/data/*.js`, việc chấm điểm chạy trong trình duyệt,
điểm lưu trong `localStorage`.

Máy ở nhà chỉ làm bốn việc mà trình duyệt không làm được: nhận góp ý, bật bảo trì, xuất dữ
liệu, chạy kiểm tra.

**Hệ quả quan trọng:** tắt máy ở nhà thì học sinh **không** bị ảnh hưởng.

---

## 0. Gõ lệnh trong PowerShell

PowerShell không chạy tệp ở thư mục hiện tại nếu thiếu `.\`. Đó là lý do `run.bat` báo
"not recognized".

```
.\run.bat          hoặc   .\run.ps1
.\run.bat push     hoặc   .\run.ps1 push
.\run.bat export   hoặc   .\run.ps1 export
.\run.bat check    hoặc   .\run.ps1 check
```

Hoặc nhấp đúp `run.bat` trong Explorer — cách này luôn chạy được.

Nếu Windows chặn script `.ps1`:

```
powershell -ExecutionPolicy Bypass -File .\run.ps1
```

Cần **Node 22 trở lên**. Không cần `npm install`, không cần Rust, không cần database.

---

## 1. Chạy trên máy

```
.\run.bat
```

Mở http://localhost:8787 để xem web, http://localhost:8787/admin để quản lý.

---

## 2. Đưa web lên GitHub

### Lần đầu

Trên GitHub: **Settings → Pages → Source: Deploy from a branch → Branch `main`, folder
`/docs` → Save**. Sau khoảng một phút:

```
https://hcung.github.io/Web-Hoc-Tap-Hcung/
```

### Các lần sau

```
.\run.bat push
```

Chỉ `docs/` được đẩy. `admin/`, `server.js`, `admin-data/` nằm lại trên máy.

---

## 3. Tunnel — để bản công khai hiện thông báo và nhận góp ý

Mặc định bản trên GitHub chạy hoàn toàn tĩnh. Muốn nó hiện thông báo, hiện màn hình bảo
trì, hoặc nhận góp ý của học sinh, phải cho nó biết máy ở nhà đang ở đâu.

### Bật tunnel

Mở một cửa sổ PowerShell **riêng** (để nó chạy nền):

```
cloudflared tunnel --url http://localhost:8787
```

Nó in ra một địa chỉ:

```
https://frame-attend-fell-medical.trycloudflare.com
```

### Dán địa chỉ vào admin

Mở http://localhost:8787/admin → tab **Nội dung** → ô **Địa chỉ tunnel** → dán → **Lưu**.

Bấm Lưu là ghi thẳng vào `docs/config.js`. Rồi:

```
.\run.bat push
```

Sau khoảng một phút, trang trên GitHub bắt đầu hiện thông báo và nhận góp ý.

> Địa chỉ tunnel **đổi mỗi lần khởi động lại** `cloudflared`. Đó là bản chất của quick
> tunnel miễn phí, không phải lỗi. Mỗi lần đổi thì vào admin dán lại và push.

### Muốn địa chỉ cố định

Tạo named tunnel trong tài khoản Cloudflare, gán một tên miền con. Khi đó địa chỉ không
đổi và không phải dán lại.

---

## 4. Ba trạng thái của web công khai

| Tình huống | Học sinh thấy |
|---|---|
| Không có tunnel, hoặc tunnel tắt | web đầy đủ — học, làm đề, có điểm, có bảng vinh danh |
| Có tunnel | thêm dải thông báo và nhận được góp ý |
| Bảo trì bật trong admin | màn hình bảo trì với đúng nội dung mình viết |

Khác biệt cần nhớ: **bảo trì là do mình chủ động bật**. Tắt máy hay tắt tunnel không làm
web hỏng — chỉ mất phần thông báo và góp ý.

---

## 5. An toàn khi mở tunnel

Tunnel là một địa chỉ **công khai**. Ai biết địa chỉ đều vào được. Server được cấu hình cho
đúng tình huống đó:

| Đường dẫn | Qua tunnel | Từ máy này |
|---|---|---|
| `/` — web học tập | ✅ mở | ✅ |
| `/api/status` — thông báo, bảo trì | ✅ mở | ✅ |
| `/api/feedback` — nhận góp ý | ✅ mở | ✅ |
| `/admin` — bảng quản trị | ❌ **404** | ✅ |
| `/api/admin/*` — đọc góp ý, đổi cấu hình | ❌ **404** | ✅ |

Bảng quản trị nhận diện bằng header `Host`. cloudflared đổi `Host` thành tên miền tunnel,
nên một request đi qua tunnel không thể giả làm `localhost`. Đã kiểm bằng 25 ca test.

Chỉ khi thật cần mở admin qua tunnel (ví dụ quản lý từ máy khác trong nhà), đặt biến môi
trường:

```
set EXAM_ADMIN_PUBLIC=1
node server.js
```

Khi bật, dòng khởi động hiện cảnh báo đỏ. **Đừng bật khi tunnel đang công khai.**

### CORS

Trang ở `hcung.github.io` gọi API ở `*.trycloudflare.com`. Hai tên miền khác nhau nên
trình duyệt chặn mặc định. Server trả lời CORS cho đúng origin của web, và không cấp quyền
cho origin lạ. Nếu đổi tên miền web, thêm vào:

```
set EXAM_ALLOW_ORIGINS=https://ten-mien-moi.example
```

---

## 6. Góp ý của học sinh

Học sinh gửi từ tab **Góp ý**. Hai đường:

| Tình huống | Chuyện gì xảy ra |
|---|---|
| Tunnel đang bật | gửi thẳng, lưu vào `admin-data/feedback/` |
| Tunnel tắt, hoặc chưa đặt địa chỉ | lưu vào máy học sinh; em ấy bấm "Sao chép nội dung" và gửi qua Zalo |

Không có bước nào giả vờ đã gửi. Màn hình nói rõ là chưa tới được.

Đọc góp ý: admin → tab **Góp ý**. Ảnh hiện thẳng, bấm vào mở bản đầy đủ.

Mỗi báo cáo gồm một tệp `.json` và các ảnh cùng tiền tố. Chép cả cặp ra ngoài là gửi được
cho người khác, không cần mở gì.

---

## 7. Cập nhật giao diện

1. Sửa tệp trong `docs/`
2. `.\run.bat` để xem thử
3. `.\run.bat push` để đẩy lên GitHub

Không có bước build.

---

## 8. Cập nhật dữ liệu

Sửa `data/*.json`, rồi:

```
.\run.bat export
```

Sinh lại `docs/data/*.js`. Sau đó `.\run.bat push`. Hoặc bấm **Xuất lại** trong admin → tab
**Dữ liệu**.

---

## 9. Sao lưu

| Đường dẫn | Chứa gì |
|---|---|
| `admin-data/feedback/` | góp ý của học sinh |
| `admin-state.json` | thông báo và trạng thái bảo trì |
| `data/*.json` | nguồn câu hỏi, đề, từ vựng |

Điểm của học sinh **không** nằm trên máy này — nó ở `localStorage` trên máy từng em. Đó là
cái giá của việc không có tài khoản: không thu thập dữ liệu, nhưng cũng không sao lưu hộ
được. Xoá dữ liệu trình duyệt là mất điểm.

---

## 10. Chuyển sang máy khác

Chép nguyên thư mục `exam-server/`, gồm `server.js`, `docs/`, `admin/`, `data/`. Chạy
`.\run.bat`. Không cần cài lại gì.

`secrets.txt` chứa khoá Gemini — không đưa lên GitHub, nó đã nằm trong `.gitignore`.
