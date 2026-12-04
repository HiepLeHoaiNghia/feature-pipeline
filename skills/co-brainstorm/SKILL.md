---
name: co-brainstorm
description: >-
  Rapid 5-step thinking partner (Problem -> Validation -> Grounded Critique ->
  Minimal Scope Decision -> 1-Page Brief) for raw ideas, incoming tickets, or
  early requirements. Works for both Developers (with or without CodeGraph) and
  PMs (without a local code repo). Use when the user asks "co-brainstorm",
  "có nên làm cái này không", "tôi có ý tưởng này", or wants to clarify scope
  before writing a full spec or coding.
version: "1.1.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Co-Brainstorm — Cộng Sự Tư Duy Nhanh (5-Step Thinking Partner)

> **Triết lý cốt lõi:** Não người làm chủ khâu tư duy và quyết định; AI đóng vai trò cộng sự đồng hành bóc tách bản chất bài toán trong 2–3 phút trước khi viết spec dài hay bắt đầu code.

## Overview

Skill này hoạt động như một **phễu lọc đầu nguồn (Upstream Funnel)**, giúp PM và Dev tránh lao vào làm những tính năng chưa rõ bài toán hoặc phình phạm vi không kiểm soát.

- **Thời lượng:** Ngắn gọn, 2–3 phút (5 lượt hỏi-đáp).
- **Quy tắc vàng:** Hỏi đúng **1 câu mỗi lượt** (Socratic), không ném dồn dập nhiều câu hỏi cùng lúc.
- **Đầu ra:** Bản **Brief 1 khung màn hình** (Objective, Nature of Change, Reusable Assets, Key Risks / Open Tech Questions, Done Means, Out of Scope, Constraints, và Bước tiếp theo đề xuất).

## When to Use

- Có ý tưởng mới hoặc yêu cầu thô từ stakeholder chưa rõ ràng: *"Tôi có ý tưởng làm X"*, *"Stakeholder vừa yêu cầu Y"*.
- Băn khoăn trước khi đầu tư công sức: *"Có nên làm cái này không?"*, *"Hướng này có bị vỡ hệ thống cũ không?"*.
- Trước khi viết BRD/Spec hoặc trước khi Dev breakdown/estimate một Epic mới.

**Không dùng khi:** Spec và Acceptance Criteria (AC) đã chốt rõ ràng 100% và chỉ cần triển khai ngay.

---

## Workflow: 5 Nấc Thang Tư Duy Tuần Tự

Đi qua từng nấc theo đúng thứ tự, **mỗi lượt chỉ hỏi 1 câu**:

```text
[Ý tưởng / Yêu cầu thô]
      │
      ▼
┌──────────────────────────────────────────────────────────┐
│ Nấc 1: Đặt vấn đề (Problem Definition)                   │ ──► Gọi tên đúng nỗi đau (đọc trước ticket/doc nếu có)
├──────────────────────────────────────────────────────────┤
│ Nấc 2: Kiểm chứng vấn đề (Validation)                    │ ──► Ai gặp? Tần suất? Hậu quả nếu chưa làm? Workaround?
├──────────────────────────────────────────────────────────┤
│ Nấc 3: Phản biện thực tế (Grounded Critique)             │ ──► Tự thích nghi: có repo thì soi code; không có thì rà nghiệp vụ
├──────────────────────────────────────────────────────────┤
│ Nấc 4: Ra quyết định (Minimal Scope / KISS)              │ ──► Chốt phần lõi cần làm & phần dứt khoát KHÔNG làm
├──────────────────────────────────────────────────────────┤
│ Nấc 5: Chốt Brief 1 trang (Brief Handoff)                │ ──► Xuất Brief chuẩn, sẵn sàng chuyển sang Spec / Estimate / Dev
└──────────────────────────────────────────────────────────┘
```

### Chi tiết 5 nấc

1. **Nấc 1 — Đặt vấn đề:**
   - Nếu người dùng đưa sẵn Ticket ID, link tài liệu hoặc đoạn mô tả, **đọc kỹ trước khi hỏi** (không hỏi lại những gì tài liệu đã ghi rõ).
   - Hỏi 1 câu: *"Vấn đề cốt lõi cần giải quyết ở đây là gì, và vì sao cần giải quyết ngay lúc này?"*

2. **Nấc 2 — Kiểm chứng:**
   - Hỏi 1 câu: *"Vấn đề này xảy ra thường xuyên không, ai hưởng lợi trực tiếp, nếu chưa làm ngay thì ảnh hưởng thực tế là gì, và hiện tại có cách xử lý tạm (workaround) nào chưa?"*

