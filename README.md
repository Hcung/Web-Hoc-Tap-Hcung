# Hcung · Web học tập THPT

`docs/` là ứng dụng tĩnh cho học sinh, dùng được trên GitHub Pages. `server.js` phục vụ bản này và bảng quản trị của giáo viên tại `/admin/`. Tài khoản trực tuyến, phê duyệt, điểm chung và bảng lớp dùng **dịch vụ tài khoản riêng** đặt trong `docs/config.js`; chúng không nằm trong máy chủ tĩnh.

## Chạy và kiểm tra

Node.js 22 trở lên. Không cần cài phụ thuộc để chạy, build hay kiểm thử Node.

```powershell
npm.cmd start          # http://127.0.0.1:8787/ và /admin/
npm.cmd run check      # kiểm mã, liên kết, chỉ mục và các test trong test/
npm.cmd run vocab      # kiểm tra nguồn và xuất lại riêng bộ từ vựng
npm.cmd run build      # tạo dist/site/ chỉ gồm tài nguyên web công khai
npm.cmd run export     # xuất thử từ JSON gốc vào dist/from-source/data/
```

Trên Windows cũng có `./run.bat` và `./run.ps1` với các lệnh con `check`, `build`, `export`. Thư mục build và dữ liệu vận hành được bỏ qua trong Git. Build không tự đẩy lên GitHub.

`npm.cmd run test:ui` build lại rồi dùng Playwright chạy bài kiểm thử ngoại tuyến trên WebKit và Chromium. Cần `playwright-core` cùng các browser tương ứng; dự án đọc bản cục bộ, biến `PLAYWRIGHT_CORE` trỏ đến `index.mjs` hoặc bản toàn cục Windows. Ảnh chụp vào `.playwright-mcp/integration/` hoặc `UI_REPORT_DIR`. Mỗi cấu hình có ngữ cảnh trình duyệt riêng và đăng ký tài khoản cục bộ mới qua giao diện, không ghi điểm lên lớp.

## Dành cho học sinh

