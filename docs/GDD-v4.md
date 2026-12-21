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
| Rickshaw | yellow `#f2c21a`, green `#2e8b3d`, canopy `#161616`, seat `#6a3a2a` |
| Ground | road `#c8c0b4`, footpath `#b9ae9c`, earth `#8a8478`, dry grass `#9aa873` |
| Beach | sand `#e6cf9a`, wet sand `#c9b07a`, foam `#ffffff`, palm `#4f8f4a` / `#8a6a4a` |
| Light | lit window `#ffc27a`, lamp `#ffd27a`, shop glow `#ffd9a0`, dark glass `#2a3340` |

## Assets and licence
CC0 only: Kenney City Kit (Roads, Commercial, Suburban) and Kenney Car Kit; Quaternius Ultimate Modular Men and Women packs (animated characters, `public/assets/quaternius/`, licence kept next to them); Poly Haven textures and HDRI planned for evening 3. The rickshaw, chawls, stalls, palms and sign textures are made in code. Only the GLB models we use are kept in `public/assets/kenney/`, each pack with its licence file.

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

### Evening 2 status: Steps 0 to 6 done, 7 to 11 open
Done: Quaternius characters (leg IK baked in Blender from the packs' `.blend` files, see `public/assets/quaternius/README.md`), collisions, walking and the follow camera, phone controls, getting in and driving the auto with sound, first-time help. Open: Step 7 (place label and minimap), Step 8 (traffic), Step 9 (pedestrians), Step 10 (performance pass), Step 11 (final screenshots).

Next-session tasks, in addition to Steps 7 to 11:
1. **Redesign the auto rickshaw** so it looks like a real Mumbai auto from every angle, especially from behind (today the back is a flat black panel). Consider modelling it in Blender and exporting a GLB with separate wheels and body.
2. **Chase camera vs shop awnings and signs:** driving along the kerb (for example pulling out of the auto stand) puts the camera right above the awnings and signs, which fill part of the screen. Make the camera avoid them (lift, lean toward the road centre, or treat them as camera-only obstacles).
3. **Stop the auto driving into the open shop rooms:** only the counters are solid, so the auto can enter a shopfront room by 0.5 to 1.5 m. Give the rooms (or the building line) a collider for vehicles.

## Out of scope for evening 2
Multiplayer, Claude calls, rain, the driving job.
