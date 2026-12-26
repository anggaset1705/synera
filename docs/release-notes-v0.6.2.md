# SYNERA v0.6.2 — Quota-saving auto reasoning

Members on ChatGPT, Gemini, and Claude no longer burn quota on the strongest model for every task. SYNERA reads the model and reasoning options actually shown in each member's own web chat — no hardcoded model list — and picks the tier that fits the task.

## What's new

- **Auto reasoning, quota-saving:** light tasks get a fast option, normal work a mid option, and only heavy work (architecture, hard debugging, final review) gets the strongest. As remaining quota drops, SYNERA steps down a tier automatically instead of running the account dry.
- **Owner controls:** in Members, each non-Muse member can be set to quota-saving auto or Manual, with a per-member cap on the highest tier allowed.
- **Muse untouched:** Muse members need no model or reasoning picker; their reasoning is internal, so nothing changes for them.
- **Long replies fixed:** member answers no longer arrive truncated, and code blocks render cleanly instead of showing broken markup.

## Honest status

Proven live on the owner's Gemini member: a light task picked the everyday option, heavy tasks picked the deeper and code options, from the real options in that account's web chat. ChatGPT and Claude run the same generic engine and its automated tests pass, but they are **not yet live-proven** — the owner currently has no ChatGPT or Claude account to test with. The moment one is signed in, SYNERA reads that account's picker and works without an update.

The 21 built-in specialist skills from v0.6.1 still ship inside the installer and install active on first run; the skill pack itself is not in this repository.

Download `SYNERA_0.6.2_x64-setup.exe` below. Existing users: the bell in the top bar shows a badge when this update is available — Update now installs it silently and SYNERA reopens on the new version.
