<div align="center">

# feature-pipeline

**Bộ Guardrails & `PreToolUse` Hooks 0-dependency cho AI coding agents — chặn Claude Code / Cursor sửa lén file test, lộ secret trước khi ghi file, lách `--no-verify`, và loại bỏ trích dẫn `file:line` bịa đặt trong AI code review.**

CLI Node.js gọn nhẹ kèm 7 skill lắp ghép linh hoạt cho **Claude Code**, **Codex**, **Cursor**, **Gemini CLI / Antigravity**, **omp**, và mọi công cụ hỗ trợ `.agents/skills`.

[![CI](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@hieple1209/feature-pipeline.svg?style=flat-square)](https://www.npmjs.com/package/@hieple1209/feature-pipeline)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-388bfd?style=flat-square)
![License: MIT](https://img.shields.io/badge/license-MIT-8b949e?style=flat-square)

<p>
  <a href="#cài-đặt-dưới-1-phút"><strong>Cài đặt</strong></a> &nbsp;·&nbsp;
  <a href="#bộ-pretooluse-policy-hooks-xác-định">PreToolUse Hooks</a> &nbsp;·&nbsp;
  <a href="#cli--ci-guardrails">Kiểm chứng trích dẫn</a> &nbsp;·&nbsp;
  <a href="https://github.com/HiepLeHoaiNghia/deciboard">Công cụ đi kèm: Deciboard</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <a href="README.ja.md">日本語</a> &nbsp;·&nbsp;
    <strong>Tiếng Việt</strong>
  </sub>
</p>

</div>

<p align="center">
  <img src="../assets/demo-cli.gif" alt="Demo CLI của feature-pipeline" width="100%" />
</p>

> **Lý do ra đời:** Quy tắc chỉ viết bằng văn xuôi trong `CLAUDE.md` thường bị AI phớt lờ khi context dài — AI reviewer vẫn bịa ra dòng `file:line` không tồn tại, còn agent vẫn lén sửa assertion để ép test xanh hoặc commit thẳng lên `main`. `feature-pipeline` chuyển các chốt chặn quan trọng xuống CLI Node.js 0-dependency (`policy-hook`, `freeze`, `verify`, `guard`, `doc-check`), không tốn token nền.

---

## Cài đặt dưới 1 phút

Yêu cầu **Node.js 22+**, không có bất kỳ dependency npm ngoài nào, không cần Docker:

```bash
npm install -g @hieple1209/feature-pipeline
feature-pipeline setup --check       # xem trước các AI agent phát hiện trên máy
feature-pipeline setup               # cài an toàn 7 skill (giữ nguyên chỉnh sửa cá nhân)
feature-pipeline policy-hook install # cài PreToolUse hook cục bộ vào .claude/settings.local.json
```

---

## Bộ `PreToolUse` Policy Hooks xác định

Chặn cứng trước khi tool chạy (exit code `2`), có bộ phân tích biên lệnh shell hiểu dấu ngoặc kép/đơn và heredoc nên **không bắt oan** nội dung văn bản hay commit message:

| Chốt chặn | Tool giám sát | Hành vi bị chặn |
|---|---|---|
| **`write-secret-gate`** | `Write` / `Edit` / `MultiEdit` | Quét khóa API và chuỗi credential entropy cao (bỏ qua placeholder) **trước khi** file chạm ổ cứng |
| **`tdd-frozen-test`** | `Write` / `Edit` / `MultiEdit` | Đóng băng file test tái hiện lỗi trong `.git/feature-pipeline/frozen-tests.json` (không làm bẩn `git status`), chặn AI sửa lén test để làm xanh |
| **`hooks-self-tamper-guard`** | `Write` / `Edit` / `Bash` | Chặn AI tự sửa/xóa `.git/hooks/pre-commit`, `.claude/settings*.json` hoặc danh sách test đang đóng băng |
| **`dangerous-git-bypass`** | `Bash` | Chặn `git commit --no-verify` / `-n`, `git push --no-verify` và force-push lên nhánh bảo vệ — không bắt oan prose/heredoc |

```bash
# Đóng băng file test sau khi chứng minh RED
feature-pipeline freeze tests/checkout.test.mjs
feature-pipeline freeze --list
feature-pipeline unfreeze tests/checkout.test.mjs   # hoặc --all
```

---

## CLI & CI Guardrails

```bash
# 1. Xác minh trích dẫn file:line trong kết quả AI review (tự loại bỏ trích dẫn bịa)
feature-pipeline verify --repo . --artifact review-stage1.json --base main

# 2. Kiểm tra độ tươi tài liệu sống theo git SHA (PASS = 0, STALE = 1, UNSTAMPED = 2)
feature-pipeline doc-check docs/features/coupons/feature.md

# 3. Kiểm tra nhánh bảo vệ, secret đã stage và tác vụ plan chưa hoàn thành
feature-pipeline guard check --plan plans/coupons/plan.md
feature-pipeline guard install
```

---

## Tài liệu đầy đủ & Dự án liên quan

- Tài liệu tiếng Anh đầy đủ, danh sách 7 skill & cấu hình `.feature-pipeline.yaml`: [English README](../../README.md)
- Dự án open-source đi kèm: **[Deciboard](https://github.com/HiepLeHoaiNghia/deciboard)** — bảng chốt quyết định trực quan cho AI coding agents (xem trước UI/DOM trên app thật & so sánh sơ đồ kiến trúc/ERD trước khi viết code).

## License

[MIT](../../LICENSE)
