# Sapno Ka Sheher — game design document (v3, 3D multiplayer)

**This version replaces everything earlier.** The game is a 3D **multiplayer** browser game built on the working concept in `docs/concept/index.html`. We enter **Track 2: social multiplayer you can share by link**. Build day: Sunday 20 Dec 2026, Claude Game House Mumbai. Everything is built today with Claude Code.

## Pitch

**Sapno Ka Sheher ("City of Dreams") is a 3D multiplayer life sim: send a link, your friends join from their phones, each plays a Mumbai character (the chaiwala, the auto driver, the casting director) and you live one day in the same city together. Every character nobody plays is run by Claude, and Claude narrates the city.**

One line for judges: *"Send a link, pick who you are in Mumbai, and live one day together. Whoever isn't a player is Claude."*

Pillars:
0. **Play together.** One room link, up to 8 players, each a real Mumbai role with a job that only works with other players.
1. **Walk Mumbai.** Street-level 3D: shopfronts with Hindi and English signs, crowds with umbrellas, autos, BEST buses, a local train, string lights, rain.
2. **People talk back.** Every named character and every shopkeeper is a Claude-powered conversation with memory.
3. **Mumbai moments as conversations.** Haggling with an auto driver, a Bollywood audition, chai gossip, a stall deal: all run through the same chat system.
4. **Never broken.** Every Claude call has an offline fallback.

Platform: web, full window, any screen (laptop and phone, landscape and portrait). Hosted on Cloudflare Pages: https://sapno-ka-sheher.pages.dev. Judges scan the room QR code shown on the laptop and join the same city on their own phones. Solo play still works with no room.

## What the player does (first 90 seconds)

1. Title screen: rainy skyline, three buttons: **Create a city** (host), **Join** (code box), **Play solo**. Opening a link with `?room=CODE` goes straight to joining.
2. **Create a city** gives a 4-letter room code (for example `CHAI`) and a big QR code + link `https://sapno-ka-sheher.pages.dev/?room=CHAI`.
3. Each player types a name and **picks a character**: Raju (chaiwala), Sunita Tai (vada pav), Pappu (auto driver), Dolly (casting director), or **Naya in Mumbai** (newcomer, any number of players). A taken role is greyed out with the player's name.
4. Everyone spawns in Andheri West at Morning with ₹2,000. You see the other players walking with name tags over their heads and an icon of their role.
5. Tap another player to open a small player card: **Chat** (speech bubble over your head, 80 characters, or quick chips "Kya haal?", "Chai milegi?", "Chalo!") and your role's action (**Sell chai**, **Sell vada pav**, **Offer ride**, **Audition**). The other player gets an offer card and taps Accept or Decline; money moves on both screens at once.
6. Characters nobody plays stay Claude NPCs with their offers, as in solo play. Claude also sends **city events** to the whole room every few minutes.
7. The host taps **End the day**: Claude writes one front page of *The Sapno Times* about everyone in the room, shown on every phone.

## Tech stack and starting point

- **Three.js 0.160** (npm `three@0.160.0`, with `three/addons` for EffectComposer, RenderPass, UnrealBloomPass, OutputPass), **Vite**, **TypeScript** with `strict: false` and `allowJs: true` so concept code can be moved over quickly.
- **All UI is HTML/CSS over the canvas** (HUD, chat sheet, story cards, city map, newspaper, title). No game-engine UI.
- **Start from `docs/concept/index.html`.** Foundation splits it into modules; it does not rewrite it. Its world, people, camera, minimap, city map, time of day and monsoon toggle are the base.
- **Cloudflare Worker `sapno-gm`** in `/worker` proxies Claude. The API key is a Worker secret, never in the client.
- **Cloudflare Worker `sapno-room`** in `/room` with one **Durable Object per room** (`Room`, SQLite-backed via a `new_sqlite_classes` migration, which works on the Workers Free plan), using the WebSocket Hibernation API. Client connects to `wss://sapno-room.<account>.workers.dev/room/CODE`.
- QR code drawn with the `qrcode` npm package.
- One typed `GameState` in `src/types/GameState.ts`. All numbers in `src/systems/balance.ts`.

