/*
  Hcung · Bảng đã bị làm phẳng trong dữ liệu nguồn

  ## Vấn đề

  Một số câu Vật lí có bảng số liệu, nhưng khi trích từ PDF, mỗi ô của bảng thành một
  dòng riêng. Câu `7751503e6a13d0a5` hiện ra như tám dòng rời:

      Loại nhiệt kế
      Thủy ngân
      Rượu
      ...

  Người học đọc được chữ nhưng không thấy quan hệ hàng–cột, nên không trả lời được.

  ## Cách sửa

  Với những câu đã dựng lại được **đầy đủ** từ chính đề bài, phần bảng đúng nằm ở đây.
  Tệp này nạp sau dữ liệu, và `mountFigure` trong `app.js` tra theo id trước khi vẽ, nên
  chạy lại `export_data_js.py` không xoá mất.

  Với câu mà dữ liệu mất hẳn một cột (không phải mất định dạng, mà mất số), ở đây ghi
  đúng chỗ thiếu. Không bịa số: một bảng sai còn tệ hơn một câu nói thật là thiếu.
*/
'use strict';

window.TABLE_FIX = {

  /* ── dựng lại đầy đủ ─────────────────────────────────────────────────────── */

  /* Nhiệt kế và thang đo. Đề: đo nhiệt độ bàn là (bàn ủi) thì dùng nhiệt kế nào?
     Bàn là chạy tới ~300°C, nên chỉ nhiệt kế kim loại (0–400) đo được. */
  '7751503e6a13d0a5':
    '<table class="fig-table"><thead><tr>' +
    '<th>Loại nhiệt kế</th><th>Thang nhiệt độ (°C)</th>' +
    '</tr></thead><tbody>' +
    '<tr><td>Thủy ngân</td><td>Từ –10 đến 110</td></tr>' +
    '<tr><td>Rượu</td><td>Từ –30 đến 60</td></tr>' +
    '<tr><td>Kim loại</td><td>Từ 0 đến 400</td></tr>' +
    '<tr><td>Y tế</td><td>Từ 34 đến 42</td></tr>' +
    '</tbody></table>',

  /* Nhiệt hoá hơi riêng. Bảng 1.4 SGK CTST — các giá trị đều có trong đề. */
  '634f46dad94eac0d':
    '<table class="fig-table"><caption>Bảng 1.4 — Nhiệt hóa hơi riêng của một số chất lỏng ' +
    'ở nhiệt độ sôi và áp suất tiêu chuẩn</caption><thead><tr>' +
    '<th>Chất lỏng</th><th>Nhiệt hóa hơi riêng (J/kg)</th>' +
    '</tr></thead><tbody>' +
    '<tr><td>Nước</td><td>2,3.10<sup>6</sup></td></tr>' +
    '<tr><td>Ammonia</td><td>1,4.10<sup>6</sup></td></tr>' +
    '<tr><td>Rượu</td><td>0,9.10<sup>6</sup></td></tr>' +
    '<tr><td>Ether</td><td>0,4.10<sup>6</sup></td></tr>' +
    '<tr><td>Thủy ngân</td><td>0,3.10<sup>6</sup></td></tr>' +
    '</tbody></table>',
};

/*
  Câu có bảng trong đề nhưng dữ liệu đã mất ô — nói thẳng chỗ mất.

  `missing` là mô tả ngắn hiện ngay dưới bảng còn lại, để người học biết vì sao câu này
  không trả lời được thay vì tưởng mình đọc sai.
*/
window.TABLE_NOTE = {
  /* Thời gian 0,0 → 7,5 phút có đủ 16 mốc; cột nhiệt độ mất sạch. */
  'cf0ede0e88699885': 'Bảng gốc còn cột thời gian nhưng mất toàn bộ cột nhiệt độ, nên không đọc được điểm nóng chảy.',

  /* Đầu bảng có ba cột (lần đo, nhiệt độ, thể tích); chỉ còn bốn số 30,0 / 32,0 / 34,1 / 36,0. */
  'ec3d1ee780bc0ef8': 'Bảng gốc có ba cột nhưng chỉ còn bốn giá trị, không đủ để dựng lại hàng–cột.',

  /* Ba cột: thời gian, số chỉ oát kế, số chỉ cân. Cột thời gian mất. */
  'fa67f897a9f4deac': 'Bảng gốc mất cột thời gian; còn số chỉ oát kế và số chỉ cân.',
};
