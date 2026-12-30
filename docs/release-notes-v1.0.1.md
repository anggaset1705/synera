# SYNERA v1.0.1 — Stability & Localization Fix

Download `SYNERA_1.0.1_x64-setup.exe` below. Existing users: the bell in the
top bar shows a badge when this update is available — updating installs
silently, SYNERA restarts, and your data stays intact.

## Fixed

- Reduced the internal prompt for simple Gemini read-only local file tasks
  and self-review, so a short task such as "Read docs/plan.md and count the
  tasks. Change nothing." no longer carries an unnecessarily large payload.
- Hardened composer verification for temporarily partial Gemini text. A
  truncated or changed draft is never sent and there is no blind retry; a
  partially visible payload is no longer reported as a confirmed account
  length limit.
- Preserved the explicit file-task mode instead of escalating it to
  development/visual based on wording.
- Corrected Rust intent recognition for coordinated English prohibitions
  such as "Do not modify files, run scripts, use the terminal, or commit."
- Unified translations for known notifications, confirmation dialogs, task
  status and Activity summaries in English/Indonesian. Original diagnostic
  text remains accessible separately.
- Added read-only provider session health diagnostics; safety guards and
  historical send journals are retained.

## Verified

- 103/103 R2 gateway regression suites passed; two focused Rust intent
  tests passed.
- Live Gemini read-only job completed the reporter's exact task locally:
  counted three tasks, clean Git repository before and after.
- Live Gemini file creation job completed in files mode with exact content,
  readback/hash and self-review; original file and Git HEAD unchanged.
- Live Muse member read-only audit and self-review passed.
- Native EN/ID Activity round-trip, Project and Design Studio navigation
  checked.

## Honest limits

- Issue #1 is **not claimed fixed** until the reporter retests in their
  isolated Windows VM with the German Gemini UI. The compact prompt covers
  simple read-only file tasks; larger or more complex tasks on an account
  with a small message limit can still block.
- Not every provider/notification combination was exercised live. ChatGPT
  and Claude members remain less live-proven by the owner than Muse and
  Gemini.
- Windows only (Tauri + WebView2). The installer is not code-signed yet;
  verify the download against the official release asset and the SHA-256
  digest GitHub shows.
- The official installer ships 21 built-in skills active on first open; the
  skill pack lives in the installer only and is not in this repository.

SYNERA is an independent community project, not an official product of
Muse, OpenAI, Google, or Anthropic. MIT licensed.
