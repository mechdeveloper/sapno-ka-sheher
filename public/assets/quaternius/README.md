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
The packs ship as one combined FBX each (all characters on one rig). `scripts/v2-pack-characters.mjs` splits them:
- the FBX was converted to one master GLB with three's `FBXLoader` + `GLTFExporter` (no Blender or FBX2glTF needed)
- one GLB per character, in metres (the pack is modelled in centimetres, so the root node has scale 0.01)
- one `SkinnedMesh`, one primitive, 62 bones, about 4k vertices and 6k triangles, no normals: render with `flatShading: true`
- clips kept: `Idle` (the pack's Idle_Neutral), `Walk`, `Run`. There is no sitting clip in these packs.
- `COLOR_0` holds the pack's material colour; `_PART` (one byte per vertex) is the tint class:
  0 keep, 1 skin, 2 top, 3 bottom, 4 hair, 5 darker skin. `src/v2/characters.ts` recolours classes 1 to 5.
- the character faces +z, feet at y = 0, about 1.83 m (men) and 1.81 m (women) tall.
