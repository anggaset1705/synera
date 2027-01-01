# SYNERA v1.0.9 - stability, compact file tasks, skill modes

Download `SYNERA_1.0.9_x64-setup.exe` from the release assets below and
install it on Windows 10/11 x64. Existing users can also update from the
bell badge inside SYNERA once this release is published.

Official installer: 30,530,009 bytes, SHA-256
`550c19a27e408912f778951550e38be599cdca0b69d673dc292d3c48a588d5ff`.
The installer is **not code-signed yet**, so Windows SmartScreen may warn.
Verify the download against the official release asset and the SHA-256
digest GitHub shows before running it.

This release collects the local v1.0.2-v1.0.9 line that the owner tested on
their own PC before publishing. It is not a claim that everything is
finished; the honest limits below are part of the release.

## What changed since v1.0.1

- **Performance:** work against lag / "Not Responding" during long team
  jobs, with queue and engine health visible in Activity. Production
  1.0.9 on the owner PC was healthy with an empty queue (0 active /
  0 waiting) when this release was prepared.
- **Skill modes and custom roles:** Automatic / Manual / Hybrid (default)
  / Disabled skill modes, custom skills, and custom roles. Skill matching
  is recorded, so a task shows which skill rules were applied.
- **Provider/account switching:** a member's provider or account can be
  changed without deleting the member, keeping its name, role, and place
  in the team.
- **Compact read and write tasks:** when a provider account accepts only
  a short message, local file tasks fall back to a compact prompt for
  both reading and writing. The composer is refilled in stages and the
  full task text is verified before Send is pressed; a truncated draft
  is never sent. Locally this includes a Gemini write task verified by
  exact-content readback and hash.
- **Context reuse:** repeated project context is reused instead of being
  resent in full on every turn, which also keeps task packages smaller.
- **Design Studio recovery:** an interrupted design turn can recover, and
  follow-up work binds to the existing artboard instead of creating a
  duplicate.
- **Master gate receipt fix:** the orchestrator's approval receipt
  handling was fixed so a completed gate decision is recorded and acted
  on instead of stalling the job.
- **Integrated live run:** a full team job was run live to completion on
  the owner PC with the production 1.0.9 build.

## Issue #1 status

The reporter with a German Gemini interface confirmed normal sending
works, and on v1.0.1 reading a local file worked while a small write task
still blocked before Send. The compact read/write work above is the
response to that report and is tested locally, but issue #1 is **not
claimed fixed** until the reporter retests this exact release in their
isolated Windows VM with the German Gemini UI. The issue stays open until
that confirmation.

## Honest limits

- **Soak still running:** a 24-hour soak of the production 1.0.9 build
  started 2027-01-01 16:57 WIB and was still running when this release
  was prepared; it completes no earlier than 2027-01-02 16:57 WIB. Any
  failure found by it will be reported openly.
- **ChatGPT and Claude members are not yet live-proven by the owner**,
  who runs Muse and Gemini accounts day to day. Their adapters exist and
  are covered by automated tests, but treat their behaviour as less
  proven and report what you see.
- **Not code-signed:** Windows SmartScreen may warn; verify the SHA-256
  above.
- Windows only (Tauri + WebView2). No macOS or Linux installer.
- The official installer ships 21 built-in skills active on first open;
  the skill pack lives in the installer only and is not in this
  repository. A build from public source starts with no built-in skills
  (you can install your own).
- Screenshots in the README are the real workspace from the previous
  public release set; they show the layout, not every 1.0.9 detail.
- Members drive the providers' web chats, so provider interface changes
  can break a flow until SYNERA is updated. You sign in to each provider
  yourself; SYNERA does not bypass logins, quotas, or provider limits.

SYNERA is an independent community project, not an official product of
Muse, OpenAI, Google, or Anthropic. MIT licensed.
