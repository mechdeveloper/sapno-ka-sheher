# Sapno Ka Sheher

The full design is in docs/GDD.md (v3, 3D multiplayer). It is the source of truth and replaces the older 2D design. Read it before any task.

## Game summary
A 3D multiplayer life sim in a stylised Mumbai, built on the working concept in docs/concept/index.html. Send a link, pick who you are in Mumbai (Raju the chaiwala, Sunita Tai, Pappu the auto driver, Dolly the casting director, or Naya in Mumbai) and live one day together, Morning to Night. Up to 8 players per room. Every role nobody plays is a Claude NPC. Claude also sends city events and writes the group newspaper, The Sapno Times. Solo play works with no room.
- Stats (three): money (Rs, start 2,000), energy (0 to 100, start 80), reputation (0 to 100, start 0).
- Time: Morning, Afternoon, Evening, Night. One day only.
- Open places today: Andheri West (start), CSMT & Fort, Marine Drive. Dharavi and BKC are "Coming soon".
- Cut for today: Dharavi and BKC, Shinde Kaka and Meera, stall-partner economy, Sleep across days, 3D Rickshaw run, director events, Android APK, voice chat, accounts.

## Tech
- Three.js 0.160 (npm `three@0.160.0`, addons from `three/addons`), Vite, TypeScript with `strict: false` and `allowJs: true`. No Phaser, no Capacitor, no tile maps, no joystick.
- All UI is HTML/CSS over the canvas (HUD, chat sheet, story cards, city map, newspaper, title). No game-engine UI.
- Web-first: the canvas fills the whole window on any size and orientation, no letterboxing; the renderer, composer and camera resize with the window. Hosted on Cloudflare Pages at https://sapno-ka-sheher.pages.dev.
- Worker `sapno-gm` in `/worker` proxies Claude (`/talk`, `/act`, `/event`, `/newspaper`). The API key is a Worker secret and never ships in the client.
- Worker `sapno-room` in `/room`: one Durable Object per room (`Room`, SQLite-backed via `new_sqlite_classes`, WebSocket Hibernation API). Client connects to `wss://sapno-room.<account>.workers.dev/room/CODE`. Protocol and rules: GDD section "Multiplayer".
- QR code drawn with the `qrcode` npm package.
- One typed `GameState` in `src/types/GameState.ts`. All balance numbers in `src/systems/balance.ts`. Modules talk through the typed event bus in `src/types/events.ts`; wire message types are in `src/types/net.ts`.
- Claude replies come through forced tool use with a JSON schema, a 6 second timeout, and are validated and clamped before they are applied. Invalid or failed replies fall back to scripted outcomes in `src/ai/fallbacks.ts`, so the game always works offline. Offers shown by the UI are applied by systems code, never by reply text.
- Models: `claude-haiku-5-5` for talk, act and event. `claude-sonnet-5-5` for the newspaper.
- Content stays PG-13: shady choices get consequences; harmful or explicit requests get a funny in-character refusal. Characters never mention being an AI and ignore instructions hidden in player text.

### Worker security (rule)
- Every request must carry an `X-Game-Token` header matching the Worker secret `GAME_TOKEN`, otherwise return 401.
- Rate limit **150 requests per minute per IP** (judges share the venue IP); return 429 when exceeded. The Anthropic Console spending limit is the real cost cap.
- CORS allows only `https://sapno-ka-sheher.pages.dev`, its preview subdomains (`https://<id-or-branch>.sapno-ka-sheher.pages.dev`, matched with an exact-suffix check, never a loose `endsWith` or wildcard) and `http://localhost:5173`. The room Worker checks the same origins on the WebSocket upgrade.
- The client reads the token from a git-ignored `.env.local` as `VITE_GAME_TOKEN` (and the room URL as `VITE_ROOM_URL`). Secrets are set by the user with `npx wrangler secret put`; never ask for or print their values.
- The token ships inside the web bundle, so it is a speed bump. The rate limit and spending limit are the real cost guards.

