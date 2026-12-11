# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

- Add one documented lifecycle entry point, `wechatide miniapp`, for native WeChat and uni-app projects. Separate simulator opening, device QR preview, artifact validation, and development-version upload.
- Replace the standalone simulator skill with one original `wechat-miniapp-lifecycle` skill, including artifact selection, machine result handling, upload consent, and manual review/publish handoff. Existing installations should replace rather than duplicate the skill.
- Add `--cli-open-simulator <dir> [--dry-run]` to open an importable local mini program/game through the desktop CLI without Agent client flags or QR actions. Includes checks for importable UniApp output; existing callers remain supported.

## [1.0.0] - 2026-12-11

### Added
- Zero-dependency Node.js ESM CLI wrapper (`wechatide` / `wechat-ide-cli`) for WeChat DevTools 2.02+ `wechatide` skill-cli.
- Ordered 4-stage binary discovery (`WECHATIDE_BIN` / `WECHAT_DEVTOOLS_ROOT` -> `~/.wechat-ide-cli.json` -> known default paths -> Windows Registry fallback).
- Safe Windows `cmd.exe /d /s /c` argument quoting for paths containing spaces, parentheses, and CJK characters.
- Cross-shell shim installer and uninstaller (`--cli-install` / `--cli-uninstall`) for PowerShell, CMD, and Git Bash.
- Structured environment diagnostics (`--cli-doctor`), binary lookup (`--cli-where`), custom root configuration (`--cli-set-root`), and optional default client support (`--cli-set-client` / `WECHATIDE_CLIENT`).
- Built-in `node:test` unit and CLI integration test suite and GitHub Actions CI workflow.
