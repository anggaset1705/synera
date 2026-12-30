# SYNERA v1.0.0 — first stable release

SYNERA is one Windows desktop app for a whole team of AI accounts — Muse,
ChatGPT, Gemini, and Claude — working together on your own PC. No server, no
relay, no pairing code: install it, sign in to your own accounts, pick a
project folder, and the team works on that PC.

Download `SYNERA_1.0.0_x64-setup.exe` below. Existing users: the bell in the
top bar shows a badge when this update is available — updating installs
silently, SYNERA restarts, and your data stays intact.

## What is in 1.0.0

### A complete workspace

- **Overview, Chat, Members, Project, Design Studio, Skills, Activity, and
  Settings** in one window, in light or dark theme, with an English or
  Indonesian interface. Menus, panels, notifications, and live status lines
  all follow your language choice.
- Group and DM chat built into SYNERA. Mentions are routing: `` `@name` ``
  sends a message to that member only, everyone else stays on standby. In a
  DM, **Open native chat** sits next to **Work on project** so you can use
  the provider's original chat whenever you want.
- Members work in parallel by role, hand over with mentions
  (`` `@Aldo` backend is done ``), and the supervisor resends messages that
  fail to land, nudges stalled members, and reports failures with the exact
  break point. Results are verified before they are called done.
- The version shown in the app always matches the release, and the
  **Automation toggles in Settings are active and changeable**.

### Design Studio, strengthened

- Members design in parallel on one infinite canvas — Desktop / Tablet /
  Mobile artboards, per-member cursors and live activity, element locks, a
  shared design system of tokens, and design-to-code export (HTML/CSS/JS,
  React TSX, Tailwind, SVG, PNG, tokens JSON) into `design-export/`.
- **Members now see their own design.** After drawing, a member receives a
  real render of the artboard and fixes what is visibly wrong; the master
  reviews the same image before approving, at most two repair rounds. Each
  render carries a random code that only exists in the image, so a member
  that never opened it is caught and its judgement discarded. Findings are
  clickable under **Inspect > Image review**. Switchable in
  **Settings > Automation**.
- **Design and code stay in sync.** The Code tab links an artboard to a
  project HTML/CSS page in both directions (matched via `data-synera-id`),
  conflicts wait for your choice, the last five syncs can be undone, and
  **Compare images** reports how much the design and the finished page
  differ.

### Skills that actually seed

- The official installer ships **21 built-in skills** (master orchestrator,
  project manager, system architect, frontend, backend, mobile, desktop,
  database, UI/UX, AI automation, API integration, SEO, ASO/marketing,
  DevOps, cybersecurity, QA, performance, code review, documentation, and
  more), active on first open. The skill pack lives in the installer only —
  it is not in the public repository, so a build from source starts without
  built-in skills.
- An audit before this release found that the seeding call existed but the
  seeding method did not, so the built-in skills silently never installed on
  a clean setup. That is fixed and covered by tests: first open seeds all
  21 enabled; a built-in skill you delete stays deleted, one you switch off
  stays off, and your edits are never overwritten. Sensitive files
  (`.env`, keys, credentials) are never copied in.
- Your own skills still install three ways — upload a folder / `SKILL.md` /
  ZIP in the **Skills** menu, send a ZIP in chat, or ask a member to search
  GitHub (`` `@Roland` install this skill ``) — with owner approval before
  anything from a member activates. Matching skills are picked automatically
  per task; force one with "use skill <name>" or `` `@skill:<name>` ``.

### Provider control in any UI language

- Send, stop, upload, and composer controls are found **structurally first**
  (stable test ids, scoped controls), with multilingual label fallbacks —
  including German — only where structure is not enough. A provider UI in
  another language no longer breaks sending.
- This answers issue #1: normal sending in a **German Gemini interface**
  was confirmed working by the reporter in v0.14.4. Their **local file
  task** still blocked twice with `COMPOSER_CHANGED` in that version.
  1.0.0 carries further work on composer handling (a provider may clear or
  re-mount its editor after the text was verified) and on file-task mode,
  and the reporter has been asked to retest on 1.0.0. Until that retest
  passes, we do **not** claim the file-task block is fixed.

### Quota-saving auto reasoning

- For ChatGPT, Gemini, and Claude, SYNERA reads the model/reasoning options
  that actually appear in that account's web chat and picks what is enough
  for the task — light tasks fastest, heavy tasks strongest, stepping down
  when quota runs low. Your per-member cap (Low / Medium / High) is never
  exceeded. Muse members are untouched.

### Live member browser, PC control, updates

- One **Browser card** in chat with live preview and **Open tab**; the
  window stays hidden until you open it. Members drive step by step until
  the goal is reached, ask for help naturally at logins/codes/captchas, and
  you can take over and hand back at any time.
- Per-member PC permissions: **one project folder** (safe default,
  sensitive files blocked), **full access**, or **chat only**. Everything
  runs locally; a fresh install starts with no group.
- **In-app updates** with a badge on the bell; updating is silent and your
  data stays intact.

### Project intelligence and quality gates (opt-in)

- For a clean Git checkout: share committed project documents with the team
  under explicit permission, work in isolated parallel files with a
  separate reviewer, and gate publication on a committed
  `synera-quality.json` policy — assertions, owner Node tests, a declared
  Node build, static Chromium preview checks, and a secret scan, all at the
  exact integrated revision. An opt-in production workflow adds a pinned
  local Docker image (no network, non-root, read-only), declarative
  web-interaction checks, five owner review attestations, and explicit
  rollback. No automatic push, merge, or deployment. See
  `docs/PROJECT-INTELLIGENCE.md`, `docs/QUALITY-GATES-V2.md`, and
  `docs/PRODUCTION-WORKFLOW.md` — including their stated limits; these
  gates are evidence, not a blanket certification.

## Honest limits

- **Windows only** (Tauri + WebView2). No macOS or Linux installer.
- **The installer is not code-signed yet.** SmartScreen may warn; verify
  the download against the official release asset and the SHA-256 digest
  GitHub shows.
- **ChatGPT and Claude members are not yet live-proven by the owner**, who
  runs Muse and Gemini accounts day to day. The adapters exist and are
  covered by automated tests, but treat ChatGPT/Claude behaviour as less
  proven — reports from real accounts are very welcome.
- The issue #1 local file task (`COMPOSER_CHANGED`) is **not claimed
  fixed**; see above. A retest on 1.0.0 has been requested.
- You sign in to each provider yourself. SYNERA does not bypass logins,
  quotas, or provider limits, and provider interface changes can break a
  flow until SYNERA is updated.
- PC control is powerful. Keep permissions at one folder unless you trust a
  member with more, and review Activity for what was done.

SYNERA is an independent community project, not an official product of
Muse, OpenAI, Google, or Anthropic. MIT licensed; source and issues on
GitHub.
