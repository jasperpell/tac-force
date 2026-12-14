# 3D models & weapons

## Layout

| Path | Purpose |
|------|---------|
| `pistol/pistol.json` | Pistol weapon config, next to its GLTF source |
| `assault_rifle/assault_rifle.json` | Assault Rifle weapon config, next to its GLTF source |
| `WeaponRegistry.ts` | Loads configs + runtime sprites at game start |
| `types.ts` | Shared weapon types |

Baked runtime sprites live in [`../`](../):

| Path | Purpose |
|------|---------|
| `pistol_above.png`, `pistol_side.png` | Baked PNGs from the Pistol config |
| `assault_rifle_above.png`, `assault_rifle_side.png` | Baked PNGs from the Assault Rifle config |

Magazine SVGs (`assault_rifle_magazine.svg`, `assault_rifle_magazine_loaded.svg`) remain SVG-only.

## Adding a GLTF weapon

1. Put the model folder under `src/assets/3d-models/<model_name>/` (keep `scene.gltf`, bin, textures, and `<id>.json` together).
2. In `<id>.json`, set `"model": "scene.gltf"` plus view/render/stats fields.
3. Run `npm run bake-weapons` to write PNGs to `src/assets/`.
4. Register the weapon in [`WeaponRegistry.ts`](WeaponRegistry.ts) (`CONFIGS`, `IMAGE_SOURCES`, and `WeaponId`).

JSON `model` paths are relative to the weapon JSON file's directory.
