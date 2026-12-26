# SYNERA Skills

Skills are real `SKILL.md` folders installed into SYNERA. When a task runs,
SYNERA matches the task against installed skills and inserts the matching
rules into that member's task instruction. Your chat stays clean: you see
your task and the result, not a pasted wall of rules.

## Built-in skills

The SYNERA installer carries 21 built-in specialist skills (a master
orchestrator plus 20 specialists). They are installed and active on first
run, matched automatically like any other skill, and can be switched off
or removed in the **Skills** menu. Updates never overwrite your changes:
a built-in skill you removed stays removed, and one you edited stays as
you left it. The built-in skill pack is bundled with the installer only;
it is not part of this repository, so a from-source build starts without
it.

## Install a skill — three ways

1. **Upload it yourself.** Open the **Skills** menu and choose
   **Install skill**, then pick a skill folder, a `SKILL.md` file, or a ZIP.
   Your own upload activates immediately.
2. **Send a ZIP in chat.** Attach the ZIP and write e.g.
   `@Roland pasang skill ini` ("install this skill"). SYNERA unpacks it and
   stages it in the Skills menu for your approval.
3. **Ask a member to search.** Write e.g. `cari skill frontend design di
   github lalu pasang` ("search GitHub for a frontend design skill and
   install it"), or give the same instruction as a project task. The member
   searches, SYNERA downloads the skill from GitHub, and it waits for your
   approval. You can also paste a GitHub or ZIP link in the Skills menu.

Skills installed by members, from ZIPs, or from search **always wait for
owner approval** before they activate. Approve or reject them in the
**Skills** menu. Each installed skill can be switched on or off and removed.

## How matching works

- SYNERA compares the task text with each enabled skill's name,
  description, and trigger lines (`Gunakan saat: ...` / `Use when: ...`).
- Up to three matching skills are inserted into the member's instruction
  for chat tasks and project tasks alike.
- Force one skill with `pakai skill <name>`, `use skill <name>`, or
  `@skill:<name>` in the task.
- A switched-off skill is never matched. Install a skill, give a matching
  task, and the result follows the skill; switch it off and the same task
  returns to normal.

## Skill folder format

```text
my-skill/
  SKILL.md          (required)
  references/       (optional supporting files)
  scripts/          (optional; SYNERA stores but never runs them itself)
```

`SKILL.md` frontmatter:

```markdown
---
name: my-skill
description: What this skill is for, in one line
---
# My Skill
Gunakan saat: kata pemicu tugas ini
Rules the member must follow...
```

## Safety

- Skill folders are stored locally in SYNERA's app data (`skills/`).
- Sensitive files (`.env`, keys, credentials) are never copied in.
- ZIP path traversal and oversized packages are rejected.
- SYNERA never executes skill scripts itself; a member can only run
  commands within the PC-control permission you already gave them.
- Review a skill before approving it: an approved skill is instructions
  your members will follow.
