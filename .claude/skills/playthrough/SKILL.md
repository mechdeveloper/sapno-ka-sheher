---
name: playthrough
description: Scripted end-to-end playthrough of Sapno Ka Sheher in demo mode through window.sapnoTest, checked step by step with screenshots. Use at Gate 1 as "/playthrough until-night" (stops after the first sleep) and the full run at Gates 2 and 3, or any time you need proof the core loop works.
argument-hint: [until-night]
allowed-tools: Bash(lsof *) Bash(curl -s *) Bash(sleep *) Bash(npm run dev *) Read Grep Glob mcp__playwright__*
---

# playthrough

Argument: $ARGUMENTS

If the argument contains `until-night`, run steps 0 to 4 (step 4 is the first `sleep()`), then stop and report that as a partial run ("until-night"). Otherwise run all steps.

Do not edit any files. This skill only runs the game and reports. Take screenshots with the Playwright tool only.

## Setup
1. **Dev server on 5173.** Check `lsof -ti tcp:5173 -sTCP:LISTEN`. If nothing is listening, start `npm run dev -- --port 5173 --strictPort` in the background (run_in_background) and poll `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173` once a second for up to 20 seconds until it returns 200. If it never comes up, stop and report that. Leave the server running afterwards; never stop one you did not start.
2. **Learn the field names.** Read the GameState type in `src/types` and the hook contract in CLAUDE.md ("Test hooks"). Use the real field names for money, hunger, day, stall, home and the active scene. Never guess a field name: if a field you need does not exist in `state()`, that is a failure (see below).
3. `browser_resize` to **1440x900**, then `browser_navigate` to `http://localhost:5173/?test=1`. Wait up to 5 seconds for the title screen.
4. **Check the hooks exist:** `browser_evaluate` with `() => typeof window.sapnoTest`. If it is not `"object"`, say plainly "window.sapnoTest is missing" (and that `?test=1` was used) and **stop**. Do not try to work around it.

## Steps
Run the hooks with `browser_evaluate`, using async functions and `await` (hooks return promises; `act` may take several seconds, allow up to 30 s). After every step, read `await window.sapnoTest.state()` and compare with the state before the step. Collect console errors with `browser_console_messages` whenever a step fails.

| # | Action | Expected |
|---|---|---|
| 0 | Take a **screenshot** of the title screen. Click the title screen's **Play** button with a **real mouse click** (if Play is a DOM element use `browser_click`; if it is drawn on the canvas, find its centre in the screenshot and click it with `browser_run_code_unsafe`: `async (page) => { await page.mouse.click(x, y); }`). Do not use `sapnoTest` for this click. | The title screen goes away and the game proceeds (screenshot and/or the active scene changes). Proves real input works. |
| 1 | `newGame(true)` | Demo mode game starts; state has day 1 and the starting money. |
| 2 | `work('auto', 1.0)` twice | Money is higher after each call than before it. |
| 3 | `eat('vadapav')` | Hunger value is higher than before (it is a fullness meter: higher is better). |
| 4 | `sleep()` | The day number advanced by 1. |
| 5 | `buyStall('andheri')` | The stall is owned, at the Andheri spot; money went down by the stall cost. Take a **screenshot** now. |
| 6 | `sleep()` twice | Day advanced by 2 and stall profit was added: the stall profit/earnings field in `state()` increased. If `state()` has no stall profit field, FAIL and name the gap. |
| 7 | `act('I buy Raju a cutting chai and ask about the best stall spots')` | A story card came back: the return value or `state()` holds a card with non-empty text. The offline fallback counts as a pass; note in the table whether it was Claude or the fallback. |
| 8 | `loadSave('demo-bandra-ready')` | Loads without error; state matches a ready-for-Bandra save (check the money or reputation the save is meant to have, from CLAUDE.md or `src/systems`). |
| 9 | `moveHome('bandra')` | `state()` shows home is Bandra, the active scene is **Newspaper**, and the newspaper headline is a non-empty string. Take a **screenshot** of the Newspaper scene. |

`until-night` runs steps 0 to 4 only; steps 5 to 9 are skipped and the report says so.

## Failure rule
Stop at the **first** failing step. Do not run later steps. For the failing step include: what was called, the state before and after (only the relevant fields), the console errors from `browser_console_messages`, and a screenshot.

## Report
Reply with a table: **step | expected | actual | pass/fail** for every step that ran, then:
- Whether it was a full run, an `until-night` partial run, or stopped at a failure (and which step).
- Console errors (verbatim, or "none").
- Which screenshots were taken (title, after buying the stall, newspaper).
- Whether `act` used Claude or the offline fallback.
