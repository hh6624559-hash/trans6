# STATE — TRS6 NEXT-GEN, đối chiếu Master Prompt v29 (cập nhật 2026-10-29)

## Đã có và đã kiểm chứng
- **Backend** (Node thuần + SQLite): ma trận phân quyền default-deny, phiên/CSRF, MFA, idempotency, rate limit, outbox, audit chuỗi băm,
  trigger DB cho máy trạng thái/append-only. `npm test`: **122/122 pass** (auth, FSRS, đánh giá, xã hội theo tuổi, riêng tư, i18n, thiết kế/tương phản,
  đấu trường, phòng học, AI, bootstrap/origin).
- **Giao diện v28** (tokens, thẻ giấy, sticker, mascot 6 trạng thái, tabbar/sidenav, kệ sách, PWA có toast “Cập nhật”): 28 cặp tương phản đạt; kiểm bằng Chromium.
- **Đấu trường (§8)**: máy trạng thái do máy chủ điều khiển, điểm thuần, ngắt kết nối 15s/bỏ cuộc 60s, tái lập theo seed, luật tuổi/lớp/giám hộ; E2E trình duyệt đạt.
- **Phòng học (§7)**: MediaProvider (P2P + Fake), phòng chờ, mời có mã băm/hết hạn, cam/mic mặc định tắt, chat soạn sẵn cho trẻ, báo cáo, dọn phòng ma; E2E đạt.
- **AI (§9)**: gateway fallback + breaker + retry, đầu ra có cấu trúc (sửa 1 lần), cache, ngân sách, BYOK mã hoá cột (step-up, chỉ lộ 4 ký tự cuối),
  khử định danh + lọc prompt-injection; AI chỉ tạo **nháp**, kiểm đáp án bằng model khác; gia sư bị chặn khi đang thi/đấu. **TẮT mặc định.**
- **Nhập từ vựng**: giáo viên dán/tải CSV-TSV (copy từ Excel), xem trước, nhập vào bộ từ của tổ chức (cô lập tenant), dùng được để giao bài và ra đề. E2E trình duyệt `e2e/vocab_ai_e2e.py` đạt với AI giả.
- **Soạn câu hỏi 2 chế độ** (Ngân hàng câu hỏi): ✍️ tự nhập, hoặc 🤖 AI ra đề theo yêu cầu tự do của giáo viên (vd «5 câu hiện tại hoàn thành, B1») — nháp, kiểm đáp án bằng model khác; E2E `e2e/ai_request_e2e.py` đạt với AI giả.
- **Học sinh & phụ huynh tự soạn đề luyện tập** (2 cách: tự nhập / AI ra đề theo yêu cầu): học sinh soạn cho mình (menu «Tự soạn đề»), phụ huynh soạn cho con (nút «Soạn đề cho con», kể cả con <13). AI hiện bản xem trước, người dùng xem lại/xóa câu rồi mới tạo; bài là luyện tập, không tính điểm chính thức; audit ghi người soạn. Học sinh <13 không tự gọi AI; 13–17 cần phụ huynh bấm «Cho phép gia sư AI». Chủ tổ chức (phụ huynh/học sinh người lớn) bật AI và nhập khoá ở «Cài đặt AI». E2E `e2e/practice_e2e.py` đạt (AI giả).
- **AI ra đề bằng Gemini**: sinh bằng `gemini-3.8-flash`, kiểm đáp án bằng `gemini-3.8-flash-lite` (model khác); chỉ tạo NHÁP; giáo viên xem đáp án ✓ rồi duyệt. Trang `Trợ lý AI`: bật AI, nhập khoá (step-up), hạn mức. Luồng kiểm bằng adapter Gemini giả trong test.
- **AI tự xuất bản (ADR-0018)**: câu qua kiểm đáp án bằng model thứ hai được xuất bản luôn (`AI_AUTO_PUBLISH=false` để quay lại duyệt tay); ngân sách ×10 (200M token, 30000 lượt/ngày); lô 40 câu, 50 luồng (`AI_JOB_WORKERS`, tối đa 100).
- **5 nhà AI**: OpenAI, Claude, Gemini, Grok (xAI), DeepSeek (adapter tương thích OpenAI, UNVERIFIED_API). Đợt ra đề chia lô đều cho mọi nhà có khóa, chạy đồng thời; kiểm đáp án ưu tiên nhà khác nhà đã viết. Biến: `XAI_API_KEY`, `DEEPSEEK_API_KEY`, `AI_MODEL_XAI` (mặc định grok-3-mini), `AI_MODEL_DEEPSEEK` (deepseek-chat). Migration 014.
- Nhiều nhà AI: ra ít câu cũng chia đều chạy song song; «Kiểm tra kết nối AI» thử RIÊNG từng nhà (lộ nhà nào hỏng/sai khoá); tiến độ đợt ra đề hiện ✓/✗ theo từng nhà.
- AI hết tiền/sai khoá (429 no credits, invalid key): không retry, tạm khoá nhà đó 15 phút, việc chuyển sang nhà còn lại.
- v29: máy chủ không khoá mic theo pha; cờ `strictRoom` tuỳ chọn, giao diện báo trước khi vào trận.

