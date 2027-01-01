# SYNERA

**One Windows desktop app for a whole team of AI accounts â€” Muse, ChatGPT, Gemini, and Claude â€” working together on your own PC.**

Add as many members as you like, in any mix: all Muse, all Gemini, all ChatGPT, all Claude, or a blend of every provider. Give each member a name and a role, put them in a group, and let them work in parallel on a local project folder â€” no server, no relay, no pairing code. Install SYNERA, sign in to your own accounts, pick a folder, and the team starts working on that PC.

[Download the Windows installer](https://github.com/anggaset1705/synera/releases/latest) Â· [Bahasa Indonesia](README.id.md) Â· [Contributing](CONTRIBUTING.en.md) Â· [Development](DEVELOPMENT.md)

> **Release 1.0.9:** a stability and reliability release on top of the first stable 1.0.0/1.0.1 line. Since 1.0.1 SYNERA gained performance work against lag, skill modes (Automatic / Manual / Hybrid / Disabled) with custom skills and roles, provider/account switching without deleting the member, compact read **and** write task handling for accounts with small message limits, context reuse, Design Studio turn recovery and binding to an existing artboard, a Master gate receipt fix, and an integrated live run completed end to end on the owner PC. The workspace covers **Overview, Chat, Members, Project, Design Studio, Skills, Activity, and Settings** in light or dark theme, in English or Indonesian. Provider control stays language-independent - structural selectors first, multilingual label fallbacks (including German) second. The app version matches the release, and the official installer ships **21 built-in skills** that are active on first open (the skill pack itself is not in this repository). Honest limits are listed below - please read them before installing. Full notes: [docs/release-notes-v1.0.9.md](docs/release-notes-v1.0.9.md).

SYNERA is an independent community project. It is **not an official product** of Muse, OpenAI, Google, or Anthropic. Follow each provider's account terms and permissions.

## Screenshots

Screenshots below are the real workspace from the previous public release set; they show the layout, not every 1.0.9 detail.

Overview â€” workspace status and recent activity:

![SYNERA overview](docs/screenshots/overview.png)

Group chat with the whole team:

![SYNERA group chat](docs/screenshots/group-chat.png)

Direct message with a member, with the **Open native chat** button next to **Work on project**:

![SYNERA direct message](docs/screenshots/direct-message.png)

Members, each with a provider, role, and connection status:

![SYNERA members](docs/screenshots/members.png)

Project â€” the local folder, work board, and verified progress:

![SYNERA project](docs/screenshots/project.png)

Design Studio â€” members designing in parallel on one infinite canvas, each with their own cursor and artboard:

![SYNERA Design Studio](docs/screenshots/design-studio.png)

Skills â€” built-in and installed `SKILL.md` skills, each switchable:

![SYNERA skills](docs/screenshots/skills.png)

Activity â€” the evidence log behind every status line:

![SYNERA activity](docs/screenshots/activity.png)

Settings â€” theme, language, automation, and updates:

![SYNERA settings](docs/screenshots/settings.png)

Dark theme, English interface:

![SYNERA dark theme](docs/screenshots/dark-theme.png)

## Features

### Any mix of AI accounts

- Add members from **Muse, ChatGPT, Gemini, and Claude** in one app.
- Mix freely: a team of four Muse accounts, four Gemini accounts, four ChatGPT accounts, four Claude accounts â€” or one of each. Every member has its own browser profile and signs in manually, so SYNERA never holds your passwords.
- Each member gets a name and a role (frontend, backend, DevOps, SEO, UI/UX, QA, mobile, and so on). You decide who joins and what they do.
- A fresh install starts with no group at all â€” you create your own group and choose its members.

### Group and DM chat, built into SYNERA

- Group and direct messages use SYNERA's own clean chat. Your message is sent exactly as typed â€” no hidden context is pasted into it.
- Mentions are routing: `` `@name` `` sends the message to that member only. Everyone else stays on standby, so replies never chain into a flood.
- In a DM, once a member is signed in and connected, an **Open native chat** button appears next to **Work on project** so you can view or use the provider's original chat whenever you want. Groups stay in SYNERA chat.
- Process noise never fills the chat. Each working member shows one live status line â€” "Aldo is typingâ€¦", "Roland is workingâ€¦" â€” in the interface language you picked, and it disappears the moment they finish, are blocked, or run out of quota. Only your messages and final results become chat bubbles; the full detail lives in Activity.

### Parallel work that finishes without babysitting

- A group task is split by role and members work **at the same time**, not in turns: SEO does SEO, frontend does frontend, UI/UX does design, backend does backend.
- Handovers are directed: a member who finishes names the next one (`` `@Aldo` backend is done ``), the integrator merges the parts, runs the local test, and QA sends anything wrong back to its owner.
- SYNERA's supervisor holds the whole job: a message that fails to land is resent, a stalled member is reminded, and a failure is reported with the exact break point instead of silent hanging. You do not have to ask "is it done yet?" to keep the team moving.
- Results are verified before they are called done â€” files are read back and checked, and the verified summary is what counts, not a member's claim.

### Design Studio â€” parallel design on an infinite canvas, now with eyes and code sync

- A full design editor inside SYNERA: infinite canvas with pan, zoom, fit-to-screen, minimap, snap grid and alignment guides, and Desktop / Tablet / Mobile artboards side by side. An empty canvas stays empty until work starts; frames appear as members create them.
- Your Muse, ChatGPT, Gemini, and Claude members design **at the same time** on the same canvas through SYNERA's internal Canvas Tool API â€” no extra API key, and no fighting over one Windows mouse. One member builds the landing page, another the desktop dashboard, another the mobile screens, another the design system and review.
- Every member has their own coloured cursor, name, and live activity on the canvas ("Creating frame", "Adding text", "Reviewing design"), so you can see who is editing what. Element locks stop members overwriting each other, while other artboards keep moving in parallel.
- **Members see their own design.** After drawing, a member receives a real render of the artboard and fixes what is visibly wrong; the master reviews the same image before approving (at most two repair rounds). Each render carries a random code in its top band that only exists in the image, so a member that never opened the image is caught and its judgement discarded. Findings appear under **Inspect > Image review** as clickable items that highlight the area on the canvas. This can be switched off in **Settings > Automation**.
- **Design and code stay in sync.** The Code tab links one artboard to one HTML/CSS page in the project folder â€” generated from the design, linked to an existing page, or the other way round. Elements and tags are matched through `data-synera-id`, changes flow both ways, conflicts wait for your choice, and the last five syncs can be undone. **Compare images** screenshots the design and the finished page and reports how much they differ.
- You stay in control: edit the canvas yourself while members work, pause a member, or take over their part at any time. Member status is honest â€” Working only while they truly work, Standby otherwise.
- A **shared design system**: colour palette, typography, spacing, radius, shadows, and breakpoints as design tokens. Change a token and every element using it follows. Components are reusable across artboards.
- **Design to code**: export real, runnable code â€” HTML/CSS/JS, React TSX components, Tailwind, SVG, PNG, and design tokens JSON â€” into your project folder's `design-export/`, then preview it on localhost and compare it with the canvas. Not a screenshot: code you can run and edit.
- How to use it: open **Design Studio**, create artboards or just instruct the group in chat â€” "Team, build the app ecosystem: Roland landing, SOUKLE dashboard, Baskara mobile, Aldo design system and review." Designs autosave locally and survive closing the app, with undo/redo and change history. Full guide: [docs/design-studio.md](docs/design-studio.md).

### Skills â€” 21 built in, plus your own

- The official installer ships **21 built-in skills** (master orchestrator, project manager, system architect, frontend, backend, mobile, desktop, database, UI/UX, AI automation, API integration, SEO, ASO/marketing, DevOps, cybersecurity, QA, performance, code review, documentation, and more). They are seeded once on first open and are active immediately. The skill pack is part of the installer only â€” it is **not in this repository**, so a build from public source simply starts without built-in skills.
- Seeding respects you afterwards: a built-in skill you delete stays deleted, one you switch off stays off, and your edits are never overwritten by an update or a restart.
- Install more skills three ways: upload a skill folder / `SKILL.md` / ZIP yourself in the **Skills** menu, send a ZIP in chat and tell a member to install it, or tell a member to search GitHub for a skill â€” SYNERA downloads it and stages it for your approval before it activates.
- A skill is a folder with `SKILL.md` plus any supporting files, stored locally in SYNERA. Skills from members, ZIPs, and search always wait for owner approval; you can switch each skill on or off and remove it. Sensitive files (`.env`, keys, credentials) are never copied in, and SYNERA never executes skill scripts itself.
- Matching is automatic: when a task runs, SYNERA matches the task against installed skill names, descriptions, and triggers, and inserts the matching skill rules into that member's task instruction. Your chat stays clean â€” you see your task and the result, not a pasted wall of rules. Force one with "use skill <name>" or `` `@skill:<name>` ``. Full guide: [docs/skills.md](docs/skills.md).

### Provider control that does not depend on UI language

- Members drive the providers' web chats, and those chats can be in any language. SYNERA finds the send button, stop button, upload control, and composer **structurally first** (stable test ids and scoped controls), with multilingual label fallbacks â€” English, Indonesian, German, French, Spanish, Portuguese, Japanese, Korean, Chinese, Arabic â€” only where structure is not enough.
- This came from a real report: in v0.14.4 a user with a German Gemini interface could not send at all. Normal sending in the German UI was confirmed working by that reporter. On 1.0.1 their read-only file task worked, but a small write task still blocked before Send. Since then the compact path covers read **and** write tasks, the composer is refilled in stages and verified before sending, and context is reused instead of resent in full. That work is in 1.0.9 and tested locally, including a Gemini write task with exact-content readback - but it is **not** claimed fixed for the reporter until they retest this release. See Honest limits.

### Quota-saving auto reasoning

- For providers with a model/reasoning picker (ChatGPT, Gemini, Claude), SYNERA reads the options that actually appear in that account's web chat â€” no hard-coded model list â€” and picks what is enough for the task: light tasks get the fastest option, medium tasks the middle, heavy tasks the strongest. When quota runs low, it steps down.
- You can cap each member's ceiling (Low / Medium / High); auto reasoning never goes above your cap. Muse members are untouched â€” there is no picker to drive.

### Local PC control, per member, no relay

- Members can work directly on your PC: PowerShell, reading and writing files, screenshots, opening apps, clicking, typing, file dialogs, Docker, and localhost tests.
- Permissions are per member: **one project folder**, **full access**, or **chat only**. The safe default is a single folder with sensitive files (`.env`, SSH keys, credentials) blocked. A member who tries to write outside the allowed folder is rejected and logged.
- Everything runs locally. There is no relay server and no pairing code: install SYNERA on a PC and the team works on that PC.
- SYNERA recognises the project folder you selected for each DM or group and answers folder questions itself, truthfully, instead of letting a member guess from stale memory.

### A visible browser the members can drive

- SYNERA provides its own browser that members drive live. A command like "open the browser, go to a site, and tell me if login is needed" puts **one Browser card** in chat â€” status **Working**, live preview, **Open tab** â€” and the window stays hidden until you click Open tab. The same card updates in place from preparing to preview to final status.
- Members really drive it step by step, visible in the preview: the address is typed, the site opens, links are clicked, search boxes are clicked and the search is typed, forms are filled, files uploaded. They keep working until the goal of your command is reached â€” **Done** only then, never just because the first page loaded.
- When they hit a login, password, one-time code, captcha, or approval only you can give, the card shows **Needs help** and the member tells you naturally, in their own words, what the page is asking for. You click Open tab and enter it yourself â€” the member never holds your password or code â€” then hand it back and they continue to completion.
- **Take over** any time with **Open tab**: the member stops driving and the card shows "Taken over by owner". Press **Hand back to member** and they resume from exactly where the page was left.

### Project intelligence and quality gates (opt-in)

- For a clean, attached Git checkout, SYNERA can share your committed project documents (README, roadmap, blueprint, architecture, quality policy) with the team under explicit permission, freeze them during the run, and work in isolated parallel files with a separate reviewer. See [docs/PROJECT-INTELLIGENCE.md](docs/PROJECT-INTELLIGENCE.md).
- A committed `synera-quality.json` policy can require assertions, owner Node tests, a declared Node build, static Chromium preview checks at mobile and desktop sizes, and a secret scan â€” all checked at the exact integrated revision before a local review branch is published for your approval. No automatic push, merge, or deployment. See [docs/QUALITY-GATES-V2.md](docs/QUALITY-GATES-V2.md).
- An opt-in production workflow runs owner tests/builds in a pinned local Docker image (no network, non-root, read-only) with declarative web-interaction checks and five owner review attestations before local publication, with explicit rollback. See [docs/PRODUCTION-WORKFLOW.md](docs/PRODUCTION-WORKFLOW.md). These gates are evidence, not a blanket certification â€” their documents state the limits plainly.

### Comfort and updates

- **Dark and light theme**, and an **English / Indonesian / Simplified Chinese** interface â€” menus, panels, notifications, and live status lines all follow your choice. Member replies follow the language you write in.
- Overview, Chat, Members, Project, Design Studio, Skills, Activity, and Settings in one window. The machinery works behind the scenes and Activity keeps the evidence.
- **In-app updates:** a badge on the bell shows when a new version is available; updating installs silently, the app restarts, and your data stays intact. The version shown in the app always matches the release it came from.

## What changed since 1.0.1 (v1.0.2-v1.0.9)

- **Performance:** work against lag / "Not Responding" during long team jobs, with queue and engine health kept visible in Activity.
- **Skills and roles:** skill modes Automatic / Manual / Hybrid (default) / Disabled, custom skills, and custom roles; matching is recorded so a task shows which skill rules were applied.
- **Provider switching:** change a member's provider or account without deleting the member, keeping its name, role, and place in the team.
- **Compact file tasks:** when a provider account accepts only a short message, read and write tasks fall back to a compact prompt; the full task text is verified in the composer before Send is pressed, and a truncated draft is never sent.
- **Context reuse:** repeated project context is reused instead of being resent in full on every turn.
- **Design Studio recovery:** an interrupted design turn can recover, and follow-up work binds to the existing artboard instead of starting a duplicate.
- **Master gate:** the orchestrator's approval receipt handling was fixed so a completed gate decision is recorded and acted on.
- **Integrated live run:** a full team job was run live to completion on the owner PC with the production 1.0.9 build.
## Getting started

1. Download `SYNERA_1.0.9_x64-setup.exe` from [Releases](https://github.com/anggaset1705/synera/releases/latest) and install it. Windows may warn because the installer is not code-signed yet; compare the download with the official release asset. Official installer SHA-256: `550c19a27e408912f778951550e38be599cdca0b69d673dc292d3c48a588d5ff` (30,530,009 bytes).
2. Open SYNERA and add your first member: pick a provider (Muse, ChatGPT, Gemini, or Claude), give them a name and a role, and sign in manually in the window that opens.
3. Add more members in any mix, then create your own group and choose who is in it.
4. Select a project folder for the group or a DM, set each member's PC permission (start with one folder), and give the team a task â€” or just chat.

## How a team task flows

1. You describe the job in the group, naming members or roles.
2. Members start their parts in parallel, each in their own area so files never collide. A part that truly depends on another member's result waits; everything else keeps moving.
3. Finished parts are handed over with mentions (`` `@name` ``). The integrator merges, tests on localhost, and QA checks the result; anything wrong goes back to its owner.
4. SYNERA verifies the evidence, the supervisor retries anything that stalls, and the final verified report lands in chat when everything passes.

## Honest limits

- **Windows only** for now (Tauri + WebView2). No macOS or Linux installer.
- **The installer is not code-signed yet.** Windows SmartScreen may warn; verify the download against the official release asset and its SHA-256 digest.
- **ChatGPT and Claude members are not yet live-proven by the owner**, who currently runs Muse and Gemini accounts day to day. The adapters exist and are covered by automated tests, but treat ChatGPT/Claude behaviour as less proven and report what you see.
- From issue #1: normal sending in a **German Gemini interface** was confirmed working by the reporter, and on 1.0.1 reading a local file worked while a small write task still blocked before Send. 1.0.9 carries the compact read/write path, staged composer refill with verification, and context reuse, tested locally - until the reporter retests this release in their German-UI Windows VM, issue #1 is **not** claimed fixed.
- A 24-hour soak run of the production 1.0.9 build started 2027-01-01 16:57 WIB and was still running when this release was prepared; it completes no earlier than 2027-01-02 16:57 WIB. Results will be reported honestly if anything fails.
- You sign in to each provider yourself. SYNERA does not bypass logins, quotas, or provider limits â€” if an account runs out of quota, SYNERA reports it and that member's status line disappears instead of hanging.
- Members drive the providers' web chats, so provider interface changes can break a flow until SYNERA is updated.
- PC control is powerful. Keep permissions at one folder unless you trust a member with more, and review Activity for what was done.
- The 21 built-in skills ship in the official installer only and are not in this repository; a build from public source starts with no built-in skills (you can install your own).

## Build and contribute

See [DEVELOPMENT.md](DEVELOPMENT.md) for building from source and [CONTRIBUTING.en.md](CONTRIBUTING.en.md) for contributing. SYNERA is MIT licensed; see [LICENSE](LICENSE).

Release notes for this version: [docs/release-notes-v1.0.9.md](docs/release-notes-v1.0.9.md). Previous: [docs/release-notes-v1.0.1.md](docs/release-notes-v1.0.1.md).
