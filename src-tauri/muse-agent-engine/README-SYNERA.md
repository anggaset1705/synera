# SYNERA Rust agent integration

The local executor / planner loop is the MIT-licensed Muse CLI 0.9.1 `muse-agent` crate and its `muse-store` dependency copied from the local reference checkout. See LICENSE-MUSE-CLI. The SYNERA-specific executable uses a private newline JSON stdio bridge to the existing Node gateway. It does not run a second browser, HTTP server, or account store. Existing provider profiles remain with SYNERA.

Build from this directory: `cargo build`; copy `target/debug/synera-agent-engine.exe` into `../runtime/` before building Tauri. In this development workspace the binary is built with CARGO_TARGET_DIR=build-agent-core at the project root.

SYNERA's WorkSupervisor schedules Rust workers serially per workspace, maintains job and room state, and performs its separate validation/review after tool execution. Existing provider adapters deliver planner turns in task-scoped conversations. Project-selected DM uses one SYNERA-owned message input; actual provider history and controls remain visible. No message is sent merely by selecting a folder.

The vendored executor has SYNERA-only guard checks when SYNERA_AGENT_MODE is set: read-only, file-only, and development/visual restrictions; protected paths, symlink/junction rejection, potentially secret-bearing file refusal, and a narrow approved validation command allowlist. The source repository itself is unmodified.
