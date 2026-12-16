# Bản thiết kế hoàn chỉnh: Sổ Chi Tiêu & Lịch Âm-Dương (Mobile PWA)

## 1. Tổng quan & Phương án kỹ thuật
- **Phương án:** Zero-build PWA thuần (HTML5 + CSS3 + Vanilla JS ES Modules + Service Worker + LocalStorage).
- **Lý do:** Máy có Python 3.14, không cài Node.js; chạy local ngay bằng `python -m http.server`, deploy kéo-thả lên HTTPS miễn phí (Netlify Drop / GitHub Pages / Cloudflare Pages) để cài ra màn hình chính iPhone/Android; hoạt động 100% offline, riêng tư tuyệt đối.
- **Phạm vi:** Quản lý chi tiêu cá nhân, 1 số dư khả dụng duy nhất (không nhiều ví), tiếng Việt & VND, không đăng nhập/Cloud, không chia nhóm, không AI/OCR.

## 2. Kiến trúc 5 phân hệ & Liên kết Lịch – Chi tiêu
1. **Nhập nhanh 3 giây (`+` Bottom Sheet):** Chi tiêu / Thu nhập, hỗ trợ gõ tắt (`50k`, `1.5tr`), gợi ý nhanh, chọn danh mục 1 chạm, tùy chọn gắn với 1 sự kiện lễ/giỗ sắp tới.
2. **Tổng quan (`home`):** Số dư khả dụng (ẩn/hiện), Tổng tài sản (+ Hũ tiết kiệm), Thu/Chi tháng, thanh Ngân sách tổng, khối Nhắc nhở ưu tiên (Sự kiện lễ/giỗ sắp tới + dự trù tiền cần chuẩn bị + Định kỳ đến hạn + Nhắc ghi chép hằng ngày), danh sách giao dịch nhóm theo ngày Dương & Âm, tìm kiếm & lọc.
3. **Lịch Âm - Dương & Nhắc hẹn (`calendar`):**
   - Thuật toán Hồ Ngọc Đức chuẩn Việt Nam (UTC+7), năm Can Chi, tháng nhuận, xử lý ngày 30 tháng thiếu (29 ngày).
   - Ngày lễ Việt Nam Dương & Âm tích hợp sẵn (bật/tắt trong Cài đặt).
   - Lưới lịch tháng hiển thị ngày Dương, ngày Âm, chấm lễ/hẹn và tổng chi/thu mỗi ngày.
   - Chế độ `Sắp tới & Ghi chú` (60 ngày tới + quản lý ghi chú).
   - **4 liên kết Lịch ↔ Chi tiêu:**
     1. **Checklist Dự trù chi ngay trong sự kiện** (vd Giỗ ông nội: hoa quả ~300k, thịt nấu cỗ ~1.5tr...) + nút `[Ghi]` 1 chạm chuyển sang chi tiêu thực tế (tự gắn `eventId`, `eventOccurrenceKey`, `checklistItemId`, danh mục `Hiếu hỉ / Lễ Tết`).
     2. **Lịch sử "Năm ngoái dịp này đã chi gì?"** tự động theo từng năm của sự kiện lặp hằng năm, reset checklist về chưa tích cho năm mới.
     3. **Cảnh báo dự trù dòng tiền sắp tới** ở Tổng quan & nút **"Tạo hũ tiết kiệm cho dịp này"** (tự điền mục tiêu = tổng dự trù, hạn đích = ngày diễn ra sự kiện).
     4. **Thống kê "Chi theo Dịp Lễ / Giỗ trong năm"** trong màn hình Báo cáo.
   - Hỗ trợ tải file `.ics` để thêm nhắc hẹn vào lịch hệ thống điện thoại.
4. **Báo cáo & Biểu đồ (`reports`):** Kỳ Tháng / Tuần / Năm, so sánh % với kỳ trước, biểu đồ tròn Donut (SVG, chạm lọc giao dịch), biểu đồ cột Thu/Chi (SVG), góc thống kê Chi theo Dịp Lễ/Giỗ.
5. **Kế hoạch (`plan`):**
   - **Ngân sách:** Tổng tháng + từng danh mục, cảnh báo 80% / 100%.
   - **Định kỳ & Nhắc ghi chép:** Lặp Hằng tháng / Hằng tuần / Hằng năm, chế độ Tự động hoặc Nhắc xác nhận (chống ghi trùng kỳ), cài giờ nhắc ghi chép hằng ngày.
   - **Sổ Vay / Nợ & Hũ Tiết Kiệm:** Cho vay / Đi vay (hạn trả hiện lên Lịch, trả từng phần / tất toán); Hũ tiết kiệm (nạp / rút, % hoàn thành, gợi ý tiết kiệm mỗi tháng). Giao dịch liên kết gắn danh mục hệ thống `Vay / Nợ` / `Tiết kiệm` và `excludeFromBudget: true` (cập nhật Số dư khả dụng nhưng không tính vào Ngân sách tiêu dùng; xóa nguồn tự xóa giao dịch liên kết).

## 3. Lưu trữ, Xuất file & Dữ liệu mẫu
- `localStorage` khóa `so_chi_tieu_data_v1` (`schemaVersion: 1`).
- Xuất CSV chuẩn **UTF-8 BOM (`\uFEFF`)** mở chuẩn tiếng Việt trong Excel (gồm Ngày Dương & Ngày Âm).
- Sao lưu / Khôi phục JSON có kiểm tra hợp lệ và xác nhận.
- Khởi chạy lần đầu **trống sạch**; trong Cài đặt có nút **Nạp dữ liệu mẫu** (tạo dữ liệu neo theo tháng hiện tại, gồm cả giỗ năm ngoái & năm nay để thử tính năng đối chiếu) và nút **Xóa toàn bộ dữ liệu (Reset)**.
