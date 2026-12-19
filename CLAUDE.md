# Sapno Ka Sheher

## Game summary
Top-down 2D life sim in a stylised Mumbai. Six districts (Colaba and CST, Dharavi, Marine Drive, Andheri, BKC, Bandra) are linked by one local-train line. The player arrives at CST with Rs 2,000 and aims for a Bandra sea-view flat.

- Stats: money, energy, hunger, happiness, reputation.
- Time slots: morning, afternoon, evening, night.
- Jobs, each a 30-40 second touch mini-game with an auto-work option:
  - Auto driver: opens at start; mini-game "Rickshaw run".
  - Call centre: unlocks at reputation 10; night slot; mini-game "Calm the caller".
  - BKC startup coder: unlocks at reputation 50; mini-game "Bug squash".
- Upgradeable vada pav stall business.
- Housing tiers: chawl, Andheri 1BHK, Bandra flat.
- A free-text "do anything" action box, resolved by Claude.
- NPCs with Claude-driven dialogue and memory: Shinde Kaka, Raju, Meera, Pinto, Anjali.
- Claude-chosen city events (the city director).
- End-of-session newspaper front page, The Sapno Times, written by Claude.

The full design is in docs/GDD.md (added on Sunday).

## Tech
- Phaser 4 + TypeScript + Vite.
- Web-first: the game runs in the browser and fills the whole window on any screen size and orientation. Hosted on Cloudflare Pages at https://sapno-ka-sheher.pages.dev (placeholder page already deployed).
- Layout: Phaser scale mode RESIZE, no letterboxing. Every scene re-lays out on resize. Layout rules live in src/core/layout.ts (owned by the lead); scenes and UI read from it and never hard-code screen sizes.
- Test sizes (Playwright MCP): 1920x1080, 1440x900, 844x390 and 390x844.
- An optional Android APK (Capacitor 8) is described at the end of this file.
- A Cloudflare Worker in /worker proxies the Claude API. The API key never ships in the client.
- All game state lives in one typed GameState object in src/types.
- All balance numbers live in src/systems/balance.ts.
- Claude replies come through forced tool use with a JSON schema and are validated and clamped before they are applied. Invalid or failed replies fall back to scripted outcomes, so the game always works offline.
- Models: claude-haiku-5-5 for in-game actions, NPC chat and the city director (speed). claude-sonnet-5-5 for the newspaper.
- Content stays PG-13: shady choices are allowed with consequences; extreme requests get a funny in-character refusal.

### Worker security (rule)
- Every request must carry an `X-Game-Token` header matching the Worker secret `GAME_TOKEN`, otherwise return 401.
- Per-IP limit of 30 requests per minute using the Cloudflare Workers rate limiting binding; return 429 when exceeded.
- CORS allows only `https://sapno-ka-sheher.pages.dev`, its preview subdomains (`https://<id-or-branch>.sapno-ka-sheher.pages.dev`, matched with an exact-suffix check, never a loose `endsWith`/wildcard) and `http://localhost:5173`. `https://localhost` (Capacitor WebView) is allowed only while the optional APK is in use.
- The client reads the token from a git-ignored `.env.local` as `VITE_GAME_TOKEN`. Secrets are set by the user with `npx wrangler secret put`; never ask for or print their values.
- The token ships inside the web bundle (and the APK, if built), so it is a speed bump. The rate limit is the real cost guard.

## Test hooks (window.sapnoTest)
Used by the /playthrough skill and the QA agent to drive the game without tapping through everything.
- Owned by systems-dev, in `src/systems/testHooks.ts`.
- Enabled **only** when the page URL has `?test=1`. Without it `window.sapnoTest` must not exist.
- **Every hook must call the same game logic as the real buttons.** No shortcuts, no setting state directly, no bypassing costs or checks. If a hook can do something a player cannot, that is a bug.
- Every hook returns a promise that resolves after the game logic and any scene change it caused have finished.
- Functions:
  - `newGame(demoMode)` start a new game (demo mode on or off)
  - `state()` JSON-safe snapshot of GameState, plus the active scene key, the stall (owned, spot, cumulative profit) and the newspaper headline when the Newspaper scene is showing
  - `goTo(district)` travel to a district
  - `work(job, score)` do a job and finish its mini-game with the given score (0 to 1); `job` is `'auto'` for the auto-work option
  - `eat(food)` eat something, e.g. `'vadapav'`
  - `sleep()` end the night and advance the day
  - `buyStall(spot)` buy the vada pav stall at a spot, e.g. `'andheri'`
  - `setPrice(rupees)` set the stall price
  - `act(text)` send free text to the "do anything" box; resolves with the story card (offline fallback counts)
  - `loadSave(name)` load a save by name, including named demo saves such as `'demo-bandra-ready'`
  - `moveHome(tier)` move to a housing tier (`'chawl'`, `'andheri'`, `'bandra'`)
