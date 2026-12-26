# SYNERA

**One Windows desktop app for a whole team of AI accounts — Muse, ChatGPT, Gemini, and Claude — working together on your own PC.**

Add as many members as you like, in any mix: all Muse, all Gemini, all ChatGPT, all Claude, or a blend of every provider. Give each member a name and a role, put them in a group, and let them work in parallel on a local project folder — no server, no relay, no pairing code. Install SYNERA, sign in to your own accounts, pick a folder, and the team starts working on that PC.

[Download the Windows installer](https://github.com/anggaset1705/synera/releases/latest) · [Bahasa Indonesia](README.id.md) · [Contributing](CONTRIBUTING.en.md) · [Development](DEVELOPMENT.md)

> **Release 0.6.2:** quota-saving auto reasoning for ChatGPT, Gemini, and Claude members — SYNERA reads the model/reasoning options actually shown in each member's web chat and picks a fast option for light tasks, a mid option for normal work, and the strongest only for heavy tasks, stepping down automatically as quota runs low. You can cap the highest tier per member or switch to Manual in Members. Muse members need no model or reasoning picker and are untouched. Also fixed: long member replies no longer arrive truncated and code blocks render cleanly. Proven live on the owner's Gemini member; ChatGPT and Claude use the same generic engine but are not yet live-proven because the owner currently has no accounts for them. Plus 0.6.1: 21 built-in specialist skills ship inside the installer and are installed and active on first run (master orchestrator plus project, architecture, frontend, backend, mobile, desktop, database, UI/UX, AI automation, API, SEO, ASO, DevOps, security, QA, performance, code review, and documentation specialists). Switch any of them off or remove them in the Skills menu; updates never overwrite your changes. The skill pack itself is not in this repository. Plus 0.6.0: Skills — install real SKILL.md skills (folder, ZIP, GitHub search, or ask a member to find and install one; owner approves before activation) and matching skills are picked automatically for each task. Plus Design Studio — an infinite-canvas design editor where your Muse, ChatGPT, Gemini, and Claude members design in parallel on shared artboards (landing, dashboard, mobile, design system) with live cursors, shared design tokens, and design-to-code export (HTML/CSS/JS, React, Tailwind, SVG, PNG, tokens JSON) into your project folder. Plus everything from 0.4.3: custom group and DM chat, parallel role-based work, local PC control with per-member permissions, a visible SYNERA browser with owner takeover, dark/light theme, English/Indonesian interface, and owner-confirmed member removal that discards drafts/unconfirmed messages and cleans the local session/profile. Provider web interfaces, quotas, and account permissions can change; check the actual project changes before treating a task as complete.

SYNERA is an independent community project. It is **not an official product** of Muse, OpenAI, Google, or Anthropic. Follow each provider's account terms and permissions.

## Screenshots

Direct message with a member, with the **Open native chat** button next to **Work on project**:

![SYNERA direct message](docs/screenshots/dm.png)

Group chat with the whole team:

![SYNERA group chat](docs/screenshots/group.png)

Members, each with a provider, role, and connection status:

![SYNERA members](docs/screenshots/members.png)

The SYNERA browser card inside chat, with a live preview and **Open tab**:

![SYNERA browser card](docs/screenshots/browser-card.png)

Design Studio — members designing in parallel on one infinite canvas, each with their own cursor and artboard:

![SYNERA Design Studio](docs/screenshots/design-studio.png)


Dark theme, English interface:

![SYNERA dark theme](docs/screenshots/dark.png)

## Features

### Any mix of AI accounts

- Add members from **Muse, ChatGPT, Gemini, and Claude** in one app.
- Mix freely: a team of four Muse accounts, four Gemini accounts, four ChatGPT accounts, four Claude accounts — or one of each. Every member has its own browser profile and signs in manually, so SYNERA never holds your passwords.
- Each member gets a name and a role (frontend, backend, DevOps, SEO, UI/UX, QA, mobile, and so on). You decide who joins and what they do.

### Group and DM chat, built into SYNERA

- Group and direct messages use SYNERA's own clean chat. Your message is sent exactly as typed — no hidden context is pasted into it.
- Mentions are routing: `@name` sends the message to that member only. Everyone else stays on standby, so replies never chain into a flood.
- In a DM, once a member is signed in and connected, an **Open native chat** button appears next to **Work on project** so you can view or use the provider's original chat whenever you want. Groups stay in SYNERA chat.
- Process noise never fills the chat. Each working member shows one live status line — "Aldo is typing…", "Roland is working…" — in the interface language you picked, and it disappears the moment they finish, are blocked, or run out of quota. Only your messages and final results become chat bubbles; the full detail lives in Activity.

### Parallel work that finishes without babysitting

- A group task is split by role and members work **at the same time**, not in turns: SEO does SEO, frontend does frontend, UI/UX does design, backend does backend.
- Handovers are directed: a member who finishes names the next one (`@Aldo backend is done`), the integrator merges the parts, runs the local test, and QA sends anything wrong back to its owner.
- SYNERA's supervisor holds the whole job: a message that fails to land is resent, a stalled member is reminded, and a failure is reported with the exact break point instead of silent hanging. You do not have to ask "is it done yet?" to keep the team moving.
- Results are verified before they are called done — files are read back and checked, and the verified summary is what counts, not a member's claim.

### Design Studio — parallel design on an infinite canvas

- A full design editor inside SYNERA: infinite canvas with pan, zoom, fit-to-screen, minimap, snap grid and alignment guides, and Desktop / Tablet / Mobile artboards side by side. An empty canvas stays empty until work starts; frames appear as members create them.
- Your Muse, ChatGPT, Gemini, and Claude members design **at the same time** on the same canvas through SYNERA's internal Canvas Tool API — no extra API key, and no fighting over one Windows mouse. One member builds the landing page, another the desktop dashboard, another the mobile screens, another the design system and review.
- Every member has their own coloured cursor, name, and live activity on the canvas ("Creating frame", "Adding text", "Reviewing design"), so you can see who is editing what. Element locks stop members overwriting each other, while other artboards keep moving in parallel.
- You stay in control: edit the canvas yourself while members work, pause a member, or take over their part at any time. Member status is honest — Working only while they truly work, Standby otherwise.
- A **shared design system**: colour palette, typography, spacing, radius, shadows, and breakpoints as design tokens. Change a token and every element using it follows. Components are reusable across artboards.
- **Design to code**: export real, runnable code — HTML/CSS/JS, React TSX components, Tailwind, SVG, PNG, and design tokens JSON — into your project folder's `design-export/`, then preview it on localhost and compare it with the canvas. Not a screenshot: code you can run and edit.
- How to use it: open **Design Studio**, create artboards or just instruct the group in chat — "Team, build the app ecosystem: Roland landing, SOUKLE dashboard, Baskara mobile, Aldo design system and review." Designs autosave locally and survive closing the app, with undo/redo and change history. Full guide: [docs/design-studio.md](docs/design-studio.md).

### Skills — installable SKILL.md know-how that actually runs

- The installer already carries 21 built-in specialist skills, installed and active on first run. Switch them off or remove them like any other skill; updates never overwrite your changes. upload a skill folder / `SKILL.md` / ZIP yourself in the **Skills** menu, send a ZIP in chat and tell a member to install it, or tell a member to search GitHub for a skill — SYNERA downloads it and stages it for your approval before it activates.
- A skill is a folder with `SKILL.md` plus any supporting files, stored locally in SYNERA. Skills from members, ZIPs, and search always wait for owner approval; you can switch each skill on or off and remove it.
- Matching is automatic: when a task runs, SYNERA matches the task against installed skill names, descriptions, and triggers, and inserts the matching skill rules into that member's task instruction. Your chat stays clean — you see your task and the result, not a pasted wall of rules. Force one with "use skill <name>" or `@skill:<name>`.
- It is not decoration: install a skill, give a matching task, and the member's result follows the skill; switch the skill off and the same task returns to normal. Full guide: [docs/skills.md](docs/skills.md).

### Local PC control, per member, no relay

- Members can work directly on your PC: PowerShell, reading and writing files, screenshots, opening apps, clicking, typing, file dialogs, Docker, and localhost tests.
- Permissions are per member: **one project folder**, **full access**, or **chat only**. The safe default is a single folder with sensitive files (`.env`, SSH keys, credentials) blocked. A member who tries to write outside the allowed folder is rejected and logged.
- Everything runs locally. There is no relay server and no pairing code: install SYNERA on a PC and the team works on that PC. A fresh install starts with no group at all — you create your own group and choose its members.
- SYNERA recognises the project folder you selected for each DM or group and answers folder questions itself, truthfully, instead of letting a member guess from stale memory.

### A visible browser the members can drive

- SYNERA provides its own browser that members drive live, Muse-style. A command like "open the browser, go to a site, and tell me if login is needed" puts **one Browser card** in chat — status **Working**, live preview, **Open tab** — and the window stays hidden until you click Open tab. The same card updates in place from preparing to preview to final status.
- Members really drive it step by step, visible in the preview: the address is typed, the site opens, links are clicked, search boxes are clicked and the search is typed, forms are filled, files uploaded. They keep working until the goal of your command is reached — **Done** only then, never just because the first page loaded.
- When they hit a login, password, one-time code, captcha, or approval only you can give, the card shows **Needs help** and the member tells you naturally, in their own words, what the page is asking for. You click Open tab and enter it yourself — the member never holds your password or code — then hand it back and they continue to completion.
- **Take over** any time with **Open tab**: the member stops driving and the card shows "Taken over by owner". Press **Hand back to member** and they resume from exactly where the page was left.

### Comfort

- **Dark and light theme** from the moon/sun icon in the top bar.
- **English and Indonesian** interface from the globe icon — menus, panels, notifications, and live status lines all follow your choice. Member replies follow the language you write in.
- Overview, Conversations, Members, Project, Design Studio, Activity, and Settings in one window. No Git menu and no manual terminal to babysit; the machinery works behind the scenes and Activity keeps the evidence.

## Getting started

1. Download `SYNERA_0.6.2_x64-setup.exe` from [Releases](https://github.com/anggaset1705/synera/releases/latest) and install it. Windows may warn because the installer is not code-signed yet; compare the download with the official release asset and the SHA-256 digest GitHub shows.
2. Open SYNERA and add your first member: pick a provider (Muse, ChatGPT, Gemini, or Claude), give them a name and a role, and sign in manually in the window that opens.
3. Add more members in any mix, then create your own group and choose who is in it.
4. Select a project folder for the group or a DM, set each member's PC permission (start with one folder), and give the team a task — or just chat.

## How a team task flows

1. You describe the job in the group, naming members or roles.
2. Members start their parts in parallel, each in their own area so files never collide. A part that truly depends on another member's result waits; everything else keeps moving.
3. Finished parts are handed over with `@mentions`. The integrator merges, tests on localhost, and QA checks the result; anything wrong goes back to its owner.
4. SYNERA verifies the evidence, the supervisor retries anything that stalls, and the final verified report lands in chat when everything passes.

## Honest limits

- **Windows only** for now (Tauri + WebView2).
- You sign in to each provider yourself. SYNERA does not bypass logins, quotas, or provider limits — if an account runs out of quota, SYNERA reports it and that member's status line disappears instead of hanging.
- Members drive the providers' web chats, so provider interface changes can break a flow until SYNERA is updated.
- PC control is powerful. Keep permissions at one folder unless you trust a member with more, and review Activity for what was done.
- Version 0.6.2 is an early release. The owner's tests cover sign-in, DM and group replies from all four providers, parallel group work, PC control within permissions, the browser card with takeover, and Design Studio acceptance on his PC: three providers created real artboards in parallel (landing, dashboard, design system, mobile), the design survived an app restart, and the exported code ran on localhost. One member was quota-blocked during that test and was reported as such. Installing on a friend's PC and the first public user are still ahead — reports are welcome.

## Build and contribute

See [DEVELOPMENT.md](DEVELOPMENT.md) for building from source and [CONTRIBUTING.en.md](CONTRIBUTING.en.md) for contributing. SYNERA is MIT licensed; see [LICENSE](LICENSE).
