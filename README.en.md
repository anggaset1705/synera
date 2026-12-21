# SYNERA

**A Windows desktop workspace for a team of Muse, ChatGPT, Gemini, and Claude accounts.** Bring role-based members, group conversation, each provider's original chat interface in DMs, local project folders, a terminal, Git, and review into one app.

[Bahasa Indonesia](README.md) · [Download Windows installer](https://github.com/anggaset1705/synera/releases/latest) · [Contributing](CONTRIBUTING.en.md) · [Development](DEVELOPMENT.md)

> **Release 0.2.0:** The source and Windows installer are available. The owner has tested sign-in and replies with all four providers and group conversations. Provider web interfaces, quotas, account permissions, and remote Git behavior may change. Check the actual project changes before treating a task as complete.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [How team projects work](#how-team-projects-work)
- [Screen-by-screen guide](#screen-by-screen-guide)
- [Provider DMs](#provider-dms)
- [Terminal, Git, and review](#terminal-git-and-review)
- [Troubleshooting](#troubleshooting)
- [Architecture](#architecture)
- [Security and limitations](#security-and-limitations)
- [Build, tests, and contributions](#build-tests-and-contributions)

## Features

| Area | What is included |
| --- | --- |
| AI members | Add Muse, ChatGPT, Gemini, or Claude accounts; assign a name and role; use separate browser profiles and manual sign-in. |
| Group chat | Ordinary messages route to all group members; @mentions can address specific members. Replies appear in the team room. |
| DMs | Embed the provider's original chat interface, account history, available controls, and provider model choices. |
| Local projects | Select a folder for a DM or group. SYNERA's local task engine handles work on files in that folder. |
| Work supervision | Task assignment, progress, validation, and review are visible on the Project page. |
| Terminal and Git | Run commands in a project, inspect Git changes, and optionally automate branch push, PR creation, and merge after review. |
| Visual review | Preview and screenshot a project that exposes an accessible local URL. |
| Desktop host | Tauri and Windows WebView2; memory use still depends on how many provider pages are active. |

SYNERA is an independent community project. It is **not an official product** of Muse, OpenAI, Google, or Anthropic. Follow each provider's account terms and permissions.

## Screenshots

These images were captured from the owner's running application. Names, conversations, and local paths reflect that setup; they are not bundled demo data.

### Main screens

| Screen | Screenshot | Purpose |
| --- | --- | --- |
| Overview | ![SYNERA overview](docs/screenshots/ringkasan.png) | Workspace activity and status. |
| Group conversation | ![SYNERA team conversation](docs/screenshots/percakapan.png) | Coordinate members in one room. |
| Members | ![SYNERA AI members](docs/screenshots/anggota.png) | Accounts, roles, connections, and available quota data. |
| Projects | ![SYNERA local project](docs/screenshots/proyek.png) | Work board, instructions, progress, and review. |
| Terminal | ![SYNERA terminal](docs/screenshots/terminal.png) | Commands for local projects. |
| Git | ![SYNERA Git](docs/screenshots/git.png) | Repository changes and workflow. |
| Settings | ![SYNERA settings](docs/screenshots/setelan.png) | Application and automation preferences. |
| Installer | ![SYNERA Windows installer](docs/screenshots/installer-preview.png) | Branded Windows setup. |

### Native provider DMs

| Provider | Screenshot | Note |
| --- | --- | --- |
| Muse (SOUKLE) | ![Muse DM inside SYNERA](docs/screenshots/dm-muse.png) | Muse chat inside SYNERA, beside the selected project card. |
| Gemini (Roland) | ![Gemini DM inside SYNERA](docs/screenshots/dm-gemini.png) | Gemini's own interface and controls. |
| ChatGPT (Aldo) | ![ChatGPT DM inside SYNERA](docs/screenshots/dm-chatgpt.png) | Earlier history remains available. The Data card shows the folder selected at capture time; the open older conversation discusses another project. |
| Claude (Baskara) | ![Claude DM inside SYNERA](docs/screenshots/dm-claude.png) | Claude chat alongside SYNERA project status. |

## Getting started

### Requirements

- Windows 10/11 x64 and Microsoft Edge WebView2 Runtime.
- Internet access and accounts for the providers you intend to use.
- A local folder that you explicitly choose for project work.
- Git and remote authentication if you want remote Git automation.

### Install

1. Download `SYNERA_0.2.0_x64-setup.exe` from [Releases](https://github.com/anggaset1705/synera/releases/latest).
2. Run setup. The release application, shortcut, and window are named **SYNERA**.
3. Open **Members**, add providers, and sign in manually to each account. No owner credentials or profiles are included in the repository.
4. Open **Conversations** for a DM or group. For PC tasks, select a folder using **Work on project** or **Team project**.

The Windows installer is a branded NSIS wizard with Indonesian UI. The release host and bundled Node child use no-console mode. The binary is not code signed yet, so Windows SmartScreen may show a warning.

### Common workflows

- **Ask one member:** open its DM, select a project folder if needed, and chat in the provider's original interface.
- **Coordinate a team:** open the group, connect a folder through **Team project**, and write an ordinary message. The group routes it to all members.
- **Direct a task:** mention a member, for example `@Roland inspect the backend`.
- **Change local files:** give a clear task, then inspect the Project page, changed files, validation evidence, and Git diff. A chat reply alone is not proof of file changes.

## How team projects work

### Members, rooms, and routing

Each member uses its own provider profile. DMs display the provider's original web chat. A SYNERA group collects members' replies in a shared room. Ordinary group messages target all members; mentions can route to a particular member.

A DM project folder can differ from the team project's folder. Select the right folder in the right room. The displayed name and path are context supplied by SYNERA; they do not prove that a provider's remote web chat can directly open the Windows filesystem.

### Local execution

The local engine schedules tasks for selected folders and runs file and tool operations through its task workflow. A supervisor records progress, validation, and review. Verify changes in the **Projects** page, on disk, and in Git before calling work complete.

Read-only tasks should not change files. For development tasks, specify the desired result and useful acceptance checks. Login, quota, provider UI, permissions, or validation can block a worker even if a web chat produces a reply.

### Sessions and history

Original DM history remains with the provider account. Browser profiles live in the Windows user's local app data. A provider may ask for sign-in again when a session expires. SYNERA's projects and group conversations use local application data. The public source contains no owner profiles, cookies, tokens, or private chat databases.

## Screen-by-screen guide

### Overview

The overview shows application state and recent activity before you start work. A connected provider profile does not guarantee available quota or a locally validated task result.

### Conversations

The left panel lists groups and DMs. Select a group for team discussion or a member for its original provider chat. The room header shows its identity, role, and selected project. The right panel shows members and the room's project card. A folder selected for one DM does not automatically replace the group folder or another DM's folder.

For a team task, open the group, choose **Team project**, select a local folder, and send instructions. Ordinary messages reach all group members; mention a member when only that member is needed. Replies retain member identities. If SYNERA reports a pending draft, queue, or changed conversation page, inspect that member's state before retrying.

For a DM task, open the member, choose **Work on project** if a folder is needed, and use the provider's native message box. SYNERA can supply folder context to the chat. Actual file operations still need the local engine and project evidence. Selecting a folder alone does not create a task or modify files.

### Members

Add a provider and member name, then sign in manually. A member card shows its role, connection, and quota when an adapter can read it. Unavailable quota data must not be interpreted as 100% remaining. Member settings let you change identity or role; removing an account can affect that member's local profile.

### Projects

The page shows the active folder, queued/in-progress/completed board, instructions, verified progress, visual review, and supervisor log. Choose the task type for the expected result. Check files, validation, and review even when a card shows 100% or a chat reply claims success. A screenshot task needs a running preview or accessible URL.

### Terminal

Use the terminal for local project inspection, builds, and tests. Confirm the working directory before commands that change files. Command output and side effects are your responsibility.

### Git

Inspect status, diff, branches, and remotes. Automation depends on an initialized Git repo, remote authentication, push permission, branch rules, and review results. A repo with no remote cannot create a PR. Branch protection may reject an automatic merge.

### Settings

Configure application behavior and work automation for projects you intend to modify. Broad terminal access and automatic push/merge can make consequential changes, so review results on important repositories.

## Provider DMs

- **Muse:** native chat and media follow Muse. Windows project work runs through SYNERA's local engine, not the Muse web VM.
- **ChatGPT:** native account UI, history, and model controls depend on the account. A web message is not automatically a PC file operation without SYNERA's task workflow.
- **Gemini:** its interface and models depend on the account and provider UI. Provider changes can break an adapter.
- **Claude:** native chat is shown with SYNERA project context. A path mentioned in chat remains context; file results still need local verification. Third-party sign-in and quota depend on provider restrictions.

SOUKLE, Aldo, Roland, and Baskara are the owner's example member names, not preloaded accounts for new installations.

## Terminal, Git, and review

The terminal runs commands in the selected project context. Use the **Git** tab to inspect changes, branches, and remotes. Optional Git automation can commit, push a branch, create a PR, and merge after a passed review when a remote and authentication have been configured. For important repositories, inspect diffs, tests, and branch protection rules.

Visual review needs a running app URL or a project preview command. An empty folder without an app or URL cannot provide a meaningful screenshot. Interpret validation according to the task type.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| A member does not reply | Check sign-in, quota, connectivity, pending drafts, and whether the provider conversation page changed. Retry after fixing the account state. |
| Chat knows a project name but cannot read files | The path is context. Inspect local engine status, real files, and validation; remote web chat cannot open the PC disk itself. |
| Task stays “Needs action” | Read the supervisor log and blocked-worker reason. Validation or a screenshot may not be available for that project type. |
| Quota is unavailable | The adapter may not be able to read that account's quota or current UI. Check the provider directly. |
| Google sign-in fails in an embedded window | Try a provider-supported alternative sign-in path. Do not copy cookies into the repository. |
| Automatic PR or merge does not happen | Check remote, Git authentication, repo permissions, review status, and branch protection. |
| Preview is empty | Start the project, enter the right preview URL, and confirm localhost loads. |
| Windows warns during installation | Version 0.2.0 is unsigned. Compare the download with the official Release asset and the SHA-256 digest shown by GitHub. |

## Architecture

| Component | Source path | Responsibility |
| --- | --- | --- |
| Renderer | `renderer/` | Desktop UI, rooms, members, projects, terminal, and Git. |
| Host | `src-tauri/src/` | Tauri windows, WebView2, IPC, account profiles, Windows integration. |
| Gateway | `src-tauri/runtime/main.js`, `src-tauri/runtime/gateway/` | Message routing, provider adapters, media, queues, supervision. |
| Project engine | `src-tauri/muse-agent-engine/` | Rust task execution through a private stdio bridge and task guards. |
| Build | `scripts/build-windows.ps1`, `.github/workflows/` | Engine build, runtime bundle, installer, tagged release. |

The project engine adapts MIT-licensed `muse-agent` and `muse-store` components from [Muse CLI](https://github.com/anggaset1705/muse-cli); see their license notice in the source. It does not run a second HTTP server or account profile. Other provider adapters are implemented in the SYNERA gateway.

## Security and limitations

- Select only folders you intend to expose to project work. Terminal commands and Git automation can change files or remotes.
- Sign in manually. Do not publish cookies, tokens, passwords, WebView2 profiles, AppData, or sensitive logs.
- Provider UIs can change without notice. Chat, quotas, models, sign-in, and media depend on the service and account plan.
- Embedded provider chat alone cannot access local PC files. Verify operations through SYNERA's local engine, validation, and diff.
- RAM and CPU use depend on active WebView2 pages and work. Tauri reduces host overhead compared with Electron but cannot eliminate web page memory.
- Version 0.2.0 is an early release. The owner's tests do not guarantee every account, project, and remote Git combination.

### Not promised by this release

There is no macOS/Linux installer, shared server that syncs account profiles across PCs, or guarantee that all provider web features will survive future UI changes. Account quota visibility and third-party sign-in vary by provider. Track new issues and fixes through GitHub Issues.

## Build, tests, and contributions

To build from source on Windows, install Rust stable, Visual Studio C++ Build Tools, WebView2 Runtime, Node.js x64, and npm. Run `powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1` at the repository root. Node and project engine binaries are supplied or generated during the build, not committed. See [DEVELOPMENT.md](DEVELOPMENT.md) for details.

Node gateway and Cargo tests are in the source. GitHub Actions builds the installer on `main` and publishes the `.exe` for `v*` tags. Live provider tests require your own accounts and must not commit session data.

Issues and pull requests are welcome. See [CONTRIBUTING.en.md](CONTRIBUTING.en.md) or the [Indonesian guide](CONTRIBUTING.md). Reproducible adapter fixes, project access review, validation, and documentation are particularly useful.

## License and credits

SYNERA is [MIT licensed](LICENSE). The adapted Muse CLI components retain their [license notice](src-tauri/muse-agent-engine/LICENSE-MUSE-CLI). Third-party dependencies retain their own licenses.