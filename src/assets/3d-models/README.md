# 3D models & weapons

## Layout

| Path | Purpose |
|------|---------|
| `glock_17/glock17.json` | Glock 17 weapon config + GLTF source (used by `npm run bake-weapons`) |
| `WeaponRegistry.ts` | Loads configs + runtime sprites at game start |
| `types.ts` | Shared weapon types |

Baked runtime sprites live in [`../`](../) alongside the M4 SVGs:

| Path | Purpose |
|------|---------|
| `glock17_above.png`, `glock17_side.png` | Baked PNGs from GLTF configs |

Legacy M4 SVGs (`m4_above.svg`, `m4.svg`, etc.) remain in the same folder until an M4 GLTF exists.

## Adding a GLTF weapon

1. Put the model folder under `src/assets/3d-models/<model_name>/` (keep `scene.gltf`, bin, textures, and `<id>.json` together).
2. In `<id>.json`, set `"model": "scene.gltf"` plus view/render/stats fields.
3. Run `npm run bake-weapons` to write PNGs to `src/assets/`.
4. Register the weapon in [`WeaponRegistry.ts`](WeaponRegistry.ts) (`CONFIGS`, `IMAGE_SOURCES`, and `WeaponId`).

JSON `model` paths are relative to the weapon JSON file's directory.
