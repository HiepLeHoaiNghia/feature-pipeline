# Nhịp Cập Nhật Rule & Knowledge Base (Rule Changelog)

> Tài liệu này ghi nhận cách duy trì **Knowledge Base, Memory và Rule** trong quá trình vận hành workflow AI hàng ngày (đáp ứng tiêu chí **A2 · Level 4**).

---

## 1. Quy ước nhịp cập nhật (Ai · Khi nào · Theo tín hiệu gì)

| Yếu tố | Quy ước vận hành thực tế |
|---|---|
| **Ai cập nhật** | Developer trực tiếp vận hành workflow (và cập nhật chung khi đồng nghiệp dùng lại phản hồi lỗi). |
| **Khi nào cập nhật** | **Ngay sau khi đóng PR/ticket** phát sinh bài học mới (cập nhật Living Doc `feature.md` & rule), và rà soát gọn mỗi cuối tuần khi đóng gói bản share cho team. |
| **Tín hiệu kích hoạt (Triggers)** | (1) AI bỏ sót edge-case hoặc báo lỗi giả (**false-positive**) khi review PR;<br>(2) Tài liệu `feature.md` lệch so với code thật khi chạy `doc-audit` (`git log <sha>..HEAD`);<br>(3) Đồng nghiệp chạy lại skill trên máy khác bị vướng dependency hoặc bước thừa. |

---

## 2. Lịch sử sửa & loại bỏ rule sai / kém hiệu quả

| Thời điểm | Vấn đề / Tín hiệu phát hiện | Rule cũ (Sai / Bất cập) | Rule mới đã sửa / loại bỏ | Kết quả đo được |
|---|---|---|---|---|
| **11/2026 (W2)** | Khi PR chỉ sửa Backend API, agent vẫn chạy checklist kiểm tra giao diện Frontend gây tốn token và sinh cảnh báo nhiễu. | Chạy cứng toàn bộ checklist FE + BE cho mọi PR. | Thêm **nhánh điều kiện theo loại file thay đổi** trong `layered-review`: chỉ kích hoạt bộ kiểm tra FE khi diff chạm file UI; bỏ qua khi chỉ sửa BE/docs. | Giảm ~40% thời gian review và loại bỏ hoàn toàn cảnh báo giả về UI trên PR backend. |
| **11/2026 (W3)** | Đồng nghiệp (và PM chạy trên Claude Desktop) không cài sẵn `CodeGraph` MCP khiến bước quét mã nguồn bị dừng lỗi. | Bắt buộc phải có `CodeGraph` để chạy bước phản biện và blast-radius. | **Xóa ràng buộc cứng CodeGraph**, bổ sung 2 tầng tự động: Tier A (`CodeGraph` nếu có) → Tier B (tự fallback sang `Grep`/`Read`, hoặc xuất danh sách câu hỏi kỹ thuật nếu chạy không có repo). | 100% gói skill chạy lại được trên máy đồng nghiệp mới mà không cần cài thêm hạ tầng. |
| **11/2026 (W3)** | Viết tài liệu kỹ thuật từ trí nhớ hoặc đọc doc cũ dẫn đến ghi nhầm hành vi đã thay đổi trong code (đặc biệt với logic tiền tệ, timezone, retention). | Cho phép tóm tắt trực tiếp từ doc cũ hoặc mô tả ticket. | Bắt buộc **Claim Discipline** trong `plan-and-living-doc`: mọi khẳng định phải gắn `file:line` + nhãn `verified`/`inferred`; áp dụng quy tắc đối chiếu nguồn thứ 2 cho logic tiền/quyền/xóa dữ liệu và gắn dấu `Verified against code as of: <sha>@<date>`. | Loại bỏ tình trạng doc "chết"; kiểm tra độ lệch tài liệu chỉ tốn 1 lệnh `git log`. |
| **11/2026 (W4)** | Các sửa lỗi nhỏ (1 dòng / đổi text) vẫn bị chạy đủ quy trình lập `plan.md` gây rườm rà, lãng phí thời gian. | Mọi task đều phải tạo file plan và chờ duyệt. | Thêm **Scope Gate** ở đầu `plan-and-living-doc`: tự động bỏ qua bước lập plan với lỗi nhỏ 1 dòng/typo, chỉ chạy đầy đủ với task chạm nhiều file hoặc đổi nghiệp vụ. | Rút ngắn thời gian xử lý hotfix nhỏ mà vẫn giữ chặt kỷ luật với tính năng lớn. |
| **12/2026 (W1)** | Dogfood thực tế toàn bộ `feature-pipeline` (Order & Coupon) và chạy lẻ `ticket-source-loop` phát hiện: mâu thuẫn ranh giới commit giữa Step 7–8 và Step 9, thiếu trần vòng review-fix, thiếu auto-detect `package.json` không lockfile, và cảnh báo `core.hooksPath` bị bỏ qua. | Chưa phân tách commit cục bộ vs `push`/PR; không có `max_review_rounds`; chỉ dò lockfile cho Node test. | Làm rõ chế độ `--head WORKING_TREE` vs local commit trên feature branch, thêm trần `max_review_rounds: 2`, hỗ trợ `package.json` (`scripts.test`/`node --test`), cảnh báo `core.hooksPath` trong `guard install`. | Toàn bộ 9 bước chạy thông suốt (bắt được 5 lỗi sai số tiền thật qua Step 6–7), 17/17 test + 4/4 review + `doc-check` + `guard check` đều `PASS`. |