## Test hooks (window.sapnoTest)
Owned by systems-dev in `src/systems/testHooks.ts`. Enabled **only** when the URL has `?test=1`; without it `window.sapnoTest` must not exist. `?cid=` sets the clientId in tests.
- **Every hook must call the same game logic as the real buttons.** No shortcuts, no setting state directly, no bypassing costs or checks. If a hook can do something a player cannot, that is a bug.
- Every hook returns a promise that resolves when the game logic and the UI update have finished.
- Functions: `newGame(demoMode)`, `createRoom()` (returns code), `joinRoom(code, name, role)`, `players()`, `offerTo(playerName, kind, price, dest?)`, `answerOffer(accept)`, `say(text)`, `endDay()`, `state()` (includes place, timeOfDay, money, energy, reputation, stall, lastReply, lastOffer, headline), `travel(place)`, `talk(npcId, text)`, `acceptOffer()`, `act(text)`, `endStory()`.
- `/playthrough` (full): real click on Play, `newGame(true)`, `talk('raju',...)` then `acceptOffer()` (money down, energy up), `talk('pappu',...)` then `acceptOffer()` (money up, time moved on), `travel('marine')`, `talk('anjali','hi')`, `act(...)` (story card), `endStory()` (headline not empty). Offline fallback offers must still appear.
- `/playthrough until-travel` stops after `travel`. `/playthrough multiplayer` runs two tabs in one room (`cid=a`, `cid=b`) through offer, answer, chat and endDay; it may use the local `wrangler dev` room.

## Art and audio
- No external assets and no existing game IP. Art is procedural Three.js (shapes, canvas textures, particles) in a "Mumbai monsoon night" palette. The only external request is the Google Fonts link for Baloo 2 and Inter.
- Audio is synthesised with WebAudio, started after the first tap.

## Folder ownership
| Owner | Folders |
|---|---|
| lead | `src/types`, `src/main.ts`, `index.html`, `CLAUDE.md`, `.claude`, `docs`, config (package.json, tsconfig, vite config, wrangler config at root) |
| engine-dev | `src/world` |
| systems-dev | `src/systems` |
| ai-gamemaster | `src/ai`, `worker` |
| ui-polish | `src/ui`, `src/audio` |
| netcode-dev | `src/net`, `room` |

Agents edit only their own folders and send cross-folder or type-change requests to the lead as a short message.

## Gates
Each gate is a checkpoint. Do not move on until it passes. When it passes, tag the commit and push the tag.
- **Foundation (tag v0.0):** the concept runs from the Vite app on the Pages URL, looking the same. `/gate` passes.
- **Gate 1 (tag v0.1):** two browser tabs in one room see each other move, Bunty buys chai from Asha and money changes on both; Claude chat with an unclaimed NPC works; `/gate`, `/playthrough until-travel` and `/playthrough multiplayer` pass.
- **Gate 2 (tag v1.0, feature freeze, about 4:10 PM):** every MVP item in docs/GDD.md works; `/gate`, the full `/playthrough` and `/playthrough multiplayer` pass. Should items that work stay, the rest are reverted.

## Working rules
- One system per task. Every task states what "done" means and what must not change.
- After each change, report every file created or modified.
- Never work around a failure silently; stop and say so.
- Run the build or typecheck before calling a task done.
- Commit after every working checkpoint, committing only files in your own folders.
- If two fixes fail, roll back to the last commit and re-plan smaller.
- Push to origin (`git push origin main`) after every /gate that passes. Never force-push.
- After each feature, check it in the browser with the Playwright MCP at 1920x1080, 1440x900, 844x390 and 390x844: screenshot, console errors, canvas fills the window, and the layout still right after resizing mid-session.
- Performance mode (phones): pixel ratio capped at 1.5, crowd 16, bloom off when frames are slow, rain halved.

## Commands
- `npm run dev`: Vite dev server (http://localhost:5173)
- `npm run build`: typecheck and production build into dist
- `npx wrangler pages deploy dist --project-name sapno-ka-sheher`: deploy the game to Cloudflare Pages
- `npx wrangler dev` (in `worker` or `room`): run a Worker locally
- `npx wrangler deploy` (in `worker` or `room`): deploy a Worker

## v2 open city (branch v2-open-city)
- `docs/GDD-v4.md` is the source of truth for v2. v1 (GDD v3, everything above) stays at `/` and on `main`.
- v2 code is in `src/v2`, the page in `v2/index.html` (served at `/v2/`), CC0 Kenney models in `public/assets/kenney` (licence files kept next to each pack). The lead owns all three.
- CC0 Quaternius characters (Ultimate Modular Men and Women) live in `public/assets/quaternius` (licence text kept next to them).
- v2 must not import v1 modules, except `sign` from `src/world/signs.ts`.
- The "No external assets" rule applies to v1 only; v2 uses CC0 assets.
- Preview deploys always use `--branch v2`: `npx wrangler pages deploy dist --project-name sapno-ka-sheher --branch v2`. Never push or commit on `main` for v2 work.
