import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DECOYS_PER_FLOOR } from '../entities/NoiseDecoy';
import type { Game } from '../engine/Game';
import { keyLabel, movementLabel } from '../engine/Keybindings';
import type { Keybindings } from '../engine/Keybindings';
import { WeaponPanel } from './WeaponPanel';
import { StealthStatus } from './StealthStatus';
import { eventBus } from '../engine/EventBus';
import type { Bearing, Navigation, RunStats } from '../engine/EventBus';
import { extractionPayout } from '../engine/Payout';
import { soundSystem } from '../engine/SoundSystem';
import assaultRifleIcon from '../assets/assault_rifle_side.png';
import pistolIcon from '../assets/pistol_side.png';
import assaultRifleConfig from '../assets/3d-models/assault_rifle/assault_rifle.json';
import pistolConfig from '../assets/3d-models/pistol/pistol.json';
import { Check, DollarSign, Navigation2, Plus } from 'lucide-react';

function Direction({ to, point, reached = false }: { to: 'Exit' | 'Pin'; point: Bearing; reached?: boolean }) {
  return (
    <div className={`bearing-row${to === 'Pin' ? ' pin-bearing' : ''}`}>
      <div
        className="bearing-arrow"
        role="img"
        aria-label={reached ? `${to} reached` : `${to} bearing ${point.bearing} degrees clockwise from up`}
      >
        {reached ? <Check size={18} /> : (
          <Navigation2 size={17} fill="currentColor" style={{ transform: `rotate(${point.bearing}deg)` }} />
        )}
      </div>
      <span>{reached ? 'At exit' : to}</span>
      {!reached && (
        <span className="bearing-distance">{point.tiles} {point.tiles === 1 ? 'tile' : 'tiles'}</span>
      )}
    </div>
  );
}

function fullAmmo({ magSize, reserve }: { magSize: number; reserve: number }) {
  return { ammo: magSize, maxAmmo: magSize, reserve };
}

const WEAPON_BORDER_SEGMENTS: ReadonlyArray<{
  selector: string;
  axis: 'x' | 'y';
  cssVar: string;
}> = [
  { selector: '.edge-left', axis: 'x', cssVar: '--seg-left-len' },
  { selector: '.weapon-box-border-left', axis: 'y', cssVar: '--seg-border-left-len' },
  { selector: '.weapon-box-border-top', axis: 'x', cssVar: '--seg-border-top-len' },
  { selector: '.edge-top', axis: 'y', cssVar: '--seg-top-len' },
  { selector: '.keybind-number', axis: 'y', cssVar: '--seg-keybind-len' },
  { selector: '.edge-bottom', axis: 'y', cssVar: '--seg-bottom-len' },
  { selector: '.edge-right', axis: 'x', cssVar: '--seg-right-len' },
  { selector: '.weapon-name', axis: 'x', cssVar: '--seg-name-len' },
  { selector: '.edge-mid', axis: 'x', cssVar: '--seg-mid-len' },
];

interface HUDProps {
  gameRef: React.RefObject<Game | null>;
  paused: boolean;
  hasSavedRun: boolean;
  keys: Keybindings;
}

