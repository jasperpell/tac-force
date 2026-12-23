# Tac Force

A top-down stealth shooter in the browser: move through a procedurally generated facility, stay quiet, and fight when the fog of war gives you away.

Each run starts at the edge of a facility with an automatic Assault Rifle and a semi-automatic Pistol. Collect cash from low cabinets and follow the green arrow to the exit. The number beside the arrow is the straight-line distance in tiles. Find a route through doors, then press **E** in the green exit zone to bank your cash.

Each floor waits for your first gameplay action before patrols move and the timer starts. You can move the pointer, open the map, or check settings while you get ready. Moving, aiming, firing, using a decoy, interacting, reloading or selecting a weapon starts play immediately. Resuming an active floor continues the action.

You can extract without clearing the building. A successful extraction lets you continue to a new floor with fresh supplies and your banked cash. If your health reaches zero, the run ends and you lose the cash you carried on that floor. The results screen shows your bank, loot, time, accuracy, kills, and how often guards engaged you.

### Extraction bonuses

- **Undetected** adds 25% of the cash you carry if no guard confirmed your position.
- **All cash** adds another 25% if you collect every pile on the floor.

Both apply to the same loot. Taking all $800 on a floor without being spotted deposits $1,200. Open **Escape** to check each bonus. The HUD and the exit prompt show your projected deposit, including bonuses. Leaving empty-handed pays nothing. Dying forfeits the current floor's loot and bonuses, and leaves earlier deposits intact.

### Avoiding detection

Watch the indicator beside the floor number. **In sight** means a guard can currently see you. The amber bar shows how close the most suspicious observer is to confirming your position. Get behind solid cover before it fills. Glass lets guards see through it. Sound can raise suspicion, but hearing you alone never triggers the bar.

**Spotted** means a guard has confirmed your position. After you break line of sight the indicator shows how many sightings you have had on that floor. A partial bar leaves the undetected bonus intact if no guard has spotted you. You can still earn the all-cash bonus after being spotted.

### Subduing a guard

Hold the right mouse button to approach quietly from behind. Face a guard who is patrolling or investigating, then hold **E** for 0.6 seconds when **Hold to subdue** appears. Stay close while the bar fills. A decoy can turn a guard away from you.

Releasing **E**, losing position, taking damage, pausing or switching actions interrupts the hold. You cannot reach through glass, cover or a narrow bullet hole. A successful restraint makes no alert, and the guard stays down for the floor. The blue cuffs mark their position. Press **E** again to recover ammunition from the dropped weapon.

Subdued guards count separately from kills in both reports. The undetected bonus stays available if nobody saw enough to confirm your position.

### Reviewing a run

Choose **Run report** after extraction or death to see a breakdown by floor. The totals include all active play time, kills, sightings and shots. Accuracy is the number of hits divided by all shots fired during the run. Only successful deposits contribute to the bank and bonuses.

After extracting, go back to **Next Floor** to continue, or select **Finish run** in the report to end on a successful extraction. You can then retry the same run from Floor 1 or start a new one. The report stays with the current run, including when you save it for later. Personal records remain available after a restart.

### Saving between floors

After extracting, choose **Run report → Save for later → Save run**. Wait for **Run saved** before closing the tab. Return in the same browser and choose **Escape → Saved run → Continue saved run**. You start the next floor with fresh supplies, the same bank, and the full history of cleared floors.

There is one local slot. Saving over another run requires confirmation. Starting a fresh game or opening a shared link leaves the slot alone. Continuing replaces your active run and consumes the save. You can save again after your next extraction. To remove a save without loading it, choose **Escape → Saved run → Delete save** and confirm.

### Map pins

Open the tactical map with **M**. Click a spot, cash stack or medkit to mark its location. For keyboard placement, press **Tab** to focus the map, move one tile at a time with the **arrow keys**, then press **Enter**. Use **Clear pin** to remove it.

The blue arrow points straight to your pin while the green arrow still points to the exit. A pin stays where you placed it, even if a supply moves out of sight. It disappears when you reach it or leave the floor. Pinning unexplored territory reveals nothing about the rooms there.

### Personal records

Open **Escape → Records** for the highest bank in a run, the biggest single deposit including bonuses, and the fastest sweep. To sweep a floor, collect all the cash and extract without being spotted. Sweep time counts active play on that floor. Extracting empty-handed or dying earns no record. A tie keeps the first run code.

Choose a record's code to replay the facility from Floor 1 after confirmation. Records stay in this browser, or just the current tab if storage is blocked. **Clear records** asks before erasing them and leaves your current run and settings intact.

### Reading the reticle

The reticle widens as movement, turning and recoil increase shot spread. Hold the right mouse button to aim down sights. The ticks turn green and tighten as your aim settles. The gap shows relative accuracy, and your weapon still takes time to turn toward the pointer.

