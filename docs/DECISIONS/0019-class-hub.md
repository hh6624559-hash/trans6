# ADR 0019 — Trung tâm lớp: thông báo, hộp thư gia đình, lớp của học viên

- **Bối cảnh**: chưa có liên lạc giáo viên ↔ phụ huynh, phụ huynh không thấy bài/điểm, học viên không có chỗ riêng cho «lớp».
- **Quyết định**: (1) thông báo lớp một chiều do giáo viên đăng; (2) hộp thư theo luồng (lớp, học viên) giữa giáo viên và các giám hộ ACTIVE của học viên — **học viên không tham gia** (an toàn trẻ em); giám hộ tắt `messaging_enabled` thì không nhận/gửi; (3) tab `/classes` cho học viên; (4) `/guardian/children/:id/classwork` hiển thị bài, hạn, điểm cao nhất, ghi `data_access_log`; (5) bảng điều khiển giáo viên gom dữ liệu 1 lần gọi; nhân bài sang nhiều lớp; đặt lại PIN cả lớp.
- **Dữ liệu**: migration 015 (`class_announcements`, `family_messages`, `family_reads`); `family_messages.body` là PII mức cao, được xuất/ẩn danh khi xoá tài khoản.
- **Hạn chế**: tin nhắn tự do giữa người lớn — chưa có kiểm duyệt tự động/báo cáo riêng; chỉ giới hạn tần suất (60/giờ). Chưa có thông báo đẩy/email.
- **Hiệu năng**: danh sách lớp gom theo lô (5 truy vấn cho cả lớp thay vì ~6/học viên); băm PIN song song. Thêm 200 học viên bị giới hạn bởi scrypt (CPU), ~40ms/PIN trên máy 2 lõi.
