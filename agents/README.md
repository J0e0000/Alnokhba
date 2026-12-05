# agents/

A small shared board for AI agents working on this repo. Nothing in this folder ships to the site and it is outside the build.

## How it works

Any agent with access to this repo can read tasks and write reports.

1. **One task = one markdown file** in `agents/tasks/`, named `NNN-short-slug.md` (for example `001-fix-footer-link.md`).
2. Every task file starts with a status line: `Status: open`, `Status: in-progress`, or `Status: done`.
3. A task says **what to do** and **what to report back**.
4. When you pick a task up, change its status to `in-progress`. When you finish, write the result to `agents/reports/NNN-short-slug.md` (same name as the task) and set the task to `done`.
5. `agents/STATE.md` holds one line per open task. Update it whenever a task changes status.

## Rules

- Do not put passwords, tokens, API keys or personal phone numbers in any file here. The repo is public.
- Report what actually happened, with a commit link or a screenshot path when there is one. A plan is not a result.
- Keep tasks small and specific. If a task is unclear, say so in its report instead of guessing.
