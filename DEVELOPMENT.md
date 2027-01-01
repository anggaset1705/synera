# Development (Windows)

This repository contains the SYNERA 1.0.9 Tauri source: the Windows desktop
app where a team of Muse, ChatGPT, Gemini, and Claude accounts works together
on the owner's PC.

## What is not in this repository

Two things ship in the official installer but are deliberately **not** in the
public repository:

- `docs/blueprint-pengembangan.md` — the owner's private development
  blueprint. It is listed in `.gitignore`; do not commit it.
- `src-tauri/runtime/bundled-skills/` — the 21 built-in skills bundled with
  the official installer. Also in `.gitignore`; do not commit it.

A build from this public source therefore has **no built-in skill pack**.
That is expected: on first open the app looks for
`src-tauri/runtime/bundled-skills/` next to the runtime, finds nothing, and
starts with no built-in skills (users can install their own `SKILL.md`
skills). If you have a skill pack of your own, dropping it into that folder
before building bundles it the same way; each subfolder containing a
`SKILL.md` is seeded once, enabled, with the folder name as its id, and a
skill the user later deletes, disables, or edits is never re-seeded or
overwritten.

## Prerequisites

- Windows 10/11 x64 and Microsoft Edge WebView2 Runtime
- Rust toolchain with Cargo and Visual Studio C++ Build Tools
- Node.js x64 (the build script copies its executable to
  `src-tauri/runtime/node.exe`)
- npm to install Tauri CLI 2 for a Windows installer

## Build sequence

Run `powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1` at
the repository root. It first validates that the version agrees everywhere
(`src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`,
and the git tag when building from a tag) and stamps
`src-tauri/runtime/version.json` and `renderer/version.js` from it, so the
version shown in the app always matches the release. It then copies the
locally installed Node executable, builds the Rust agent engine, installs
Tauri CLI 2.13.1, and runs the branded NSIS bundle. The Windows installer is
emitted under `src-tauri/target/release/bundle/nsis/` as
`SYNERA_1.0.9_x64-setup.exe`. The bundle includes `src-tauri/runtime/` as a
resource. The installed product, shortcut, and window title are SYNERA. The
release host and Node child process use Windows no-console mode.

Do not commit `node.exe` or `synera-agent-engine.exe`. They are generated or
supplied at build time. See `src-tauri/muse-agent-engine/README-SYNERA.md`
for the adapted MIT-licensed executor and its build behavior.

The installer is not code-signed yet; Windows SmartScreen may warn.

## Tests

Run the Node test files named `*-test.js` under
`src-tauri/runtime/gateway/` (for example
`node src-tauri/runtime/gateway/skills-test.js`), plus
`node src-tauri/runtime/qa-rpc.js` and
`node scripts/qa-universal-locale.js` for the language-independent provider
selectors. Run `cargo test --locked` in `src-tauri/muse-agent-engine` and
`cargo check --locked` in `src-tauri`. Live account tests require your own
accounts; never commit session data.

## Architecture

`renderer/` is the UI source (Overview, Chat, Members, Project, Design
Studio, Skills, Activity, Settings; light/dark theme, English/Indonesian).
`src-tauri/src/` is the Tauri and WebView2 host. `src-tauri/runtime/main.js`
and `runtime/gateway/` provide the local gateway and provider adapters over
private stdio, including the member browser, Design Studio canvas engine,
skill store, auto reasoning, and the work supervisor. The separate Rust
agent engine executes local project work. Accounts and history are stored
under each user's application data, outside this repository.

Further reading: [docs/design-studio.md](docs/design-studio.md),
[docs/skills.md](docs/skills.md),
[docs/PROJECT-INTELLIGENCE.md](docs/PROJECT-INTELLIGENCE.md),
[docs/QUALITY-GATES-V2.md](docs/QUALITY-GATES-V2.md), and
[docs/PRODUCTION-WORKFLOW.md](docs/PRODUCTION-WORKFLOW.md).