- **Rà soát S6–S9 (2026-10-29)**: S6 AI ✔, S7 Đấu Trường ✔, S8 đánh giá/dựng đề/item analysis ✔, S9 sổ cái/streak đóng băng/nhiệm vụ/sổ nhãn dán/cửa hàng ✔. Bổ sung: job **đối soát sổ cái hằng ngày** (balance = SUM(delta), lệch thì audit + log, không tự sửa) và API **`GET /me/mistakes`** (Nhật ký lỗi F4: từ sai nhiều nhất).

- **Trung tâm lớp (ADR-0019)**: thông báo lớp (1 hoặc nhiều lớp), hộp thư giáo viên↔giám hộ (học viên không tham gia; broadcast cả lớp), tab «Lớp của tôi» cho học viên, trang bài/điểm của con cho giám hộ, bảng điều khiển giáo viên (`GET /teacher/overview`), nhân bài giao sang lớp khác, đặt lại PIN cả lớp, thêm tới 200 học viên/lượt, danh sách lớp gom theo lô. Migration 015. E2E `e2e/hub_e2e.py`.

## Chưa làm / chưa kiểm
- Học sinh/phụ huynh chưa có nhập danh sách từ vựng riêng (chỉ giáo viên); chưa có bài luyện tập dạng điền từ/ghép cặp do người dùng tự soạn (chỉ trắc nghiệm). (không tuyên bố hoàn tất)
- **Gemini chưa gọi thật lần nào** (sandbox chặn mạng); tên model `gemini-3.8-flash*` và định dạng request có thể cần chỉnh khi chạy thật (đặt `AI_MODEL_GEMINI`, `AI_MODEL_GEMINI_VERIFY`).
- **Adapter openai/anthropic/gemini là UNVERIFIED_API**: chỉ có contract-test bằng fixture, chưa gọi thật (sandbox chặn mạng). Eval AI: NOT CALIBRATED.
- **P2P mesh không phải SFU**: phòng ≥ ~12 người cần LiveKit (ADR-0012); quyền media chỉ do client thực thi.
- Đồng bộ thời gian thực bằng polling `seq`, không WebSocket/SSE (ADR-0011).
- Đấu trường chưa có: phòng media liên kết, chế độ đội, vòng nói, Elo; chính tả dạng chữ (chưa nghe). Chưa tạm dừng khi người lớn được phép rời phòng. Chưa test chuyển host; chưa test teen xem video ngang hàng (cờ `rooms.peer_minors` tắt).
- FSRS chưa đối chiếu vector tham chiếu; mascot là bản tạm; font không tải được nên dùng `local()`; chưa kiểm Safari/Firefox/thiết bị thật; chưa kiểm axe.
- PostgreSQL + RLS, chat thời gian thực nhóm, bản tin tuần, push: hoãn. Cần rà soát pháp lý/DPIA trước khi mở công khai (`docs/runbooks/child-safety.md`).
- Phòng học (S5+): **bảng trắng** (bút/bút dạ/tẩy, 6 màu, nhiều trang ≤20, hoàn tác, xuất PNG, GV cấp quyền vẽ từng em; không có gõ chữ tự do) và **chia sẻ màn hình** kiểu Meet (chỉ người lớn có thẩm quyền, 1 người/lần, luồng thứ ba trong mesh P2P). Migration 010, test `roomshare.test.js`, E2E `share_e2e.py`. Chưa có: nền ảnh/PDF slide, bảng nhiều người vẽ đồng thời >12, chia sẻ âm thanh hệ thống.
- Ra đề AI hàng loạt tới 1000 câu: chạy nền trong tiến trình máy chủ (`ai_jobs`), tiến độ + nút Dừng; mất khi khởi động lại; Gemini gói miễn phí giới hạn lượt/phút nên có thể mất hàng giờ.

## Việc tiếp theo gợi ý
1. Chạy thử với khoá AI thật ở môi trường có mạng, rồi hiệu chỉnh eval. 2. Gắn LiveKit nếu cần phòng lớn. 3. Rà soát pháp lý. 4. Duyệt ảnh giao diện.

## Cập nhật: xóa hàng loạt + ra đề theo từ (migration 016)
- Ngân hàng câu hỏi: tích từng câu / cả trang / «tất cả N câu khớp bộ lọc», lọc trạng thái·nguồn·CEFR·loại, phân trang 50. `POST /teacher/questions/bulk-delete` ({ids} hoặc {filter}): nháp/duyệt → xóa hẳn, đã xuất bản → gỡ (retired, phiên bản bất biến), retired mặc định ẩn.
- «Ra đề bằng AI» theo từ: hiện ĐỦ mọi từ (có ô tìm, chọn tất cả/bỏ chọn), số câu/từ (1–5), CEFR, độ khó, yêu cầu riêng. `POST /teacher/ai/vocab-jobs` chạy nền tối đa 4 vòng, chỉ sinh bù từ còn thiếu; mỗi câu phải mang `word` khớp từ đã tích (sai → `word_mismatch`). Kết quả `meta`: words/covered/missing/reasons; UI có nút «Chạy bù».
- Sửa: ai_jobs.kind phải là 'teacher'; fake provider hiểu prompt theo từ. Test: test/qbulk.test.js; E2E: e2e/vocab_ai_e2e.py. SW cache v23.