## Folder ownership (agent team)

| Owner | Folders | Owns |
|---|---|---|
| lead | `src/types`, `src/main.ts`, `index.html`, `CLAUDE.md`, `.claude`, `docs`, config | GameState, event bus, wiring modules together, merges, gates |
| engine-dev | `src/world` | remote player avatars (role outfit, name tag, smooth movement from net positions, tap target), renderer, bloom, places and buildings, people and animation, vehicles, train, rain, time-of-day lighting, camera and input, minimap, city map and travel screen, NPC placement and speech bubbles, shop signs as tappable targets |
| systems-dev | `src/systems` | stats, day and time slots, actions and their costs, offers applied to state, stall economy, save/load (localStorage), demo saves, `window.sapnoTest` hooks |
| ai-gamemaster | `src/ai`, `worker` | Worker endpoints `/act`, `/talk`, `/newspaper`, prompts, personas, tool schemas, validation, clamps, timeouts, offline fallbacks, NPC memory |
| ui-polish | `src/ui`, `src/audio` | title screen with Create / Join / Solo, room code and QR screen, name and role picker, HUD, chat sheet and offer buttons, player card, incoming offer card, action box and chips, story cards, End the day and newspaper screen, sound, performance-mode toggle |
| netcode-dev | `src/net`, `room` | the `sapno-room` Worker and `Room` Durable Object, room protocol, role claims, server-side money for room players, offers between players, position sync and smoothing data, reconnect, city event timer, group newspaper collection |

Each agent edits only its own folders. Cross-folder needs go to the lead as a short request. Modules talk through a small typed event bus in `src/types/events.ts` (lead-owned).

## Multiplayer (the core of v3)

**Room protocol** (JSON over one WebSocket, every message under 1 KB, at most 20 messages per second per socket, all types in `src/types/net.ts`, lead-owned):

