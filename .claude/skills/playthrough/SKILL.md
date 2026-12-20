---
name: playthrough
description: Scripted end-to-end playthrough of Sapno Ka Sheher through window.sapnoTest, checked step by step with screenshots. "/playthrough" is the full solo run, "/playthrough until-travel" stops after travel (Gate 1), "/playthrough multiplayer" runs two tabs in one room. Use at the gates or any time you need proof the core loop works.
argument-hint: [until-travel | multiplayer]
allowed-tools: Bash(lsof *) Bash(curl -s *) Bash(sleep *) Bash(npm run dev *) Read Grep Glob mcp__playwright__*
---

# playthrough

Argument: $ARGUMENTS

- Contains `multiplayer`: run the **Multiplayer run** below only.
- Contains `until-travel`: run Solo steps 0 to 5 (step 5 is `travel`), then stop and report a partial run ("until-travel").
- Otherwise: run all Solo steps.

Do not edit any files. This skill only runs the game and reports. Take screenshots with the Playwright tool only.

## Setup
1. **Dev server on 5173.** Check `lsof -ti tcp:5173 -sTCP:LISTEN`. If nothing is listening, start `npm run dev -- --port 5173 --strictPort` in the background (run_in_background) and poll `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173` once a second for up to 20 seconds until it returns 200. If it never comes up, stop and report that. Leave the server running afterwards; never stop one you did not start.
2. **Learn the field names.** Read `src/types/GameState.ts` and the hook contract in CLAUDE.md ("Test hooks"). Use the real field names. Never guess: if a field you need is missing from `state()`, that is a failure (see below).
3. `browser_resize` to **1440x900**, then `browser_navigate` to `http://localhost:5173/?test=1`. Wait up to 5 seconds for the title screen.
4. **Check the hooks exist:** `browser_evaluate` with `() => typeof window.sapnoTest`. If it is not `"object"`, say plainly "window.sapnoTest is missing" (and that `?test=1` was used) and **stop**. Do not work around it.

## Solo steps
Run hooks with `browser_evaluate`, using async functions and `await` (hooks return promises; `talk` and `act` may take several seconds, allow up to 30 s). After every step read `await window.sapnoTest.state()` and compare with the state before. Collect console errors with `browser_console_messages` whenever a step fails.

| # | Action | Expected |
|---|---|---|
| 0 | Screenshot the title screen. Click **Play solo** with a **real mouse click** (DOM element: `browser_click`). Do not use `sapnoTest` for this click. | Title goes away and the 3D world shows (screenshot). Proves real input works. |
| 1 | `newGame(true)` | Demo mode game starts at Andheri West, Morning, money 2000 (or the starting value in balance.ts), energy 80. |
| 2 | `talk('raju','one cutting chai please')` then `acceptOffer()` | A reply is shown (`lastReply` not empty) and `lastOffer` is the chai offer. After accepting, money is lower and energy higher than before. |
| 3 | `talk('pappu','any auto shift for me?')` then `acceptOffer()` | Money higher after, and the time of day moved on one slot. |
| 4 | Screenshot the world (HUD shows the new numbers). | HUD matches `state()`. |
| 5 | `travel('marine')` | `state().place` is `marine`; the trip screen "Agli station: Marine Drive" appeared and went away. Screenshot. |
| 6 | `talk('anjali','hi')` | `lastReply` is not empty. |
| 7 | `act('I sing on Marine Drive for tips')` | A story card is shown (return value or state holds non-empty text). Offline fallback counts as a pass; note whether Claude or the fallback answered. |
| 8 | `endStory()` | `state().headline` is a non-empty string; screenshot the newspaper. |

With the offline fallback, offers must still appear, so the run must pass without Claude.

## Multiplayer run
Use two Playwright tabs (`browser_tabs`). Prefer the deployed room (`VITE_ROOM_URL`); if it is not up, use the local `wrangler dev` room from the `room` folder (start it in the background if not running, and say that you did).
1. Tab A: `/?test=1&cid=a` at 1440x900. `createRoom()` returns a 4-letter code. `joinRoom(code,'Asha','raju')`.
2. Tab B: `/?test=1&cid=b&room=CODE` (resize to 390x844). `joinRoom(code,'Bunty','naya')`.
3. Both tabs: `players()` lists 2 players. Screenshot both.
4. Tab A: `offerTo('Bunty','chai',10)`. Tab B: `answerOffer(true)`.
5. Money: B is 10 lower and A is 10 higher, on **both** tabs' `state()` and HUD.
6. Tab B: `say('kya haal')`. The text shows as a chat bubble on tab A (screenshot).
7. Tab A: `endDay()`. Both tabs show a non-empty `state().headline`. Screenshot both.

## Failure rule
Stop at the **first** failing step. For it include: what was called, the state before and after (relevant fields only), console errors from `browser_console_messages`, and a screenshot.

## Report
A table: **step | expected | actual | pass/fail** for every step that ran, then:
- Which run it was (full, until-travel partial, multiplayer) and whether it stopped at a failure (which step).
- Console errors (verbatim, or "none").
- Which screenshots were taken.
- Whether talk, act and the newspaper used Claude or the offline fallback, and whether the room was deployed or local.
