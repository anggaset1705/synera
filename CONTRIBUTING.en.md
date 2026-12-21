# Contributing to SYNERA

Thank you for helping improve SYNERA. Open an issue with the Windows version, AI provider, reproduction steps, expected behavior, and observed behavior. Remove tokens, cookies, email addresses, private chats, and sensitive folder paths from logs and screenshots.

For code changes:

1. Create a branch from `main` and keep a pull request focused.
2. Run relevant checks, such as `node src-tauri/runtime/qa-rpc.js`, `node src-tauri/runtime/gateway/group-broadcast-test.js`, `cargo test --locked` in `src-tauri/muse-agent-engine`, and `cargo check --locked` in `src-tauri`.
3. Explain what changed, why, how you tested it, and what remains untested.
4. Do not commit installers, runtime binaries, build targets, WebView2 profiles, AppData, or credentials.

Provider web adapters may break when a provider changes its interface. Include a reproduction and a focused test for such fixes. For terminal, file, and Git permissions, describe the permission scope and possible impact.

The UI may use Indonesian labels. English documentation contributions are welcome; keep the two README versions consistent when changing feature descriptions.