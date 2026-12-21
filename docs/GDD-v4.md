# Sapno Ka Sheher: GDD v4 "Open City"

Branch `v2-open-city`. Code in `src/v2`, page at `/v2/`. v1 (GDD v3) stays on `main` and at `/`, unchanged.

## Vision
A GTA-style open Mumbai in the browser, on laptop and phone. Stylised-realistic (realistic human proportions, low-poly but not blocky), good to look at, fun to walk and drive around. One connected map, no loading screens, no travel menu: Andheri streets, Juhu Road, Juhu beach.

## 4-evening plan
1. **World and look (evening 1):** Andheri street grid of 4 blocks, Juhu Road, Juhu beach, day / evening / night, free-orbit camera. No gameplay. Done.
2. **Walk and drive (evening 2):** third-person character, enter and drive an auto rickshaw, simple traffic and pedestrians, collisions, minimap. See "Evening 2" below.
3. **Realism pass (evening 3):** replace the blocky Kenney buildings with code-built buildings using CC0 PBR textures from Poly Haven (plaster, brick, painted walls, wet asphalt), an HDRI sky, and wet-road reflections in the monsoon, keeping the phone performance budget.
4. **Play (evening 4):** auto driver job (pick up, drop, fare), a chai stall, one Claude NPC (reusing the `sapno-gm` Worker).

## Art direction
- Warm Mumbai colours. Monsoon-friendly palette: colours must still read under grey sky, wet roads and fog.
- Hindi and English signs: Devanagari on top, English below, font Baloo 2.
- Low-poly, flat-shaded, soft lighting: soft shadows near the camera, ACES tone mapping, gentle bloom, fog for depth.
- Day, evening and night presets. Night has lit windows, street lamps with light pools and glowing shop fronts.

| Group | Colours |
|---|---|
| Walls | cream `#f2dfb8`, terracotta `#d98b6b`, mustard `#e3b04b`, dusty pink `#d9a0a8`, sea green `#7fb0a8`, faded blue `#8fa8c8`, mint `#b8d4b0`, off-white `#f4f1ea` |
| Awnings and stalls | red `#d6452b`, marigold `#f2a541`, teal `#1e6f8c`, green `#0f6e56`, magenta `#c0398a`, maroon `#7a1f2b` |
| Signs | gold `#FFC93C`, navy `#1B1F3B`, cream `#F4F1EA`, mint `#5DCAA5` |
| Chawl | railing `#5a3a2a`, doors `#2f6f7a`, roof `#8a4a3a` |
| Rickshaw | black body `#1b1b1e`, yellow canvas hood and trim `#f2c21a`, seat `#6a3a2a` (real Mumbai livery) |
| Ground | road `#c8c0b4`, footpath `#b9ae9c`, earth `#8a8478`, dry grass `#9aa873` |
| Beach | sand `#e6cf9a`, wet sand `#c9b07a`, foam `#ffffff`, palm `#4f8f4a` / `#8a6a4a` |
| Light | lit window `#ffc27a`, lamp `#ffd27a`, shop glow `#ffd9a0`, dark glass `#2a3340` |

## Assets and licence
CC0 only: Kenney City Kit (Roads, Commercial, Suburban) and Kenney Car Kit; Quaternius Ultimate Modular Men and Women packs (animated characters, `public/assets/quaternius/`, licence kept next to them); Poly Haven textures and HDRI planned for evening 3. The rickshaw is modelled in Blender by `scripts/v2-blender-auto.py` and exported to `public/assets/sapno/auto-rickshaw.glb` (original work, about 1.4k triangles). The chawls, stalls, palms and sign textures are made in code. Only the GLB models we use are kept in `public/assets/kenney/`, each pack with its licence file.

## Tech
Three.js 0.160, Vite, TypeScript. Instanced and merged meshes, shadows only near the camera, no real point lights (lamps are glowing meshes plus bloom). v2 imports no v1 module except `src/world/signs.ts`.

## Performance budget (street view, night)
| | Desktop 1440x900 | Phone 390x844 (performance mode) |
|---|---|---|
| draw calls | 150 or fewer | 130 or fewer |
| triangles | 500k or fewer | 400k or fewer |
| frame time | 16.7 ms | 20 ms |

Performance mode: pixel ratio 1.5, bloom off, smaller shadow map.

## Evening 2: walk and drive
| Control | Laptop | Phone |
|---|---|---|
| Move | WASD / arrows | left virtual joystick (full push = run) |
| Run | Shift, or double-tap W within 300 ms (ends when you stop) | stick pushed past 0.85 |
| Look | mouse drag | drag on the right half |
| Get in / out | E | contextual button |
| Gas, brake, steer | W S A D, Space brakes | Gas, Brake, left and right buttons |
| Horn | H | Horn button |
| Debug camera | C | Cam button |

