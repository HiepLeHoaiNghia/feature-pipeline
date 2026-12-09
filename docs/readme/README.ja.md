<div align="center">

# feature-pipeline

**AI コーディングエージェント向けのゼロ依存・決定論的ガードレール & `PreToolUse` フック — Claude Code / Cursor によるテスト改ざん、シークレット漏洩、`--no-verify` 回避、架空の `file:line` レビュー指摘を機械的にブロックします。**

**Claude Code**・**Codex**・**Cursor**・**Gemini CLI / Antigravity**・**omp** に対応したポータブル CLI + 7 つのモジュール式スキル。

[![CI](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@hieple1209/feature-pipeline.svg?style=flat-square)](https://www.npmjs.com/package/@hieple1209/feature-pipeline)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-388bfd?style=flat-square)
![License: MIT](https://img.shields.io/badge/license-MIT-8b949e?style=flat-square)

<p>
  <a href="#1-分インストール"><strong>インストール</strong></a> &nbsp;·&nbsp;
  <a href="#決定論的-pretooluse-ポリシーフック">PreToolUse フック</a> &nbsp;·&nbsp;
  <a href="#cli--ci-ガードレール">レビュー引用検証</a> &nbsp;·&nbsp;
  <a href="https://github.com/HiepLeHoaiNghia/deciboard">関連ツール: Deciboard</a>
</p>

<p>
  <sub>
    <a href="../../README.md">English</a> &nbsp;·&nbsp;
    <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp;
    <strong>日本語</strong> &nbsp;·&nbsp;
    <a href="README.vi.md">Tiếng Việt</a>
  </sub>
</p>

</div>

<p align="center">
  <img src="../assets/demo-cli.gif" alt="feature-pipeline CLI デモ" width="100%" />
</p>

> **開発背景：** `CLAUDE.md` の自然言語ルールだけでは長いセッションで静かに無視されがちです。AI レビュアーが実在しない `file:line` を捏造したり、エージェントが失敗したテストの assertion を弱めてグリーンにしたり、`main` へ直接コミットしようとします。`feature-pipeline` は重要な検査をゼロ依存の Node.js CLI（`policy-hook`・`freeze`・`verify`・`guard`・`doc-check`）として機械的に強制します。

---

## 1 分インストール

**Node.js 22+** が必要です。外部 npm 依存なし、Docker 不要：

```bash
npm install -g @hieple1209/feature-pipeline
feature-pipeline setup --check       # 端末内の AI コーディングエージェントを検出
feature-pipeline setup               # 7 スキルを安全にインストール（既存編集を保護）
feature-pipeline policy-hook install # プロジェクトローカルに PreToolUse フックを導入
```

---

## 決定論的 `PreToolUse` ポリシーフック

ツール実行前に違反を検知すると終了コード `2` で確実にブロックします。引用符・ヒアドキュメント境界を考慮するシェル解析により、コミットメッセージや Markdown 内の文字列での誤検知を防ぎます：

| ガードレール | 対象ツール | 強制内容 |
|---|---|---|
| **`write-secret-gate`** | `Write` / `Edit` / `MultiEdit` | ディスク書き込み**前**に API キーや高エントロピー認証情報を検知してブロック（プレースホルダーは除外） |
| **`tdd-frozen-test`** | `Write` / `Edit` / `MultiEdit` | 失敗テストを `.git/feature-pipeline/frozen-tests.json` で凍結し（`git status` を汚さない）、エージェントによるテスト改ざんを防止 |
| **`hooks-self-tamper-guard`** | `Write` / `Edit` / `Bash` | エージェントによる `.git/hooks/pre-commit`、`.claude/settings*.json`、凍結リストの改変をブロック |
| **`dangerous-git-bypass`** | `Bash` | 実コマンドとしての `git commit --no-verify` / `-n`、`git push --no-verify`、保護ブランチへの force push をブロック |

```bash
# RED 再現後にテストファイルを凍結
feature-pipeline freeze tests/checkout.test.mjs
feature-pipeline freeze --list
feature-pipeline unfreeze tests/checkout.test.mjs   # または --all
```

---

## CLI & CI ガードレール

```bash
# 1. AI レビュー指摘の file:line・引用を実 diff と照合（捏造を自動除外）
feature-pipeline verify --repo . --artifact review-stage1.json --base main

# 2. git SHA スタンプでドキュメント鮮度を検証（PASS = 0, STALE = 1, UNSTAMPED = 2）
feature-pipeline doc-check docs/features/coupons/feature.md

# 3. 保護ブランチ・ステージ済みシークレット・未完了タスクをチェック
feature-pipeline guard check --plan plans/coupons/plan.md
feature-pipeline guard install
```

---

## リファレンス・関連プロジェクト

- 全コマンド・7 スキル詳細・`.feature-pipeline.yaml` 設定：[English README](../../README.md)
- 関連 OSS：**[Deciboard](https://github.com/HiepLeHoaiNghia/deciboard)** — AI エージェント向けのローカルビジュアル意思決定ボード（実アプリ上で UI 変更プレビュー & アーキテクチャ図比較）。

## License

[MIT](../../LICENSE)