- **Học:** HK1, HK2, Tổng hợp 10–12 và Đề tốt nghiệp. Có thể tìm môn và chủ đề không cần gõ dấu. Số câu dùng để sinh đề không tính câu đánh dấu thiếu hình.
- **Ôn theo đợt:** mở Giữa kỳ 2 hoặc Cuối kỳ 2 từ trang học, sau đó chọn môn. Có cả hai đợt của HK1. Tài khoản lớp được duyệt có thể tải PDF, luyện một phần không tính điểm hoặc làm cả bộ có chấm điểm và lưu nháp. Thầy phát hành bộ mới tại [Học liệu](https://sh12-license-server.onrender.com/admin/#library); xem [hướng dẫn nhập tệp](https://github.com/Hcung/sh12-license-server/blob/main/docs/HOC_LIEU.md).
- **Chọn đề:** tìm không dấu theo tên, giáo viên hoặc chủ đề, lọc học kỳ và tình trạng làm bài. Hiển thị 12 đề mỗi trang, chỉ tải nội dung khi chọn đề.
- **Chữa bài:** xem ngay đáp án và một ý giải thích ngắn nếu nguồn có; mở chi tiết để xem nguyên câu, các lựa chọn và lời giải đầy đủ. Câu đúng/sai chỉ rõ từng ý sai hay bỏ trống. Không tự sinh lời giải khi nguồn không cung cấp.
- **Luyện tập:** chọn bài, ôn cả chương, xem lại câu sai, làm đề có sẵn hoặc tạo đề ngẫu nhiên. Một bản nháp gần nhất cho mỗi tài khoản trong trình duyệt, có thể tiếp tục, bỏ hoặc xác nhận thay thế. Kết quả lọc theo đúng, sai và chưa làm đủ. In A4 bằng hộp thoại của trình duyệt.
- **Đấu trường:** 10 câu trong 4 phút. Điểm tốc độ của lượt đấu và điểm tích luỹ là hai thang khác nhau.
- **Tiếng Anh:** tra từ Anh–Việt không dấu, lọc A2–C1 theo chủ đề và từ loại, nghe phát âm nếu máy có giọng tiếng Anh, lưu từ, ôn thẻ, kiểm tra từ và ngữ pháp. Trạng thái tự đánh giá thuộc hồ sơ trên máy và không tự cộng điểm thi đua.
- **Vinh danh:** lớp mình, toàn bộ học sinh và xếp hạng các lớp. Chọn lớp để xem thành viên, chọn người để xem thẻ công khai. Tìm tên/lớp giữ nguyên hạng gốc và hiển thị tổng con riêng. Nút Làm mới lấy lại số liệu.
- **Hồ sơ:** bấm *Xem hồ sơ* ở trang học hoặc trong menu tài khoản. Có hạng lớp và toàn bộ, điểm, số bài/đề, bài tốt nhất, tiến độ theo môn và hoạt động gần đây. Màu đại diện, giới thiệu và mục tiêu chỉ lưu trên trình duyệt theo tài khoản. Không đưa các trường riêng này vào hồ sơ công khai.

## Chuyển câu và làm lại

- Trong **Kiểm tra từ**, **Ngữ pháp**, bài học và đề, dùng **Câu trước** / **Câu sau**, hoặc phím ← / →. Dấu phẩy và dấu chấm cũng chuyển lùi / tới khi không nhập văn bản. Chọn số câu ở cột bên phải trên máy tính hoặc mở **Danh sách** trên điện thoại.
- **Làm lại câu này** chỉ xoá câu đang xem. Khi luyện, có thể làm lại các câu sai hoặc đặt lại cả lượt, không xoá điểm tích luỹ. Một câu đã được thưởng không được cộng lại vì xem lại hay làm lại.
- Mỗi nhóm từ vựng, ngữ pháp và chủ đề giữ vị trí, đáp án và phần gõ dở theo tài khoản trong tab. Đổi câu không thay thứ tự lựa chọn. Bảng số chia nhóm 20 câu để không phải cuộn qua hàng nghìn từ.
- Lúc thi, bảng số chỉ báo mức độ hoàn thành, không báo đúng/sai. Bản nháp đề nhớ câu đang xem. Sau khi nộp, **Làm lại đề** giữ đề và thứ tự đáp án cũ; **Đề khác** trở về danh sách.

## Đăng nhập

Đăng ký bằng tên 3–24 ký tự chữ thường không dấu, số hoặc gạch dưới; xác nhận mật khẩu, tên hiển thị 2–24 ký tự và lớp (ví dụ `12A1`). Khi trực tuyến, học sinh cần chờ thầy duyệt rồi mới đăng nhập được. Khi máy chủ không trả lời, **Thử lại** để kết nối với lớp, hoặc chủ động chọn tài khoản riêng trên máy. Điểm và bộ ôn của lớp không được gộp vào tài khoản riêng.

## Cách tính điểm

| Hoạt động | Quy tắc |
|---|---|
| Bài học | +0,20 cho lần trả lời đúng đầu tiên của mỗi môn và chủ đề |
| Làm đề | Điểm trên thang 10 sau điều chỉnh chia 10, một lần cho mỗi mã đề |
| Đấu trường | Điểm đúng trên thang 10 chia 10 mỗi lượt, không cộng điểm tốc độ vào tổng |
| Tiếng Anh | +0,05 cho mỗi mục đúng chưa thưởng, tối đa 2 điểm/ngày |
| Đăng nhập | Máy chủ tính cho tài khoản trực tuyến; trên máy thưởng 0,01–0,50 mỗi ngày |

Đạt 8,5/10 ở đề cơ bản để mở đề nâng cao **cùng môn**. Điểm sau điều chỉnh theo quy tắc giám sát hiện có mới được dùng để mở khoá. Làm lại đề đã nhận điểm có thể cải thiện điểm tốt nhất nhưng không trả thưởng lần nữa.

Tài khoản trực tuyến lấy điểm **đã xác nhận** từ API. Lịch sử máy và phần đang chờ không được cộng lần thứ hai. Mỗi lô gửi tối đa 40 sự kiện; khi mất mạng, hàng đợi được lưu theo dịch vụ và tên tài khoản. Các sự kiện cũ không có chủ sở hữu không tự gán cho tài khoản tiếp theo. Tài khoản trên máy dùng tổng trong hồ sơ tiến độ tương ứng, không trộn vào bảng trực tuyến.

Tổng cộng theo đơn vị 0,01 điểm. Thứ tự: điểm giảm dần, ít bài hơn, rồi tên theo tiếng Việt. API danh sách giới hạn 500 hạng; khi chạm ngưỡng, dùng thống kê lớp nếu đủ, nếu không ghi rõ tổng của phần hiển thị. Mất mạng thì hiển thị thời điểm của bản lưu cùng phạm vi nếu có. Danh sách rỗng hợp lệ không bị thay bằng bản cũ.

## Từ vựng và nguồn

Đây là **tuyển tập** dùng cho luyện tập, không phải toàn bộ các từ của từng bậc. Mỗi mục được đối chiếu theo **đầu từ + từ loại** với [CEFR-J Wordlist 1.5](https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/cefrj-vocabulary-profile-1.5.csv) (A2–B2, Yukio Tono, Tokyo University of Foreign Studies) hoặc [Octanove 1.0](https://github.com/openlanguageprofiles/olp-en-cefrj/blob/d4e45b75b38f27b30dfc5c44d8c571aec7e7092f/octanove-vocabulary-profile-c1c2-1.0.csv) (chỉ C1). Không dùng tần suất để đoán bậc. Nếu cùng cặp có nhiều mức khác nhau thì không đưa vào. Nguồn gán bậc theo từ loại chứ không đảm bảo cùng một bậc cho từng nghĩa riêng lẻ.

IPA Mỹ chọn từ [ipa-dict](https://github.com/open-dict-data/ipa-dict/blob/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_US.txt) dựa trên CMUdict. Nghĩa tiếng Việt, chủ đề, câu ví dụ và cấu trúc do dự án biên tập; liên kết Cambridge để tra thêm, không phải nguồn cho mọi lời dịch. `V` là động từ nguyên thể, `V-ing` là dạng thêm -ing. Xem [nguồn và giấy phép](docs/assets/vocabulary-sources.txt). Bộ từ chuyển soạn dùng CC BY-SA 4.0; giấy phép MIT của mã nguồn không thay thế điều khoản dữ liệu.

Chỉnh `data/vocab.json` rồi chạy `npm run vocab`. Bộ kiểm tra dùng hai CSV tham chiếu và trích đoạn IPA tại `data/lexicon/`, không cần truy cập mạng. `npm run build` sẽ dừng nếu bản dành cho học sinh không khớp bản đã đối chiếu.

## Dữ liệu và vận hành

Bản biên tập ở `docs/data/` có 1.008 câu luyện tập, 376 đề với 11.672 câu, 895 từ (289 A2, 331 B1, 174 B2, 101 C1) và 806 câu ngữ pháp khi kiểm tra lần này. Riêng `data/vocab.json` là nguồn mới của sổ từ. Các tệp khác ở `data/` là nguồn thô khác phiên bản. **Không chép đè bản biên tập bằng thư mục xuất thử** nếu chưa đối chiếu nhãn học kỳ, hình và các mục đã lọc.

Xem [Cách chạy và triển khai](CACH_CHAY.md). Giấy phép MIT.
