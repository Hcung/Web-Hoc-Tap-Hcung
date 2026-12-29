# docs/ — bản tĩnh cho GitHub Pages

Thư mục này chỉ chứa HTML, CSS, JS. Nó **không** chạy được logic nào: mọi câu hỏi, chấm
điểm, xếp hạng đều gọi về server Rust chạy ở máy nhà.

## Khi nào dùng

Bật GitHub Pages trỏ vào thư mục này (Settings → Pages → Branch `main`, folder `/docs`).
Trang sẽ mở được, nhưng chỉ hoạt động khi server ở nhà đang chạy và `config.js` trỏ đúng
địa chỉ của nó.

## Cấu hình địa chỉ server

Mở `config.js`, sửa một dòng:

```js
window.HCUNG_API = 'https://dia-chi-server-cua-ban';
```

Để trống thì trang gọi API cùng tên miền — chỉ đúng khi bạn mở web từ chính server.

## Khi server tắt

Trang hiện màn hình bảo trì kèm nội dung bạn đặt trong **Quản trị → Hệ thống**. Đó là lý
do tồn tại của chế độ bảo trì: web công khai vẫn mở, nhưng nói rõ là đang đóng.

## Không sửa tay

Thư mục này được sinh từ `web/` bằng `study-and-docs/build_pages.py`. Sửa ở đây sẽ bị ghi
đè ở lần build sau.
