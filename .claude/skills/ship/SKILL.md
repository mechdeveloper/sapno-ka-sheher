---
name: ship
description: Commit your own work, push it to origin, then run the gate. Use when a feature or fix works and is ready to checkpoint and publish. Commits only the files in the caller's owned folders from CLAUDE.md.
argument-hint: [commit message or short summary]
allowed-tools: Bash(git status *) Bash(git diff *) Bash(git add *) Bash(git commit *) Bash(git log *) Bash(git push origin *)
---

# ship

Summary from the caller (may be empty): $ARGUMENTS

## 1. Work out whose folders you commit
Read the "Folder ownership" section of CLAUDE.md. The caller is the agent or role you are running as:
- engine-dev: src/world
- systems-dev: src/systems
- ai-gamemaster: src/ai and worker
- ui-polish: src/ui and src/audio
- netcode-dev: src/net and room
- lead (the main session, or anyone not an agent): src/types, src/main.ts, index.html, CLAUDE.md, .claude, docs and root config files (package.json, tsconfig, vite config, wrangler config)

If you cannot tell which role you are, ask rather than guess.

## 2. Commit
1. `git status --short` and `git diff --stat` to see what changed.
2. Stage only files inside the caller's own folders, by explicit path (`git add src/systems`). Never `git add -A` or `git add .`.
3. If files outside the caller's folders are modified, do not stage them. List them in the final report as "not committed".
4. If nothing in the caller's folders changed, say so and go straight to step 3.
5. Commit with a clear message: an imperative one-line subject saying what changed and why, e.g. `systems: add weekly rent and eviction warning`. Use the summary above if it helps. Follow the attribution rule in the session's git instructions if there is one.

If the commit fails (hook or otherwise), stop and report the error. Do not use `--no-verify` and do not retry with different flags.

## 3. Push
Push the commit with `git push origin HEAD`. Never use `--force` or `--force-with-lease`. If the push is rejected or fails (auth, network, non-fast-forward), stop and report the error; do not pull, rebase or retry with other flags.

## 4. Gate
Run the `gate` skill (invoke it with the Skill tool, name `gate`). If the Skill tool is unavailable, tell the user to run `/gate`.

## 5. Report
The commit hash and subject, whether the push succeeded, files committed, files left uncommitted, then the gate report.
