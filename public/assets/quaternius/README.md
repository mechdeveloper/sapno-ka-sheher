# Quaternius characters (CC0)

Animated low-poly humans by Quaternius (https://quaternius.com), licence Creative Commons Zero (CC0 1.0), see `License.txt`.

| Folder | Pack | Date | Source page |
|---|---|---|---|
| modular-men | Ultimate Modular Men Pack | February 2022 | https://quaternius.com/packs/ultimatemodularcharacters.html |
| modular-women | Ultimate Modular Women Pack | February 2022 | https://quaternius.com/packs/ultimatemodularwomen.html |

## Kept characters
- modular-men: `casual`, `casual2`, `suit`
- modular-women: `casual`, `formal` (the pack misspells its head mesh `Formad_Head`; it is merged into `formal`)

## How the files were made
The packs' `.blend` sources (Blends/ folder of each zip) drive the legs with IK constraints (`LowerLeg.L/R` -> `Foot.L/R`, pole `PT.L/R`), which FBX and glTF cannot carry. So the models are built from the `.blend`, not the FBX:
- `scripts/v2-blender-bake.py` (Blender 5.3 headless: `Blender -b <pack.blend> --python scripts/v2-blender-bake.py -- <master.glb>`) visual-keys Idle_Neutral, Walk and Run on every frame with the constraints evaluated, clears the constraints, drops all other clips and exports one master GLB in metres
- `METRES=1 node scripts/v2-pack-characters.mjs <master.glb> <outDir> <names...>` then splits it, and drops scale tracks, constant translation tracks and the pole-target bones' tracks. What is left per clip: rotations for 60 bones plus translation of `Body` and `Foot L/R` (the foot bones are not children of the legs)
- one GLB per character, in metres, root scale 1
- one `SkinnedMesh`, one primitive, 62 bones, about 4k vertices and 6k triangles, no normals: render with `flatShading: true`
- clips kept: `Idle` (the pack's Idle_Neutral), `Walk`, `Run`. There is no sitting clip in these packs.
- `COLOR_0` holds the pack's material colour; `_PART` (one byte per vertex) is the tint class:
  0 keep, 1 skin, 2 top, 3 bottom, 4 hair, 5 darker skin. `src/v2/characters.ts` recolours classes 1 to 5.
- the character faces +z, feet at y = 0, about 1.83 m (men) and 1.81 m (women) tall.
