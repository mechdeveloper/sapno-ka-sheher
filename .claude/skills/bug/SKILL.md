---
name: bug
description: Turn a bug description into steps, expected, actual and the owning folder, then fix only that cause. Use when someone reports something broken in the game.
argument-hint: [bug description]
allowed-tools: Read Grep Glob Edit Bash(npx tsc --noEmit) Bash(npm run build)
---

# bug

Bug report: $ARGUMENTS

## 1. Structure it
Write out:
- **Steps** to reproduce (numbered, specific: screen size, place, time of day, solo or room, what was tapped or typed).
- **Expected** result.
- **Actual** result (include any console error text from the report).
- **Owning folder:** decide from the "Folder ownership" table in CLAUDE.md. Examples: 3D scene, avatars, camera, input, minimap, city map, lighting, train: src/world; stats, time, offers applied to state, save/load, test hooks: src/systems; HUD, title, chat sheet, cards, newspaper layout, sound: src/ui or src/audio; Claude replies, prompts, personas, fallbacks, sapno-gm Worker: src/ai or worker; WebSocket, rooms, roles, server-side money, sapno-room Worker: src/net or room; shapes of data, event bus, wiring in main.ts, config: lead (src/types, src/main.ts).

If the report is too vague to write steps or find an owner, ask one short question instead of guessing.

## 2. Find the cause
Read only the files in the owning folder (plus the types they import) that relate to the bug. State the cause in one or two sentences with the file and line.

## 3. Fix only that cause
- Edit only inside the owning folder. If the cause is in someone else's folder, or in src/types or src/core/layout.ts, do not edit it: report the cause and the exact change needed so it can be sent to that owner or the lead.
- Make the smallest change that fixes the cause. No refactors, no unrelated cleanups, no new features.
- Run `npx tsc --noEmit`. If it fails twice, revert your change (`git checkout -- <file>`), stop and report what you learned.

## 4. Report
- The structured bug (steps, expected, actual, owning folder).
- Cause (file:line).
- Files changed and what changed in each, or "no change, handed to <owner>".
- Typecheck result, and how to verify (steps to repeat, or suggest `/gate`).