An amber ring fills as you reload. A red minus means the magazine is empty. An amber diamond marks the pointer while you aim a decoy. Turn **Dynamic reticle** off in **Escape → Settings** to use the browser crosshair.

### Sound and visual settings

Open **Escape → Settings** to adjust game volume, mute audio, disable camera shake, or reduce flashes. Muting keeps your volume level and visual sound cues. Reduced flashes replaces fog lighting with small sound rings and removes muzzle lighting, damage flashes, and the low-health pulse. Directional damage markers stay visible.

The game follows your device's reduced-motion preference for the initial shake and flash settings. Changes are stored in this browser when local storage is available and last until you leave the page otherwise.

### Replaying a run

The pause and results screens show an eight-digit run code. Use **Copy link** to share the run, or enter the code under **Escape → New Run**. Leave the field blank for a new random layout. A link such as `?run=7A01-2C45` starts at Floor 1. **Retry from Floor 1** after a death resets your bank and equipment.

Within the same game version, each code reproduces every floor's layout, cash, supplies, guard loadouts and starting patrols. Shots and your actions can change what happens next. A code contains no saved progress.

![Spawn room with the field-of-view cone, health bar, and both weapons](docs/screenshots/spawn.png)

*A new run, with dev mode turned off. The light wedge is the player's field of view. Floors already seen stay darkened, and anything outside the building is black.*

![Firing into a wall, with debris, ejected casings, and the ammo count dropping](docs/screenshots/gunfire.png)

*Firing the rifle into a wall. Impacts throw debris, the gun ejects casings, and the ammo total drops.*

## Features

- A new 32×32 facility each run, with rooms, single and double doors, breakable windows, and low and tall cabinets. The spawn room is placed on a random outer edge and does not contain cash.
- Fog of war from a 160° field of view. Solid walls and tall cabinets block vision. Windows do not. Space you have already seen stays on screen, darkened, instead of turning transparent, and a guard you lose sight of leaves a dim marker at their last visible position. Checking an empty spot clears the marker. Hidden guards and new drops cannot update that memory until they come into view.
- Sound is part of stealth. Footsteps and gunshots raise enemy suspicion. Events you cannot see still flash in the fog, scaled by how loud they are. Amber arcs point toward loud sounds outside the screen. Red arcs point back toward an attacker. Both follow your position as the camera pans. Visual cues work even if the browser blocks audio.
- You have two noise decoys per floor. Hold **Q** to preview the landing point, release to throw, or right-click to cancel. A decoy travels up to six tiles, clearing low cabinets and stopping at solid cover or glass. It chirps three times, two seconds apart. Guards within 4.5 tiles investigate, with half the range through one wall. Guards walk toward the chirps, search briefly and eventually return to patrol if the route is blocked. Guards already in combat ignore it.
- Up to twelve guards patrol the first floor. Each subsequent floor adds up to two more, capped at twenty. Guards investigate sounds and turn to face them. A full suspicion meter and visual contact trigger combat. Each guard that confirms your position adds one to **Spotted**. Break sight for 1.5 seconds to send them searching your last known location. Their dropped rifles and pistols supply two magazines of matching ammo.
- Two weapons, driven by JSON configs: an automatic Assault Rifle (30-round magazine, 120 in reserve) and a semi-automatic Pistol (17-round magazine, 51 in reserve). Aiming down sights slows movement and tightens the pose. Reloads eject a magazine. Shots produce recoil, casings, and debris.
- A single **E** prompt identifies the nearest usable door handle, cash, ammo, medkit, or exit. It previews the amount you will gain. Glass blocks your reach. A narrow bullet hole can admit a shot while still blocking a hand or decoy. Cash and medkits ride on low cabinets when you push them. Stay within reach until your hand touches the item or handle. Stepping away or losing access cancels the reach. Once you have the item in hand, you can move on.
- The HUD shows loaded rounds and reserves separately for both weapons. The active panel shows fire mode, when to reload, and when to switch to your backup. Its border tracks magazine fill. Health turns red at 35 HP.
- **M** pauses play and opens the tactical map. Each square is one tile. The white arrow shows your position and facing, and the green diamond marks extraction. The plan fills in as you explore. It marks original doorways and windows without tracking guards or changes to doors. Cash and medkits appear at their last observed positions. Hover a cash marker for the amount seen on that cabinet. Collecting an item removes it from the map.
- Press Escape to pause. Switching tabs or leaving the window also freezes the action and audio. Choose Resume, press Escape, or click outside the menu to continue. New Run asks for confirmation before replacing the facility and resetting your progress.
- Dev mode draws a grid, an accuracy cone, and cabinet names when enabled.

## Tech stack