- Gates: `/playthrough until-night` must pass at Gate 1. The full `/playthrough` must pass at Gates 2 and 3.

## Art and audio
- No external assets and no existing game IP.
- Art is procedural (shapes, gradients, particles, tile maps generated in code) in a "Mumbai monsoon night" palette.
- Audio is synthesised with WebAudio.

## Folder ownership
- src/core and src/scenes: engine-dev (except src/core/layout.ts, which is owned by the lead; engine-dev reads it and sends change requests)
- src/systems: systems-dev
- src/ai and worker: ai-gamemaster
- src/ui, src/fx and src/audio: ui-polish
- src/types: owned by the lead

Agents edit only their own folders and send type-change requests to the lead.

## Gates
Each gate is a checkpoint. Do not move on until it passes. When it passes, tag the commit and push the tag (`git tag v0.1 && git push origin main --tags`).
- **Gate 1 (about 2:45 PM):** one full in-game day is playable at 1440x900 and 844x390. `/gate` passes and `/playthrough until-night` passes. Tag `v0.1`.
- **Gate 2 (3:30 PM):** every MVP item in docs/GDD.md works at all 4 test sizes. `/gate` and the full `/playthrough` pass. Tag `v0.2`.
- **Gate 3 (4:05 PM):** feature freeze. Should items that work are kept and the rest are reverted. `/gate` and `/playthrough` pass. Tag `v1.0`.

## Working rules
- One system per task.
- Every task states what "done" means and what must not change.
- After each change, report every file created or modified.
- Never work around a failure silently; stop and say so.
- Run the build or typecheck before calling a task done.
- Commit after every working checkpoint, committing only files in your own folders.
- If two fixes fail, roll back to the last commit and re-plan smaller.
- Push to origin (`git push origin main`) after every /gate that passes. Never force-push.
- After each feature, check it in the browser with the Playwright MCP at all four test sizes (1920x1080, 1440x900, 844x390, 390x844): screenshot, console errors, no letterboxing, and the layout still right after resizing the window mid-session.

## Commands
- `npm run dev` : Vite dev server (http://localhost:5173)
- `npm run build` : production build into dist
- `npx wrangler pages deploy dist --project-name sapno-ka-sheher` : deploy the game to Cloudflare Pages
- `npx wrangler dev` : run the Worker locally
- `npx wrangler deploy` : deploy the Worker

## Optional extra: Android APK (Capacitor 8, only if time allows)
Landscape, wraps the same web build. The web layout rules above still apply.
- `npx cap sync android` : copy the web build into the Android project
- `npx cap run android` : build and install on the tablet
- Live reload, Wi-Fi: start `npx vite --host --port 5173`, then `npx cap run android -l --host <Mac-LAN-IP> --port 5173 --target <device-id>`. (Capacitor 8 has no `--external` flag and does not start the dev server itself.) Measured in smoke test: 2.5 to 11 s per edit. The Worker CORS allowlist does not include `http://<LAN-IP>:5173`, so Claude calls fall back to scripted outcomes in this mode.
- Live reload, USB (use if venue Wi-Fi blocks devices): start `npx vite --port 5173`, run `adb reverse tcp:5173 tcp:5173`, then `npx cap run android -l --host localhost --port 5173 --target <device-id>`. Measured in smoke test: about 1.3 s per edit, and Claude calls work (origin `http://localhost:5173` is allowed). Run `adb reverse --remove tcp:5173` when finished.
- `adb exec-out screencap -p > shot.png` : tablet screenshot
