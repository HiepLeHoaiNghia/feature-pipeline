<div align="center">

# feature-pipeline

**零依赖、确定性的 AI 编程 Agent 护栏与 `PreToolUse` Hook — 阻止 Claude Code / Cursor 篡改失败测试、泄漏密钥、绕过 `--no-verify`，并机械拦截 AI 代码审查编造的 `file:line` 引用。**

支持 **Claude Code**、**Codex**、**Cursor**、**Gemini CLI / Antigravity**、**omp** 与任意 `.agents/skills` 宿主的便携 CLI 与 7 个模块化工作流 Skill。

[![CI](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@hieple1209/feature-pipeline.svg?style=flat-square)](https://www.npmjs.com/package/@hieple1209/feature-pipeline)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-388bfd?style=flat-square)
![License: MIT](https://img.shields.io/badge/license-MIT-8b949e?style=flat-square)

<p>
  <a href="#1-分钟快速安装"><strong>快速安装</strong></a> &nbsp;·&nbsp;
  <a href="#确定性-pretooluse-策略护栏">PreToolUse 护栏</a> &nbsp;·&nbsp;
  <a href="#cli-与-ci-机械校验">代码审查引用校验</a> &nbsp;·&nbsp;
  <a href="https://github.com/HiepLeHoaiNghia/deciboard">配套工具：Deciboard</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <strong>简体中文</strong> &nbsp;·&nbsp;
    <a href="README.ja.md">日本語</a> &nbsp;·&nbsp;
    <a href="README.vi.md">Tiếng Việt</a>
  </sub>
</p>

</div>

<p align="center">
  <img src="../assets/demo-cli.gif" alt="feature-pipeline CLI 演示" width="100%" />
</p>

> **为什么要做这个工具：** 仅靠 `CLAUDE.md` 里的纯文字规则在长上下文下经常静默失效 — AI 审查员仍会凭空编造不存在的 `file:line` 引用，Agent 仍会试图直接向 `main` 提交或删改测试断言让测试变绿。`feature-pipeline` 把关键防线下沉为零依赖的确定性 Node.js CLI（`policy-hook`、`freeze`、`verify`、`guard`、`doc-check`），零后台 MCP Token 开销。

---

## 1 分钟快速安装

需要 **Node.js 22+**，零第三方 npm 依赖，无需 Docker：

```bash
npm install -g @hieple1209/feature-pipeline
feature-pipeline setup --check       # 预览本机检测到的 AI 编程工具
feature-pipeline setup               # 安全安装 7 个模块化 Skill（不覆盖本地修改）
feature-pipeline policy-hook install # 为当前项目安装 PreToolUse 确定性护栏
```

---

## 确定性 `PreToolUse` 策略护栏

作为 Claude Code / Agent 的 `PreToolUse` Hook 运行（命中违规以状态码 `2` 直接拦截），内置支持引号与 Heredoc 边界解析的 Shell 分析器，避免在 commit 说明或 Markdown 文档中误报：

| 护栏规则 | 拦截工具 | 强制约束内容 |
|---|---|---|
| **`write-secret-gate`** | `Write` / `Edit` / `MultiEdit` | 在写入磁盘**之前**扫描密钥模式与高熵凭据赋值（自动跳过占位符），杜绝密钥落盘 |
| **`tdd-frozen-test`** | `Write` / `Edit` / `MultiEdit` | 冻结复现失败的测试文件（状态存入 `.git/feature-pipeline/frozen-tests.json`，不污染 `git status`），防止 AI 悄悄削弱断言骗过测试 |
| **`hooks-self-tamper-guard`** | `Write` / `Edit` / `Bash` | 阻止 Agent 自行修改或删除 `.git/hooks/pre-commit`、`.claude/settings*.json` 与冻结清单 |
| **`dangerous-git-bypass`** | `Bash` | 拦截真实执行的 `git commit --no-verify` / `-n`、`git push --no-verify` 及强推受保护分支，不对引号文本或 Heredoc 误报 |

```bash
# 复现 Bug（RED）后冻结测试文件
feature-pipeline freeze tests/checkout.test.mjs
feature-pipeline freeze --list
feature-pipeline unfreeze tests/checkout.test.mjs   # 或 --all
```

---

## CLI 与 CI 机械校验

```bash
# 1. 校验 AI 代码审查产物中的 file:line 与代码引用（自动剔除编造项）
feature-pipeline verify --repo . --artifact review-stage1.json --base main

# 2. 基于 git SHA 戳检查文档是否过期（PASS = 0, STALE = 1, UNSTAMPED = 2）
feature-pipeline doc-check docs/features/coupons/feature.md

# 3. 检查受保护分支、暂存区密钥泄漏与未完成计划项
feature-pipeline guard check --plan plans/coupons/plan.md
feature-pipeline guard install
```

---

## 更多文档与配套项目

- 完整英文文档、7 个 Skill 列表与 `.feature-pipeline.yaml` 配置：[English README](../../README.md)
- 配套开源项目：**[Deciboard](https://github.com/HiepLeHoaiNghia/deciboard)** — 面向 AI 编程 Agent 的可视化决策看板，在写代码前直接在真实页面预览 UI 修改并对比架构图差异。

## License

[MIT](../../LICENSE)