export function HUD({ gameRef, paused, hasSavedRun, keys }: HUDProps) {
  const hudRef = useRef<HTMLDivElement>(null);
  const weaponBoxRefs = useRef<Array<HTMLDivElement | null>>([null, null]);
  const [weapons, setWeapons] = useState({
    rifle: fullAmmo(assaultRifleConfig.stats),
    pistol: fullAmmo(pistolConfig.stats),
    active: 1 as 1 | 2,
    reloadSeconds: 0,
  });
  const [ready, setReady] = useState(true);
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  const [money, setMoney] = useState(0);
  const [decoys, setDecoys] = useState({ remaining: DECOYS_PER_FLOOR, aiming: false });
  const [navigation, setNavigation] = useState<Navigation | null>(null);
  const [stats, setStats] = useState<RunStats>({
    floor: 1,
    cashCollected: 0,
    cashTotal: 0,
    bankedCash: 0,
    enemiesKilled: 0,
    enemiesTotal: 0,
    runTime: 0,
    shotsFired: 0,
    shotsHit: 0,
    timesSpotted: 0,
  });

  // The reload bar and weapon transitions run independently of the game loop.
  useLayoutEffect(() => {
    if (!paused || !hudRef.current) return;
    const animations = hudRef.current.getAnimations({ subtree: true });
    animations.forEach(animation => animation.pause());
    return () => animations.forEach(animation => animation.play());
  }, [paused]);

  useEffect(() => {
    const syncWeaponAmmoFromGame = () => {
      const player = gameRef.current?.player;
      if (!player) return;
      setWeapons({
        rifle: player.getWeaponAmmo('assault_rifle'),
        pistol: player.getWeaponAmmo('pistol'),
        active: player.activeWeaponSlot,
        reloadSeconds: player.isReloading ? player.reloadDuration : 0,
      });
    };
    syncWeaponAmmoFromGame();

    // Switching weapons also emits the final ammo state (including a cancelled reload).
    const unbindAmmo = eventBus.on('weapon:ammoChanged', syncWeaponAmmoFromGame);

    const unbindHealth = eventBus.on('player:healthChanged', (data) => {
      setHealth(data.health);
      setMaxHealth(data.maxHealth);
    });

    const unbindMoney = eventBus.on('player:moneyChanged', (data) => {
      setMoney(data.money);
    });

    const unbindStats = eventBus.on('game:statsChanged', (data) => {
      setStats(data);
    });

    const unbindDeploy = eventBus.on('game:deployed', () => setReady(false));
    const unbindDecoys = eventBus.on('decoy:changed', setDecoys);
    const unbindNavigation = eventBus.on('game:navigationChanged', setNavigation);
    const initialStats = gameRef.current?.getRunStats();
    if (initialStats) {
      setStats(initialStats);
    }

    return () => {
      unbindAmmo();
      unbindHealth();
      unbindMoney();
      unbindStats();
      unbindDeploy();
      unbindDecoys();
      unbindNavigation();
    };
  }, [gameRef]);

  // Measure rendered weapon-box border segments so ammo progress never clips or desyncs.
  useLayoutEffect(() => {
    const boxes = weaponBoxRefs.current.filter((box): box is HTMLDivElement => box !== null);
    if (boxes.length === 0) return;

    const measureBox = (box: HTMLDivElement) => {
      for (const seg of WEAPON_BORDER_SEGMENTS) {
        const el = box.querySelector<HTMLElement>(seg.selector);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const length = Math.max(0, seg.axis === 'x' ? rect.width : rect.height);
        box.style.setProperty(seg.cssVar, length.toFixed(2));
      }
    };

    const elementToBox = new Map<Element, HTMLDivElement>();
    const observer = new ResizeObserver((entries) => {
      const dirtyBoxes = new Set<HTMLDivElement>();
      for (const entry of entries) {
        const box = elementToBox.get(entry.target);
        if (box) dirtyBoxes.add(box);
      }
      dirtyBoxes.forEach(measureBox);
    });

    for (const box of boxes) {
      elementToBox.set(box, box);
      observer.observe(box);
      for (const seg of WEAPON_BORDER_SEGMENTS) {
        const el = box.querySelector<HTMLElement>(seg.selector);
        if (!el) continue;
        elementToBox.set(el, box);
        observer.observe(el);
      }
      measureBox(box);
    }

    return () => observer.disconnect();
  }, []);

  // Ensure Audio Context starts on user interaction
  useEffect(() => {
    const initAudio = () => {
      soundSystem.init();
      soundSystem.resume();
      window.removeEventListener('mousedown', initAudio);
      window.removeEventListener('keydown', initAudio);
    };
    window.addEventListener('mousedown', initAudio);
    window.addEventListener('keydown', initAudio);
    return () => {
      window.removeEventListener('mousedown', initAudio);
      window.removeEventListener('keydown', initAudio);
    };
  }, []);

  const { rifle, pistol, active, reloadSeconds } = weapons;
  const payout = extractionPayout(stats);
  const healthRatio = Math.max(0, Math.min(1, health / maxHealth));

  return (
    <div ref={hudRef} className={`hud-container${decoys.aiming ? ' aiming-decoy' : ''}`}>
      <div className="mission-strip">
        <div className="mission-goal">
          <div className="floor-heading">
            <div className="floor-name">Floor {String(stats.floor).padStart(2, '0')}</div>
            <StealthStatus sightings={stats.timesSpotted} />
          </div>
          <div className="mission-task">
            {stats.cashTotal === 0 ? 'Reach the exit' : stats.cashCollected > 0 ? `Extract for $${payout.total.toLocaleString()}` : 'Collect cash and extract'}
          </div>
          <div className="mission-help">
            <span><kbd>{keyLabel(keys.map)}</kbd> Map</span>
            <span><kbd>Esc</kbd> {hasSavedRun && navigation?.inSpawn ? 'Saved run' : 'Pause'}</span>
          </div>
        </div>

        <div className="exit-bearing">
          {navigation && <Direction to="Exit" point={navigation} reached={navigation.atExit} />}
          {navigation?.waypoint && <Direction to="Pin" point={navigation.waypoint} />}
        </div>

        <div className="floor-stats">
          <div className="objective-row">
            <span className="objective-label">Loot</span>
            <span className="objective-value">
              ${stats.cashCollected.toLocaleString()} / ${stats.cashTotal.toLocaleString()}
            </span>
          </div>
          {payout.bonus > 0 && (
            <div className="objective-row bonus">
              <span className="objective-label">Bonus</span>
              <span className="objective-value">+${payout.bonus.toLocaleString()}</span>
            </div>
          )}
          {stats.bankedCash > 0 && (
            <div className="objective-row muted">
              <span className="objective-label">Bank</span>
              <span className="objective-value">${stats.bankedCash.toLocaleString()}</span>
            </div>
          )}
          <div className="objective-row muted">
            <span className="objective-label">Hostiles</span>
            <span className="objective-value">{stats.enemiesTotal - stats.enemiesKilled - (stats.enemiesSubdued ?? 0)}</span>
          </div>
        </div>
      </div>

      {decoys.aiming ? (
        <div className="spawn-hints decoy-hints">
          <span>Release <kbd>{keyLabel(keys.decoy)}</kbd> to throw</span>
          <span><kbd>RMB</kbd> Cancel</span>
        </div>
      ) : (ready || (stats.floor === 1 && navigation?.inSpawn)) && (
        <div className="spawn-hints">
          <span className={ready ? 'start-hint' : undefined}><kbd>{movementLabel(keys)}</kbd> {ready ? 'Move to start' : 'Move'}</span>
          <span><kbd>{keyLabel(keys.interact)}</kbd> Interact</span>
          <span><kbd>RMB</kbd> Aim &amp; sneak</span>
          <span><kbd>LMB</kbd> Fire</span>
        </div>
      )}

      <div className="hud-bottom-left">
        <div className="money-display">
          <div className="money-item">
            <DollarSign size={20} />
            <span>{money}</span>
          </div>
          <div className={`decoy-stock${decoys.remaining === 0 ? ' depleted' : ''}`} aria-live="polite">
            <kbd>{keyLabel(keys.decoy)}</kbd> Decoy ×{decoys.remaining}
          </div>
        </div>
        <div className={`health-row${healthRatio <= 0.35 ? ' critical' : ''}`}>
          <Plus size={20} strokeWidth={3} aria-hidden="true" />
          <div
            className="health-bar-container"
            role="meter"
            aria-label="Health"
            aria-valuemin={0}
            aria-valuemax={maxHealth}
            aria-valuenow={health}
          >
            <div className="health-bar-fill" style={{ width: `${healthRatio * 100}%` }} />
          </div>
          <span className="health-value">{Math.ceil(health)}</span>
        </div>
      </div>

      <div className="hud-bottom-right">
        <WeaponPanel
          keys={keys}
          ref={el => { weaponBoxRefs.current[0] = el; }}
          slot={1}
          name={assaultRifleConfig.displayName}
          mode={assaultRifleConfig.stats.fireMode}
          icon={assaultRifleIcon}
          active={active === 1}
          rounds={rifle}
          reloadSeconds={reloadSeconds}
          backupAvailable={pistol.ammo + pistol.reserve > 0}
        />
        <WeaponPanel
          keys={keys}
          ref={el => { weaponBoxRefs.current[1] = el; }}
          slot={2}
          name={pistolConfig.displayName}
          mode={pistolConfig.stats.fireMode}
          icon={pistolIcon}
          active={active === 2}
          rounds={pistol}
          reloadSeconds={reloadSeconds}
          backupAvailable={rifle.ammo + rifle.reserve > 0}
        />
      </div>
    </div>
  );
}
