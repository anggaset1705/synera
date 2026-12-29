# SYNERA 0.11.0 — Project Intelligence and Quality Gates

## Separation of responsibilities
SYNERA's operational rules live in its own runtime and skills. User documentation lives in the user-selected Git repository. SYNERA does not replace, overwrite, or create the user's documents automatically.

## Start a project
1. Select a specific clean, attached Git checkout in a group room. Assign one Muse Master Orchestrator and a separate reviewer.
2. Use Isolated parallel files. Enable Share project documents and run quality gates. The app asks permission to share the tracked canonical documents and task/handoff data with the chosen providers.
3. Canonical filenames are recognized at the repository root or directly inside docs/: README.md, roadmap.md, blueprint.md, architecture.md, technical-specification.md, api-documentation.md, database-blueprint.md, coding-standards.md, decisions.md and synera-quality.json. Matching is case-insensitive. Only committed versions are recognized, not untracked drafts. Total shared limit 28,000 UTF-8 bytes; 12,000 per document. Keep sensitive values outside all shared documents. Secret scanning is heuristic only.
4. Documentation and declared owner test files are frozen during the run. Update them yourself and commit before a new run. A project context digest identifies the baseline revision and document hashes. Dependencies receive verified commit and file receipt metadata, not unchecked agent reports. The scheduler blocks a stale handoff.
5. The per-project event index stores run/review/approval metadata outside the source checkout. Matching earlier approved revisions can be included as context. Other project history and stale approvals are not authoritative. It is not a vector database or unrestricted conversation memory.

## Quality policy
Use one of synera-quality.json or docs/synera-quality.json. Commit it in the baseline before starting. Schema 1 accepts:
- assertions: up to 50 objects with op exists, contains, sha256, or json-equals; path relative to source, value as needed; JSON pointer for json-equals.
- nodeTests: optional list (up to 10) of tests/*.test.cjs, .test.js or .test.mjs. These files must be tracked at baseline. For Node tests explicitly enable the trusted test option. Each test runs directly via node:test using a separate copy of the exact candidate and TAP reporting. No automatic installation, terminal commands, or AI-chosen executable. Node permission mode and minimal environment are used; this is NOT a complete OS/network sandbox. Only trusted projects. Tests need no uncommitted dependencies, and cannot spawn child processes or access external files in the intended permission model. Copy limits: 2,000 files, 100 MiB. Each test file timeout 30s. A test may fail if dependency paths are blocked; such failures do not count as passes.
- requiredReviews: optional unique names functional, build, visual, performance, security. Before publishing a review branch, the owner must record pass/fail and non-sensitive evidence for each exact revision. These are owner attestations, not automatically validated test results.

Static quality gates check changed files for conflict markers, secret heuristics, and strict JSON / JavaScript syntax where applicable. A failing integration gate rolls the affected managed batch back. Final checks include owner assertions and authorized Node tests. Independent reviewer must read all changed files and approve the exact integration head. Visual, build, performance, and full security verification are not automated in this release.

## Approve review branch
When review_ready and configured evidence gates pass, explicitly approve in Project. SYNERA rechecks the clean source branch, exact integrated head, static tests, context and test evidence. It creates a new local synera/review-<run-id> branch at the reviewed commit. No checkout, force push or automatic merge. If approval is interrupted, inspect its journal; no blind retry. The original active checkout stays unchanged. Owner can merge the review branch using normal Git after inspecting it; any revert of a source merge remains an owner operation.

## Limitations
One isolated project at a time. Git/text files only. No automatic build, browser visual QA, OS sandbox, or deployment. No guarantee that a model follows a specification; software gates enforce only the checks listed here. The explicit opt-out retains the earlier structural-only isolated mode. Uncertain provider requests are never automatically replayed.

## Update in 0.12.0
This document describes the original 0.11.0 flow. For the current opt-in Node build, static Chromium QA, retained evidence, local owner-approved source apply and history-preserving rollback, see QUALITY-GATES-V2.md. These new gates extend rather than replace the original context and owner evidence rules. A confirmed malformed worker JSON reply may receive one new-nonce format correction; no rejected action is applied, and unconfirmed sends are never retried.
