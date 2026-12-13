# Tac Force

A top-down stealth shooter in the browser: move through a procedurally generated facility, stay quiet, and fight when the fog of war gives you away.

You spawn at the edge of a new building every run, with an automatic rifle and a semi-automatic pistol. Walls block sight, gunshots and footsteps carry, and patrolling enemies escalate from idle to investigating to shooting back. There is no mission-complete or game-over screen. Health can fall to zero and play continues. It is a gameplay prototype built around a small custom engine.

![Spawn room with the field-of-view cone, health bar, and both weapons](docs/screenshots/spawn.png)

*A new run, with dev mode turned off. The light wedge is the player's field of view. Floors already seen stay darkened, and anything outside the building is black.*

![Firing into a wall, with debris, ejected casings, and the ammo count dropping](docs/screenshots/gunfire.png)

*Firing the rifle into a wall. Impacts throw debris, the gun ejects casings, and the ammo total drops.*

## Features

- A new 32×32 facility each run, with rooms, single and double doors, breakable windows, and low and tall cabinets. The spawn room is placed on a random outer edge and does not contain cash.
- Fog of war from a 160° field of view. Solid walls and tall cabinets block vision. Windows do not. Space you have already seen stays on screen, darkened, instead of turning transparent, and an enemy you lose sight of leaves a dim marker at the last place you saw them.
- Sound is part of stealth. Footsteps and gunshots raise enemy suspicion. Events you cannot see still flash in the fog, scaled by how loud they are.
- Up to twelve enemies wander the rooms (a spawn is skipped if no open spot is found). They show a suspicion indicator, investigate noises, and shoot once they are engaged. Killing one drops a rifle and leaves blood splatter.
- Two weapons, driven by JSON configs: an automatic rifle (30-round magazine, 120 in reserve) and a semi-automatic pistol (17-round magazine, 51 in reserve). Aiming down sights slows movement and tightens the pose. Reloads eject a magazine. Shots produce recoil, casings, and debris.
- Doors, cash, and dropped guns are used with the same interact key. The off hand reaches for a door handle or a stack of bills, and cash can ride on a cabinet if that cabinet is pushed.
- A React HUD for health, cash, and both weapons. Ammo, health, and money update from game events rather than a polling timer.
- Dev mode draws a grid, an accuracy cone, and cabinet names. It is on when the page loads.

## Tech stack

| Piece | Used for |
| --- | --- |
| TypeScript, React 19, Vite 8 | UI shell and bundling |
| Canvas 2D | The whole game view. Runtime rendering is not WebGL |
| Custom engine under `src/engine` | Fixed-timestep loop, input, events, raycast vision, map generation, synthesized audio |
| Three.js, `canvas`, and headless GL | Dev-only. `npm run bake-weapons` rasterizes glTF models into the PNG sprites the game actually draws |
| Oxlint | Linting |
| Lucide | The cash icon in the HUD |
| JetBrains Mono | HUD font, loaded from Google Fonts at runtime |

Runtime dependencies are React, React DOM, and Lucide. The 3D toolchain is not loaded during play.

## Architecture

`src/main.tsx` mounts `App`, which sizes a full-window `<canvas>` and constructs a `Game`. The React tree after that is only the HUD.

```
src/
  App.tsx                 canvas + HUD mount
  components/HUD.tsx      health, cash, weapon panels
  engine/
    Game.ts               simulation: spawning, combat, pickups, camera
    GameLoop.ts           fixed 60 Hz update, separate render
    InputManager.ts       keyboard and mouse
    EventBus.ts           typed events between simulation and HUD
    RenderSystem.ts       2D drawing, fog of war, character sprites
    Raycaster.ts          visibility polygon and line tests
    Map.ts / MapGenerator.ts
    SoundSystem.ts        synthesized Web Audio, distance falloff
    SoundIndicator.ts     fog flashes for sounds outside view
  entities/               player, enemies, projectiles, cabinets, pickups
  assets/3d-models/       weapon JSON, glTF sources, grip offsets
scripts/bake-weapons.ts   glTF → PNG, not used at runtime
```

