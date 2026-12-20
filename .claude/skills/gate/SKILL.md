---
name: gate
description: Full quality gate for Sapno Ka Sheher. Typechecks, builds, checks the game in the browser at 1920x1080, 1440x900, 844x390 and 390x844 with screenshots and console errors, deploys to Cloudflare Pages, and reports a pass/fail table. Use after finishing a feature or before showing the game.
allowed-tools: Bash(npx tsc --noEmit) Bash(npm run build) Bash(npm run dev *) Bash(lsof *) Bash(curl -s *) Bash(sleep *) Bash(npx wrangler pages deploy dist --project-name sapno-ka-sheher) mcp__playwright__*
---

# gate

Run these steps in order from the project root. Do not edit any files during the gate; it only checks and deploys.

## 1. Typecheck and build
1. Run `npx tsc --noEmit`.
2. Run `npm run build`.

If either fails, **stop here**. Do not start the server, do not open the browser, do not deploy. Report the first error only (file, line, message) and which step failed.

## 2. Dev server on port 5173
1. Check with `lsof -ti tcp:5173 -sTCP:LISTEN`.
2. If nothing is listening, start `npm run dev -- --port 5173 --strictPort` in the background (run_in_background) and poll `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173` every second, up to 20 seconds, until it returns 200. If it never comes up, stop and report that.
3. Leave the server running afterwards. Never stop a server you did not start.

## 3. Browser checks (Playwright MCP)
For each size in this order: **1920x1080, 1440x900, 844x390, 390x844**:
1. `browser_resize` to the size.
2. `browser_navigate` to `http://localhost:5173` (reload so the page boots at that size).
3. `browser_wait_for` about 3 seconds so the 3D scene renders.
4. `browser_take_screenshot` and look at it.
5. `browser_console_messages` (errors only) and collect them.
6. Judge the size PASS or FAIL. FAIL if: any console error, a blank or black canvas, letterbox bars (the 3D canvas must fill the whole window), scrollbars, or HUD and other HTML UI cut off or overlapping. Also resize the window mid-session (e.g. 1440x900 to 390x844) and check the canvas and UI re-layout.

Take screenshots with the Playwright tool only. Do not move or write files.

## 4. Deploy
Run `npx wrangler pages deploy dist --project-name sapno-ka-sheher` and capture the deployment URL it prints. The production URL is https://sapno-ka-sheher.pages.dev.
If wrangler reports an auth or network error, say so plainly and mark deploy FAILED. Do not run `wrangler login` and do not try another way to publish.

## 5. Report
Reply with:
- A table: size | result (PASS/FAIL) | one-line reason.
- Console errors, grouped by size, verbatim (or "none").
- Typecheck, build and deploy status.
- The Pages URL (production URL and the deployment URL from wrangler).