3. **Nấc 3 — Phản biện thực tế (Adaptive Grounding — KHÔNG bắt buộc CodeGraph):**
   Tự động chọn chế độ theo môi trường hiện có của người dùng:
   - **Chế độ A — Có mở repo code của đúng sản phẩm đang bàn (Dev):**
     - Soi nhanh codebase hiện tại trước khi phản biện: dùng công cụ graph mã nguồn nếu môi trường đã cài sẵn; **nếu không có thì tìm kiếm và đọc trực tiếp file trong repo** (không yêu cầu cài thêm công cụ).
     - Kiểm tra nhanh 4 góc độ:
       1. *Greenfield hay Brownfield:* Là tính năng mới hoàn toàn hay sửa đè lên luồng/DB/API cũ?
       2. *Tái sử dụng:* Trong repo hoặc open-source đã có thư viện/mẫu chuẩn nào chưa để tránh tự viết lại?
       3. *Tương thích ngược (Blast Radius):* Thay đổi này có làm gãy API/FE cũ nếu deploy lệch pha không?
       4. *Rủi ro & Bảo mật:* Dữ liệu đầu vào lạ, phân quyền (IDOR/RBAC), dữ liệu nhạy cảm (tiền/token/PII), hoặc race condition / khóa DB.
     - Đặt **1 câu phản biện trúng điểm rủi ro lớn nhất** vừa tìm thấy.
   - **Chế độ B — Không có repo code (PM / phiên chat thuần tài liệu):**
     - Bỏ qua bước soi code; tập trung phản biện 3 điểm: (1) Edge case nghiệp vụ dễ bị bỏ sót, (2) Phụ thuộc liên nhóm (BE/FE/QC/3rd-party), (3) Điểm mập mờ dễ gây hiểu nhầm giữa PM và Dev.
     - Đặt **1 câu phản biện sắc bén nhất** về lỗ hổng nghiệp vụ hoặc phạm vi, đồng thời tự ghi nhận các điểm kỹ thuật cần Dev kiểm tra sang mục Brief ở Nấc 5.

4. **Nấc 4 — Ra quyết định (KISS & Surgical Scope):**
   - Hỏi 1 câu: *"Để giải quyết đúng nỗi đau chính, phiên bản gọn nhất (MVP/Phase 1) chỉ cần làm những gì, và những gì ta dứt khoát KHÔNG làm ở đợt này (Out of scope)?"*
   - Với hệ thống đang chạy (Brownfield): Out of scope mặc định bao gồm **không tiện tay refactor các phần không liên quan**.

5. **Nấc 5 — Chốt Brief 1 trang:**
   Tổng kết gọn trong đúng 1 khung ngắn gọn:

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ KẾT QUẢ CO-BRAINSTORM: BRIEF SƠ BỘ                                        │
├───────────────────────────────────────────────────────────────────────────┤
│ • Objective: [Mục tiêu cốt lõi sau khi tinh gọn]                          │
│ • Nature of change: [Greenfield | Brownfield (file/module) | PM Draft]    │
│ • Reusable Assets: [Thư viện/module có sẵn có thể tận dụng]               │
│ • Key Risks / Open Tech Questions:                                        │
│   - [Rủi ro bảo mật / tương thích ngược hoặc câu hỏi cần Dev xác nhận]    │
│ • Done means (AC cốt lõi):                                                │
│   1. [Tiêu chí nghiệm thu 1]                                              │
│   2. [Tiêu chí nghiệm thu 2]                                              │
│ • Out of scope (KHÔNG làm đợt này):                                       │
│   - [Mục loại trừ 1]                                                      │
│ • Constraints: [Ràng buộc thời gian / kỹ thuật / 3rd-party]               │
├───────────────────────────────────────────────────────────────────────────┤
│ Bước tiếp theo đề xuất:                                                   │
│ 1. Chuyển sang `feature-pipeline` (Grilling → Plan & Living Doc)          │
│ 2. Đưa Dev làm Spike / Research hoặc Breakdown & Estimate                 │
│ 3. Tạm hoãn / Hủy bỏ nếu chi phí lớn hơn giá trị thực tế                  │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## Anti-Patterns

1. **Hỏi dồn dập:** Ném cả 5 câu hỏi một lúc khiến người dùng ngợp và trả lời qua loa.
2. **Nhảy thẳng vào code hoặc viết spec dài:** Bỏ qua bước kiểm chứng vấn đề ở Nấc 1–2.
3. **Đồng ý dễ dãi ở Nấc 3:** Không dám nêu rủi ro thực tế hoặc điểm mập mờ.
4. **Viết Brief quá dài:** Brief phải đọc hết trong 30 giây, không viết thành bài văn nhiều trang.
5. **Đòi cài tool không cần thiết:** Không bắt người dùng cài CodeGraph hay MCP phụ mới chịu chạy — không có tool thì dùng `Grep`/`Read` hoặc chạy chế độ PM thuần tài liệu.
