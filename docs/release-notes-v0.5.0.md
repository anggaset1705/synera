# SYNERA v0.5.0 — Design Studio

Design Studio is here: an infinite-canvas design editor inside SYNERA where your Muse, ChatGPT, Gemini, and Claude members design in parallel on shared artboards.

## What's new

- **Infinite canvas** — Desktop, Tablet, and Mobile artboards side by side on one dotted canvas, with pan, zoom, fit-to-screen, minimap, snap grid, and alignment guides. An empty canvas stays empty until work starts; frames appear as members create them.
- **Parallel multi-agent design** — members design at the same time through SYNERA's internal Canvas Tool API, no extra API key and no fighting over one Windows mouse. One member builds the landing page, another the dashboard, another the mobile screens, another the design system and review.
- **Live cursors and honest status** — every member has their own coloured cursor, name, and activity on the canvas. Working only while they truly work, Standby otherwise. Element locks stop members overwriting each other while other artboards keep moving.
- **Shared design system** — colour palette, typography, spacing, radius, shadows, and breakpoints as design tokens. Change a token and every element using it follows. Components are reusable across artboards.
- **Design to code** — export real, runnable code (HTML/CSS/JS, React TSX, Tailwind, SVG, PNG, design tokens JSON) into your project folder's `design-export/`, preview on localhost, and compare with the canvas. Not a screenshot: code you can run and edit.
- **You stay in control** — edit alongside the team, pause a member, or take over any part. Designs autosave locally, survive closing the app, and keep undo/redo plus change history.
- Design Studio UI matches the rest of SYNERA, in dark/light theme and English/Indonesian.

How to use it: open **Design Studio**, create artboards or instruct the group in chat — "Team, build the app ecosystem: Roland landing, SOUKLE dashboard, Baskara mobile, Aldo design system and review." Full guide in `docs/design-studio.md`.

Acceptance-tested on the owner's PC: three providers created real artboards in parallel (landing, dashboard, design system, mobile — 4 artboards, 37 elements), the design survived an app restart, and the exported code ran on localhost. One member was quota-blocked during the test and reported as such; the rest kept working.

Download `SYNERA_0.5.0_x64-setup.exe` below. Existing users: the bell in the top bar shows a badge when this update is available — Update now installs it silently and SYNERA reopens on the new version.