Input is split on purpose. Held keys (move, aim, fire) are read each tick. One-shot actions (interact, reload, weapon switch, dev mode) are events. The HUD subscribes to ammo, health, money, and weapon-switch events, so it does not read the simulation on a timer. `SoundSystem` emits `sound:played` for the same world position it uses for audio, and the renderer turns sounds outside the field of view into fog flashes.

Weapon art is data-driven. Each gun has a JSON file for magazine size, fire mode, damage, grip points, and how the baked sprite should be placed in the character's hands. `WeaponRegistry` loads the committed PNGs at startup. The glTF files are the bake sources, not the models drawn each frame.

## Run locally

Vite 8 needs Node.js `^20.19.0` or `>=22.12.0`.

```bash
npm install
npm run dev
```

Then open the URL Vite prints. The first click or key press starts the audio context.

Other scripts:

```bash
npm run lint          # oxlint
npm run build         # tsc -b && vite build
npm run preview       # serve the production build
npm run bake-weapons  # re-render weapon PNGs from the glTF sources
```

`bake-weapons` needs the native `canvas` and `gl` packages. You do not need it to play. The PNGs it writes are already committed under `src/assets/`.

### Controls

| Input | Action |
| --- | --- |
| W A S D | Move up, left, down, and right on screen. Movement is not relative to facing |
| Mouse | Aim |
| Left mouse | Shoot. The rifle is automatic, the pistol fires once per click |
| Right mouse | Aim down sights. Movement slows |
| R | Reload |
| 1 / 2 | Rifle / pistol |
| E | Open a door, pick up cash, or pick up a dropped gun, when the handle or item is in reach and in view |
| H | Toggle dev mode |

Dev mode starts enabled. Press H if you want the grid and accuracy cone gone. The control list in the top-left does not mention E or the weapon number keys. Those still work.

## Third-party assets

These assets keep their own licenses. The MIT License for the source code, described under [License](#license), does not replace them.

The in-game rifle sprite is baked from this model:

> This work is based on "M16 Assault Rifle" (https://sketchfab.com/3d-models/m16-assault-rifle-339d0f7b21024387853dd926a5d51b50) by Mateusz Woliński (https://sketchfab.com/jeandiz) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)

The in-game pistol is labeled "Glock 17". The upstream model is titled "Hand Gun":

> This work is based on "Hand Gun" (https://sketchfab.com/3d-models/hand-gun-8aaf25a14f034014bfc3b83a69ad26be) by Danny-firth (https://sketchfab.com/Danny-firth) licensed under CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)

Full copies of those license notes are in [`src/assets/3d-models/ATTRIBUTION.md`](src/assets/3d-models/ATTRIBUTION.md). CC-BY-NC-4.0 does not allow commercial use.

`src/assets/casing.svg` and `src/assets/bullet_no_casing.svg` (spent casings and in-flight bullets) carry an SVG Repo export comment. `src/assets/bullet.svg` has the same comment and is not imported. No license for those files is recorded in the repo.

The tab icon (`public/favicon.svg`) is the Vite logo from the Vite React template. `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg`, `public/icons.svg`, and `src/App.css` are unused leftovers from that template.

## License

Source code in this repository is licensed under the [MIT License](LICENSE) (Copyright (c) 2026 Aiden Pell). The MIT License applies to that source code only.

Third-party assets under `src/assets/` are governed by their own licenses, documented in [`src/assets/3d-models/ATTRIBUTION.md`](src/assets/3d-models/ATTRIBUTION.md). The pistol model and the sprite baked from it ("Hand Gun" by Danny-firth) are licensed under [CC-BY-NC-4.0](http://creativecommons.org/licenses/by-nc/4.0/) and are non-commercial only.
