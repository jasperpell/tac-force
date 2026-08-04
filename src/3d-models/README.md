# 3D models & weapons

## Layout

| Path | Purpose |
|------|---------|
| `*.json` | Weapon metadata (stats, bake views, in-game render tuning) |
| `glock_17/` | GLTF **source** for the Glock 17 (used only by `npm run bake-weapons`) |
| `WeaponRegistry.ts` | Loads configs + runtime sprites at game start |
| `types.ts` | Shared weapon types |

Baked runtime sprites live in [`../assets/`](../assets/) alongside the M4 SVGs:

| Path | Purpose |
|------|---------|
| `glock17_above.png`, `glock17_side.png` | Baked PNGs from GLTF configs |

Legacy M4 SVGs (`m4_above.svg`, `m4.svg`, etc.) remain in the same folder until an M4 GLTF exists.

## Adding a GLTF weapon

1. Put the model folder under `src/3d-models/<model_name>/` (keep `scene.gltf`, bin, textures together).
2. Add `<id>.json` with `"model": "<model_name>/scene.gltf"` and view/render/stats fields.
3. Run `npm run bake-weapons` to write PNGs to `src/assets/`.
4. Register the weapon in [`WeaponRegistry.ts`](WeaponRegistry.ts) (`CONFIGS`, `IMAGE_SOURCES`, and `WeaponId`).

JSON `model` paths are relative to this directory (`src/3d-models/`).
