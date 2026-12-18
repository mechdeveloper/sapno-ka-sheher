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
- Capacitor 8 for Android, landscape, 1280x800 logical size scaled to fit.
- A Cloudflare Worker in /worker proxies the Claude API. The API key never ships in the client.
- All game state lives in one typed GameState object in src/types.
- All balance numbers live in src/systems/balance.ts.
- Claude replies come through forced tool use with a JSON schema and are validated and clamped before they are applied. Invalid or failed replies fall back to scripted outcomes, so the game always works offline.
- Models: claude-haiku-5-5 for in-game actions, NPC chat and the city director (speed). claude-sonnet-5-5 for the newspaper.
- Content stays PG-13: shady choices are allowed with consequences; extreme requests get a funny in-character refusal.

### Worker security (rule)
- Every request must carry an `X-Game-Token` header matching the Worker secret `GAME_TOKEN`, otherwise return 401.
- Per-IP limit of 30 requests per minute using the Cloudflare Workers rate limiting binding; return 429 when exceeded.
- CORS allows only `https://localhost` (Capacitor WebView) and `http://localhost:5173`.
- The client reads the token from a git-ignored `.env.local` as `VITE_GAME_TOKEN`. Secrets are set by the user with `npx wrangler secret put`; never ask for or print their values.
- The token ships inside the APK, so it is a speed bump. The rate limit is the real cost guard.

## Art and audio
- No external assets and no existing game IP.
- Art is procedural (shapes, gradients, particles, tile maps generated in code) in a "Mumbai monsoon night" palette.
- Audio is synthesised with WebAudio.

## Folder ownership
- src/core and src/scenes: engine-dev
- src/systems: systems-dev
- src/ai and worker: ai-gamemaster
- src/ui, src/fx and src/audio: ui-polish
- src/types: owned by the lead

Agents edit only their own folders and send type-change requests to the lead.

## Working rules
- One system per task.
- Every task states what "done" means and what must not change.
- After each change, report every file created or modified.
- Never work around a failure silently; stop and say so.
- Run the build or typecheck before calling a task done.
- Commit after every working checkpoint, committing only files in your own folders.
- If two fixes fail, roll back to the last commit and re-plan smaller.
- After each feature, check it in the browser with the Playwright MCP (screenshot + console errors), and on the Pad 6 via adb when asked.

## Commands
- `npm run dev` : Vite dev server
- `npm run build` : production build
- `npx cap sync android` : copy the web build into the Android project
- `npx cap run android` : build and install on the tablet
- Live reload, Wi-Fi: start `npx vite --host --port 5173`, then `npx cap run android -l --host <Mac-LAN-IP> --port 5173 --target <device-id>`. (Capacitor 8 has no `--external` flag and does not start the dev server itself.) Measured in smoke test: 2.5 to 11 s per edit. The Worker CORS allowlist does not include `http://<LAN-IP>:5173`, so Claude calls fall back to scripted outcomes in this mode.
- Live reload, USB (use if venue Wi-Fi blocks devices): start `npx vite --port 5173`, run `adb reverse tcp:5173 tcp:5173`, then `npx cap run android -l --host localhost --port 5173 --target <device-id>`. Measured in smoke test: about 1.3 s per edit, and Claude calls work (origin `http://localhost:5173` is allowed). Run `adb reverse --remove tcp:5173` when finished.
- `npx wrangler dev` : run the Worker locally
- `npx wrangler deploy` : deploy the Worker
- `adb exec-out screencap -p > shot.png` : tablet screenshot