Numbers: walk 1.9 m/s, run 4.3 m/s (the clips' own stride speeds are 1.22 and 2.94 m/s, so faster speeds looked sped up); auto top speed about 14 m/s, brake 16 m/s2, reverse limit 4 m/s, 45% of top speed on sand. Follow camera 5.5 m on foot, chase camera 7.5 m driving. Traffic 12 vehicles (8 in performance mode), pedestrians 28 (14 in performance mode). Moving things use blob shadows; real shadows stay for the static city. Custom kinematic driving physics (no physics library): the world is flat and all colliders are 2D boxes and circles.

First-time help: on laptops a controls panel (bottom-left, content switches between on foot and in the auto, fades after 8 s, round "?" brings it back) and a RUN badge; on phones a 6 s hint card on first load and a "Tap Get in to drive" card the first time the player is near an auto.

### Evening 2 status: Steps 0 to 8 done, 9 to 11 open
Done: Quaternius characters (leg IK baked in Blender from the packs' `.blend` files, see `public/assets/quaternius/README.md`), collisions, walking and the follow camera, phone controls, getting in and driving the auto with sound, first-time help. Step 7 (HUD and minimap, see below) is done. Step 8 (traffic, see below) is done. Open: Step 9 (pedestrians), Step 10 (performance pass), Step 11 (final screenshots).

Evening 3, part 1 (done, in addition to Steps 7 to 11 above):
1. **Auto rickshaw redesigned** in Blender: black body, yellow canvas hood, one visible front wheel on a steering fork, open sides, tail lights and number plate at the back, head and tail lamps that glow at dusk and night, a brake light. Same size, wheel positions and seat as before, so the driving numbers did not change.
2. **Chase camera vs awnings and signs:** awnings, signs and room ceilings are camera-only blockers with heights (`addCamBox`). The follow camera leans sideways away from them (`PLAY.cam.clear`, eased) and looks partly along the lean, then a 3D ray test pulls it in if something is between it and the target. Same code on foot.
3. **Shopfronts:** each shop gets a vehicle-only collider across its whole lot, to 0.3 m in front of the room opening (`who: 'vehicle'`), so autos stop at the line (corners get at most 0.2 m into the margin). The old whole-room box is gone: only the counter, crates, back shelves and side walls are solid, so people can walk into the rooms. Test hooks (`?test=1`): `v2.camInfo()`, `v2.autoCorners()`, `v2.colliderList()`.
4. **Auto lower body closed:** front apron down to just above the mudguard, a toe board closing the footwell, a belly pan, and black side panels from the cowl to the rear wheel arches (nothing see-through below the seat line). Same size, wheels and physics.
5. **On-foot camera follows the heading (GTA style):** while the player moves (above 0.3 m/s) the camera yaw eases toward the character's facing, capped at 90 deg/s (`PLAY.cam.auto`: rate 3/s, `maxRate`). Walking is always relative to the current camera yaw. The follow is strong when moving forward, gentle (`side` 0.2) when moving sideways, so holding A or D makes a wide smooth circle, and strong again when pulling back (input more than 137 degrees from forward): the character turns round and the camera swings behind. Only in that pull-back case the walk keeps the frame it started in (`cam.frameOff`), or it would circle for ever; the frame returns to the camera smoothly when the input leaves the back sector. No swing while dragging the camera, for 1.5 s after the last drag, or when standing still. Tested with a full circle of keys or stick in 3 s (`scripts/tests/v2-circle.test.js`): speed stays at 85% of run speed or more. Keyboard and joystick behave the same. The driving chase camera is unchanged.

**Step 7 (HUD and minimap, done):** top-left HTML block (`src/v2/status.ts`): money (Rs 2,000, `game.money` in `state.ts`), area name (Andheri West, Juhu Road, Juhu Beach; switches only once the player is 3 m inside the new area), `Day / Evening / Night · On foot / Driving`, and km/h while driving. Round minimap (`src/v2/minimap.ts`, one 2D canvas, no 3D pass; about 0.003 ms per frame): the city is drawn once from the real layout (road cells, block slabs, verges, promenade, sand, sea), then each frame one `drawImage` rotated by `cam.yaw - PI` so the camera's forward is up, small yellow dots for parked autos (not the one being driven), the player arrow rotated by `cam.yaw - player.yaw`, and an N marker at north. 150 px bottom-right on desktop, 96 px top-right under the Time / Cam buttons on phones and small windows. Click or tap it (or press M) for the big map: the whole city, north up and never rotating, so its arrow is rotated by `PI - player.yaw`; tap it or the minimap, or press M, to close; on a phone in landscape it stays between the driving buttons. On touch screens the RUN badge sits under the status block and, in portrait, the hint card sits under the minimap. Test hooks (`?test=1`): `v2.hud()` (text, map stats, the canvas matrices that really drew both maps) and `v2.toggleMap()`. `scripts/tests/v2-hud.test.js` walks and drives north, east, south and west and checks, from the matrices read back from the canvas, that the player's map position moves the way the arrow points (round and big map), that the yellow dots are painted where the autos are, and that no two HUD elements overlap, at 1440x900, 390x844 and 844x390.

**Step 8 (traffic, done):** `src/v2/traffic.ts`, numbers in `PLAY.traffic`. 12 vehicles (7 autos with drivers, 3 taxis, 1 hatchback, 1 van), 8 in performance mode (5, 2, 1). Fixed lanes 1 m left of the centre line, built from the road cells; arcs at bends and junctions, a slow U-turn at both promenade ends; the north half of the centre street is left out (roadworks). Both axles follow the lane, so vehicles cannot slide or spin. A vehicle reserves a junction before entering (turns whose swept shapes cross exclude each other) and only with room on the far side. It checks its path for the player on foot, the player's auto, autos left in the road and other vehicles; honks at a player in the way; picks another exit after 5 s; a vehicle stuck for 25 s, off screen and over 60 m away, moves to another lane. Hitting one with the auto bumps the auto and stops that vehicle for 1.5 s. Cars have head and tail lamps at dusk and night (one instanced mesh). All cars, parked too, are 1.6 m wide with round wheels (`PLAY.car`). The player now starts at (-30, -2.6), clear of the lane. Test hooks: `v2.trafficList()`, `v2.trafficStats()`, `v2.trafficSim(seconds, 'desktop' | 'phone', withPlayer)`. Test: `scripts/tests/v2-traffic.test.js`.

## Out of scope for evening 2
Multiplayer, Claude calls, rain, the driving job.
