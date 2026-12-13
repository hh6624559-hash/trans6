# ADR 0018 — AI tự xuất bản câu đã qua kiểm đáp án

- **Bối cảnh**: chủ dự án muốn câu AI tạo ra thành đề thi luôn, không duyệt tay (ra hàng trăm câu).
- **Quyết định**: câu AI chỉ được xuất bản khi (1) định dạng hợp lệ, (2) model KHÁC model sinh trả lời độc lập ra cùng đáp án. Câu không đạt bị loại. `approved_by` = giáo viên yêu cầu (giữ ràng buộc DI-012), audit `ai.question_autopublish`. Chỉ áp dụng cho ngân hàng giáo viên; đề luyện tập của học sinh không đổi.
- **Công tắc**: `AI_AUTO_PUBLISH=false` quay về chế độ nháp + duyệt người.
- **Hệ quả/rủi ro**: hai model có thể cùng sai; giáo viên nên xem lại đề quan trọng. Câu đã xuất bản bất biến, chỉ có thể thu hồi (retire).
- **Tốc độ**: lô 40 câu, 100 luồng song song (`AI_JOB_WORKERS`, tối đa 200), kiểm đáp án 25 câu/lần gọi; ngân sách mặc định 200 triệu token, 30000 lượt/ngày.