| Client → room | Room → clients |
|---|---|
| `join {clientId, name, role}` | `welcome {you, players[], roles taken, money ledger}` or `reject {reason}` |
| `pos {place, x, z, heading, moving}` at 10 Hz, only while moving | `pos` relayed to others |
| `chat {text}` (80 chars) | `chat {from, text}` |
| `offer {to, kind, price, dest?}` | `offer {id, from, kind, price, dest?}` to the target only |
| `answer {offerId, accept}` | `deal {offerId, from, to, kind, price, effects}` to both, or `declined` |
| `travel {place}` | `travel` relayed |
| `logline {text}` | — (room keeps each player's life log) |
| `end_day` (host only) | `day_over {logs}` to the host, then `newspaper {...}` relayed to all |
| — | `event {title, text, effects}` city events, `left {clientId}` |

**Rules the room enforces (server-authoritative):** one player per named role; max 8 players; the room holds money, energy and reputation for every player in the room, and the client's `GameState` mirrors the room's numbers; a deal only goes through if the buyer has the money; prices 1–5,000; offers expire after 20 seconds; a player who drops keeps their role for 60 seconds (reconnect with the same `clientId` from localStorage, or `?cid=` in tests); the first player is host, and host passes to the next player if they leave. Origin must be the Pages URL, its previews or `localhost:5173`.

**Player roles and their action on another player:**
| Role | Action | Deal |
|---|---|---|
| Raju | Sell chai | buyer −₹10 to Raju, buyer energy +10 |
| Sunita Tai | Sell vada pav | buyer −₹20 to Sunita, buyer energy +15 |
| Pappu | Offer ride (Pappu types the price and picks the place) | passenger pays Pappu; both travel to the place |
| Dolly | Audition | target types a filmy line; Dolly taps a score 1–10; 7+ pays the actor ₹3,000 from the city and reputation +10, Dolly gets reputation +3 |
| Naya in Mumbai | — | earns from Claude NPC jobs (`stall_shift` from an unclaimed NPC, `/act`), spends with players |

A role that no player has taken is a Claude NPC with the persona and offers below. When a player takes a role, that NPC disappears from the street.

**City events:** every 3 minutes the room's alarm asks the host's client to fetch one from `POST /event` on `sapno-gm` (Claude writes it from the room's recent deals) and broadcasts it; offline it picks from 10 scripted events in `src/ai/fallbacks.ts` (for example "Monsoon hits Andheri: rides cost double for 2 minutes", "Film shoot at the Studio Gate: auditions pay ₹5,000").

**Shared newspaper:** `POST /newspaper` gets `{mode: "group", players: [{name, role, money, reputation, log}]}` and writes one front page about everyone (headline, story up to 150 words, one pull quote per player up to 4).

**Smoothness:** avatars interpolate 100 ms behind the latest position; players in other places are hidden; positions are not sent while standing still.

## Stats and time

Three stats: **money** (₹, start 2,000), **energy** (0–100, start 80), **reputation** (0–100, start 0).

Time of day is the day cycle: **Morning → Afternoon → Evening → Night**, using the concept's lighting presets. Working a job or completing a deal moves time on one slot. Chatting is free. The game is **one day**: at Night the solo player or the host ends the day and gets the newspaper. Time in a room is shared and moves on every 4 minutes (Morning, Afternoon, Evening, Night), driven by the room. The **Monsoon** toggle stays as a weather switch, and is also randomly on for some evenings.

| Action | Effect |
|---|---|
| Cutting chai (Raju) | −₹10, energy +10 |
| Vada pav (Sunita Tai) | −₹20, energy +15 |
| Auto shift (offer from Pappu) | +₹600, energy −25, one slot |
| Help at Raju's stall (offer) | +₹400, energy −20, reputation +3, one slot |
| Bollywood audition (Film Studio Gate) | Claude scores the line 1–10; 7+ = cast as an extra: +₹3,000, reputation +10, one slot |
| Train to another place | −₹10, energy −5 |

Demo mode on the title screen multiplies income by 3.

## Places (the city map)

All five exist in the concept, but **only three are open today: Andheri West, CSMT & Fort and Marine Drive.** Dharavi and BKC show on the city map as "Coming soon". Characters are placed by engine-dev near a matching shop:

| Place | Look (from the concept) | Characters |
|---|---|---|
| Andheri West (start) | colourful chawls, string lights, train bridge | **Raju** (chaiwala), **Sunita Tai** (vada pav), **Pappu** (auto driver), **Dolly** (casting director) at the Film Studio Gate |
| CSMT & Fort | stone buildings, station dome and towers | **Farokh uncle**, Irani cafe owner |
| Marine Drive | sea, tetrapods, Queen's Necklace at night | **Anjali**, aspiring actress |

Shopkeepers: tapping any shop sign opens a short chat with that shop (persona built from the shop name and place).

## Claude in the game

All calls go through the Worker with forced tool use, a JSON schema, validation and clamps in the client, a 6-second timeout and an offline fallback.

- **`POST /talk`** (`claude-haiku-5-5`): `{npcId, persona, memories (up to 6), state summary, playerText}` → `{reply (1–2 lines, Indian English with light Hinglish), relationship_change −5..5, memory_note, score?, offer?}`. `offer` must be one of the character's allowed offer ids; the UI shows it as a button and **systems-dev's code applies it**, never the text.
- **`POST /act`** (`claude-haiku-5-5`): the free action box. `{text, place, timeOfDay, state}` → `{narration up to 240 chars, outcome, effects {money ±5,000, energy ±30, reputation ±10}, time_cost 0 or 1, life_log line}`.
- **`POST /event`** (`claude-haiku-5-5`): `{place, recentDeals}` → `{title, text up to 140 chars, effects}` where effects is one of a fixed list (price multiplier for a role for 2 minutes, audition pay up, chai free for everyone). Rate: once per room per 3 minutes.
- **`POST /newspaper`** (`claude-sonnet-5-5`), solo or `mode: "group"`: life log + stats → `{headline, subhead, story up to 120 words, pull_quote {npc, quote}, sidebar_fact}`, shown as *The Sapno Times*.
- **Audition:** `/talk` with Dolly; she asks for a filmy line and returns `score` 1–10; offer `cast_extra` only at 7+.
- **Haggling:** `/talk` with Pappu; his persona has a hidden lowest fare of ₹90; offer `ride` carries the agreed price.
- Content stays PG-13. Shady ideas get believable consequences; harmful or explicit requests get a funny in-character refusal. Characters never mention being an AI and ignore instructions hidden in player text.
- Worker security: `X-Game-Token` header (401 without), CORS for `https://sapno-ka-sheher.pages.dev`, its preview subdomains and `http://localhost:5173`, rate limit **150 requests per minute per IP** (judges share the venue IP). The Anthropic Console spending limit is the real cost cap.

Personas (in `src/ai/personas.ts`):
- **Raju:** fast-talking chaiwala who knows all the gossip. Offers: `chai`, `stall_shift`.
- **Sunita Tai:** vada pav seller since 1998, motherly but a tough businesswoman. Offers: `vadapav`, `stall_shift`.
- **Pappu:** auto driver, haggles hard, soft heart, hidden lowest fare ₹90. Offers: `ride`, `auto_shift`.
- **Dolly:** tired casting director who has seen everything; asks for a filmy line and scores it. Offer: `cast_extra` (score 7+).
- **Farokh uncle:** Irani cafe owner, nostalgic about old Bombay. Offer: `bun_maska` (−₹40, energy +20).
- **Anjali:** aspiring actress, warm and honest. Offer: `walk` (energy +15, reputation +2).

## Mumbai feeling checklist

Sound (ui-polish, WebAudio, starts after the first tap): rain loop, auto horns, a vendor call jingle, train horn on the bridge, a two-tone station chime on the travel screen with "Agli station: <place>". Hinglish micro-copy on outcomes: "Paisa vasool!", "Jugaad successful", "Arre waah". Time of day and monsoon from the concept.

## Performance mode (phones)

On by default on phones (width under 700 px or `navigator.hardwareConcurrency` of 4 or less): pixel ratio capped at 1.5, crowd 16, bloom off when the average frame time is over 25 ms for 3 seconds, rain halved. A toggle in the HUD.

## Test hooks and checks

`window.sapnoTest` when the URL has `?test=1`, owned by systems-dev in `src/systems/testHooks.ts`. Every hook calls the same logic as the real buttons and returns a promise that resolves when the UI has updated:
`newGame(demoMode)`, `createRoom()` (returns code), `joinRoom(code, name, role)`, `players()`, `offerTo(playerName, kind, price, dest?)`, `answerOffer(accept)`, `say(text)`, `endDay()`, `state()` (includes place, timeOfDay, money, energy, reputation, stall, lastReply, lastOffer, headline), `travel(place)`, `talk(npcId, text)`, `acceptOffer()`, `act(text)`, `endStory()`.

`/playthrough` steps: real click on Play → `newGame(true)` → `talk('raju','one cutting chai please')` then `acceptOffer()` (money down, energy up) → `talk('pappu','any auto shift for me?')` then `acceptOffer()` (money up, time of day moved on) → `travel('marine')` (place is marine) → `talk('anjali','hi')` (reply not empty) → `act('I sing on Marine Drive for tips')` (story card shown) → `endStory()` (headline not empty). With the offline fallback, offers must still appear so the run passes without Claude. `/playthrough until-travel` stops after `travel`.

`/playthrough multiplayer`: tab A opens `/?test=1&cid=a` → `createRoom()` → `joinRoom(code,'Asha','raju')`; tab B opens `/?test=1&cid=b&room=CODE` → `joinRoom(code,'Bunty','naya')`; both see 2 players → A `offerTo('Bunty','chai',10)` → B `answerOffer(true)` → B's money −10 and A's +10 on both screens → B `say('kya haal')` shows on A → A `endDay()` → both show a headline. The run uses the local `wrangler dev` room if the deployed one is not up yet.

## Scope

**MVP (by Gate 2):**
- [ ] Concept world running from the Vite app, deployed on Pages, smooth on a phone in performance mode
- [ ] Create / Join / Solo, room code + QR, role picker with taken roles greyed
- [ ] Up to 8 players see each other move with name tags; chat bubbles
- [ ] Sell chai, sell vada pav, offer ride, audition between players, money server-side
- [ ] Unclaimed roles stay Claude NPCs; city events every 3 minutes
- [ ] Group Sapno Times on End the day
- [ ] Title screen and arrival prompt with 3 chips
- [ ] HUD: money, energy, reputation, time of day, players in the room, End my story (solo) / End the day (host)
- [ ] Claude chat with unclaimed NPCs (Raju, Sunita Tai, Pappu, Dolly) and Farokh uncle and Anjali, with offers that change stats
- [ ] Action box through `/act`
- [ ] Travel by city map with the "Agli station" screen
- [ ] The Sapno Times written by Claude, template as offline fallback
- [ ] Sound layer
- [ ] `/gate` and `/playthrough` pass

**Should:** reconnect within 60 seconds, shop chats through Claude, Claude-written city events (scripted ones are MVP), monsoon on some evenings, emoji reactions.

**Cut for today:** Dharavi and BKC, Shinde Kaka and Meera, the stall-partner economy and Sleep across days (the game is one day, Morning to Night), the 3D Rickshaw run, director events, Android APK, voice chat, accounts.

## Build plan (from 2:30 PM)

| Time | Phase | Gate |
|---|---|---|
| 2:30–2:55 | Foundation (lead alone): fix tooling, port the concept into Vite modules, deploy | The concept runs from the Vite app on the Pages URL, looking the same |
| 2:55–3:50 | Wave 1: five teammates in parallel (netcode-dev added) | Gate 1: two browser tabs in one room see each other move, Bunty buys chai from Asha and money changes on both; Claude chat with an unclaimed NPC works; `/playthrough until-travel` and `/playthrough multiplayer` pass |
| 3:50–4:10 | Wave 2: finish MVP, then Should items; qa-playtester bug-bashes | Gate 2 at 4:10: full `/playthrough` passes, feature freeze |
| 4:10–4:20 | Demo prep: fixes only, final deploy, backup video, rehearse | QR works on two phones |

Ask the organisers when demos start, and move the freeze to 15 minutes before.

## Demo script (3 minutes)

| Time | What happens | What you say |
|---|---|---|
| 0:00–0:20 | Laptop full screen on Andheri at Morning, Create a city → room CHAI with its QR code | "Send a link, pick who you are in Mumbai, and live one day together. Built from scratch today with Claude Code." |
| 0:20–1:10 | Judges scan, pick roles (someone is Raju, someone is Pappu, someone is Dolly); their avatars appear on the big screen | "Whoever isn't a player is Claude, in character, with memory." |
| 1:10–2:00 | A judge sells chai to another; Pappu haggles a ride to Marine Drive; Dolly auditions someone | "Every deal is real money in the room, on every phone at once." |
| 2:00–2:20 | A city event lands: "Monsoon hits Andheri, rides cost double" | "Claude is the city: it watches what you do and throws events at you." |
| 2:20–3:00 | End the day → one Sapno Times front page about everyone in the room | "And Claude writes your day together as tomorrow's front page." |

Backup: a recorded video of two phones playing, in case the venue Wi-Fi blocks WebSockets.

## Prompts (paste into Claude Code in ~/claude/cgh20dec/sapno-ka-sheher)

Foundation is unchanged (see the design doc). Wave 1 and Wave 2 for v3:

**Wave 1 (after Foundation's /gate passes, auto mode)**

```text
Foundation is done (tag v0.0). docs/GDD.md is now v3 (3D multiplayer): read it fully, it replaces v2. First, as lead, in this order: commit docs/GDD.md as "docs: GDD v3 multiplayer"; create .claude/agents/netcode-dev.md (owns src/net and room only: the sapno-room Worker with one Room Durable Object per room code, SQLite-backed via new_sqlite_classes, WebSocket Hibernation API, the protocol and rules in the GDD section "Multiplayer"); add netcode-dev and the new ui-polish and engine-dev duties to the ownership table in CLAUDE.md; write src/types/net.ts with every message type from the protocol table and extend src/types/GameState.ts (room code, clientId, isHost, players, my role) and src/types/events.ts (net.welcome, net.players, net.pos, net.chat, net.offer, net.deal, net.event, net.newspaper). Commit.
Then start Wave 1 as an agent team: spawn netcode-dev, engine-dev, systems-dev, ai-gamemaster and ui-polish with their agent definitions, named exactly that, each working only in its own folders and talking through the event bus. Type or event changes go to you, the lead.
- netcode-dev: the sapno-room Worker in room/ and src/net/client.ts (connect, join, send at 10 Hz while moving, reconnect with clientId), every rule in the GDD (role claims, max 8, server-side money, offers expire after 20 s, host handover, origin check, 1 KB and 20 messages per second caps, city event alarm every 3 minutes, room time of day every 4 minutes). Deploy it with npx wrangler deploy and put the wss URL in .env.local as VITE_ROOM_URL.
- ai-gamemaster: Worker sapno-gm with /talk, /act, /event and /newspaper (solo and group mode) as the GDD describes, claude-haiku-5-5 for talk, act and event, claude-sonnet-5-5 for the newspaper, forced tool use, validation, clamps, 6-second timeout, offline fallbacks in src/ai/fallbacks.ts including 10 scripted city events, the 6 personas with allowed offers. Security: X-Game-Token, CORS for https://sapno-ka-sheher.pages.dev, its preview subdomains and http://localhost:5173, 150 requests per minute per IP. Generate a fresh GAME_TOKEN into .env.local and tell me exactly when to run npx wrangler secret put ANTHROPIC_API_KEY and npx wrangler secret put GAME_TOKEN in the worker folder myself.
- systems-dev: stats, shared time of day, every offer and deal kind applied to state, GameState mirroring the room's numbers when in a room, solo mode unchanged, the full window.sapnoTest hooks from the GDD including the multiplayer ones and ?cid=.
- ui-polish: title with Create a city, Join and Play solo; room code and QR screen; name and role picker with taken roles greyed; HUD with players count; player card (Chat with chips, role action, price input for rides and the place picker); incoming offer card with a 20-second ring; chat bubbles; audition scoring buttons for Dolly; city event banner; End the day and the group Sapno Times; sound.
- engine-dev: remote player avatars with role outfits, name tags and role icons, smoothed 100 ms behind, hidden when in another place, tappable; hide the NPC of any role a player has taken; place Farokh uncle at CSMT and Anjali at Marine Drive; lock Dharavi and BKC on the city map as Coming soon; performance mode.
Gate 1, done means: two browser tabs in one room see each other move with name tags, Bunty buys chai from Asha (Raju) and the money changes on both tabs, a chat bubble shows on the other tab, and Claude chat with an unclaimed NPC works. Run /gate, /playthrough until-travel and /playthrough multiplayer, then /ship and tag v0.1. Report with screenshots of both tabs. Do not start Wave 2.
```

**Wave 2 (about 3:50 PM: run /clear first, then this in auto mode)**

```text
Gate 1 passed (tag v0.1). Read CLAUDE.md and docs/GDD.md (v3 multiplayer) again. Run Wave 2 as an agent team with netcode-dev, engine-dev, systems-dev, ai-gamemaster, ui-polish and qa-playtester: finish every unticked MVP item in the GDD, then the Should items in order. qa-playtester plays a room with 3 tabs at the 4 test sizes (one tab at phone size) and sends bugs in /bug format to their owners; it also checks that one tab closing and reopening within 60 seconds keeps its role. Hard stop at 4:10 PM: anything not working by then is reverted, not fixed. Then run /gate, the full /playthrough and /playthrough multiplayer (all must pass), /ship, tag v1.0, and give me a 5-line summary of what is in the build for the demo plus the room link to open on the laptop.
```