| Piece | Used for |
| --- | --- |
| TypeScript, React 19, Vite 8 | UI shell and bundling |
| Canvas 2D | The whole game view. Runtime rendering is not WebGL |
| Custom engine under `src/engine` | Fixed-timestep loop, input, events, raycast vision, map generation, synthesized audio |
| Three.js, `canvas`, and headless GL | Dev-only. `npm run bake-weapons` rasterizes glTF models into the PNG sprites the game actually draws |
| Oxlint | Linting |
| Lucide | HUD and pause menu icons |
| JetBrains Mono | HUD font, loaded from Google Fonts at runtime |

Runtime dependencies are React, React DOM, and Lucide. The 3D toolchain is not loaded during play.

## Architecture

`src/main.tsx` mounts `App`, which sizes a full-window `<canvas>` and constructs a `Game` for each run. React manages the HUD and pause menu.

```
src/
  App.tsx                 canvas and run lifecycle
  components/HUD.tsx      health, cash, weapon panels
  components/PauseMenu.tsx pause menu and new run confirmation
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

Movement, aiming, and held rifle fire are sampled each tick. A trigger press keeps its aim point until the next tick, even for a quick click. Interactions, reloads, weapon switches, and dev mode use events. The HUD subscribes to ammo, health, money, and weapon-switch events, so it does not read the simulation on a timer. `SoundSystem` emits `sound:played` for the same world position it uses for audio, and the renderer turns sounds outside the field of view into fog flashes.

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
npm test              # run the Vitest suite
npm run lint          # oxlint
npm run build         # tsc -b && vite build
npm run preview       # serve the production build
npm run bake-weapons  # re-render weapon PNGs from the glTF sources
```

`bake-weapons` needs the native `canvas` and `gl` packages. You do not need it to play. The PNGs it writes are already committed under `src/assets/`.

### Publishing to the portfolio site

The portfolio site serves the production build at `/tac-force/`. Asset URLs have to start with that path, so the publish workflow builds with `--base=/tac-force/`. A build whose `index.html` points at `/assets/` is rejected and is not copied to the site.

`.github/workflows/publish-tac-force.yml` runs on every push to `main` and from a manual run. The build job runs `npm ci`, `npm run build -- --base=/tac-force/`, and `node scripts/write-third-party-notices.mjs`. That script writes `dist/third-party-notices.txt` from the production dependency licenses. The `public/` directory does not contain it. The publish job replaces only `public/tac-force/` on the site, deletes stale hashed files, and skips the commit when nothing changed. It does not touch the resume PDF, the preview image, or any other site file. A failed build never reaches that job.

Publishing needs a `SITE_DEPLOY_KEY` Actions secret in this repository: the private half of a write-enabled deploy key on the site. The workflow does not publish until that secret exists.

### Controls

Open **Esc → Controls → Remap keys** to change any keyboard action below except Escape. Select an action, then press a letter, number, arrow key or Space. Choosing an occupied key swaps the actions. **Esc** cancels a pending change. **Undo** reverses the last edit, including **Restore defaults**. Your layout is saved in this browser and the prompts update to match.

| Default input | Action |
| --- | --- |
| W A S D | Move up, left, down, and right on screen. Movement is not relative to facing |
| Mouse | Aim |
| Left mouse | Shoot. The rifle is automatic, the pistol fires once per click |
| Right mouse | Aim down sights. Movement slows and footsteps no longer alert guards |
| Q | Hold to aim a noise decoy, release to throw, right-click to cancel |
| R | Reload |
| 1 / 2 / mouse wheel | Assault Rifle / Pistol / switch weapons. Switching cancels a reload |
| E | Use the displayed action. Open or close doors, collect cash or ammo, heal, or extract at the green EXIT marker |
| Hold E | Subdue a nearby guard from behind when prompted |
| M | Open or close the tactical map. Also available from the pause menu |
| H | Toggle dev mode |
| Escape | Pause or resume. From Controls or New Run, return to the pause menu |

The first floor shows quick controls in the starting room. Open **Escape → Controls** for the full list and stealth tips. Dev mode is off by default.

## Third-party assets

These assets keep their own licenses. The MIT License described under [License](#license) does not replace them.

The Assault Rifle and Pistol sprites are baked from third-party models. See [3D model attribution](src/assets/3d-models/ATTRIBUTION.md) for the original credits and license terms. The Pistol model and sprite are non-commercial only.

The tab icon (`public/favicon.svg`) is the Vite logo from the Vite React template. `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg`, `public/icons.svg`, and `src/App.css` are unused leftovers from that template.

## License

The source code and original [spent casing](src/assets/casing.svg) and [in-flight bullet](src/assets/bullet_no_casing.svg) sprites are licensed under the [MIT License](LICENSE) (Copyright (c) 2026 Aiden Pell).

Third-party assets under `src/assets/` are governed by their own licenses, documented in [`src/assets/3d-models/ATTRIBUTION.md`](src/assets/3d-models/ATTRIBUTION.md). The pistol model and the sprite baked from it are licensed under [CC-BY-NC-4.0](http://creativecommons.org/licenses/by-nc/4.0/) and are non-commercial only.
