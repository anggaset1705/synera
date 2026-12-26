# Development (Windows)

This repository contains the SYNERA 0.4.2 Tauri source used in the Windows pilot.

## Prerequisites

- Windows 10/11 x64 and Microsoft Edge WebView2 Runtime
- Rust toolchain with Cargo and Visual Studio C++ Build Tools
- Node.js x64 (provide its executable at src-tauri/runtime/node.exe)
- npm to install Tauri CLI 2 for a Windows installer

## Build sequence

Run powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1 at the repository root. It copies the locally installed Node executable, builds the Rust agent engine, installs Tauri CLI 2.13.1, and runs the branded NSIS bundle. The Windows installer is emitted under src-tauri/target/release/bundle/nsis/. The bundle includes src-tauri/runtime/ as a resource. The installed product, shortcut, and window title are SYNERA. The release host and Node child process use Windows no-console mode.

The official installer also bundles 21 built-in specialist skills under src-tauri/runtime/bundled-skills/, supplied locally at build time and gitignored; they are seeded into the user skills folder on first run. A from-source build without that folder simply starts with no built-in skills. Do not commit the bundled skills. Do not commit node.exe or synera-agent-engine.exe. They are generated or supplied at build time. See src-tauri/muse-agent-engine/README-SYNERA.md for the adapted MIT-licensed executor and its build behavior.

## Tests

Run node src-tauri/runtime/qa-rpc.js and the applicable files named *-test.js under src-tauri/runtime/gateway/. Run cargo test --locked in src-tauri/muse-agent-engine and cargo check --locked in src-tauri. Live account tests require your own accounts; never commit session data.

## Architecture

renderer/ is the UI source. src-tauri/src/ is the Tauri and WebView2 host. src-tauri/runtime/main.js and runtime/gateway/ provide the local gateway and provider adapters over private stdio. The separate Rust agent engine executes local project work. Accounts and history are stored under each user's application data, outside this repository.
