import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Game } from '../engine/Game';
import { eventBus } from '../engine/EventBus';
import type { Navigation, RunStats } from '../engine/EventBus';
import { soundSystem } from '../engine/SoundSystem';
import assaultRifleIcon from '../assets/assault_rifle_side.png';
import pistolIcon from '../assets/pistol_side.png';
import assaultRifleConfig from '../assets/3d-models/assault_rifle/assault_rifle.json';
import pistolConfig from '../assets/3d-models/pistol/pistol.json';
import { Check, DollarSign, Navigation2 } from 'lucide-react';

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

export function HUD({ gameRef, paused }: { gameRef: React.RefObject<Game | null>; paused: boolean }) {
  const hudRef = useRef<HTMLDivElement>(null);
  const weaponBoxRefs = useRef<Array<HTMLDivElement | null>>([null, null]);
  const [ammo, setAmmo] = useState(30);
  const [maxAmmo, setMaxAmmo] = useState(30);
  const [reserve, setReserve] = useState(120);
  const [pistolAmmo, setPistolAmmo] = useState(17);
  const [pistolMaxAmmo, setPistolMaxAmmo] = useState(17);
  const [pistolReserve, setPistolReserve] = useState(51);
  const [isReloading, setIsReloading] = useState(false);
  const [reloadDuration, setReloadDuration] = useState(2);
  const [activeWeapon, setActiveWeapon] = useState<1 | 2>(1);
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  const [money, setMoney] = useState(0);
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
      const assaultRifle = player.getWeaponAmmo('assault_rifle');
      const pistol = player.getWeaponAmmo('pistol');
      setAmmo(assaultRifle.ammo);
      setMaxAmmo(assaultRifle.maxAmmo);
      setReserve(assaultRifle.reserve);
      setPistolAmmo(pistol.ammo);
      setPistolMaxAmmo(pistol.maxAmmo);
      setPistolReserve(pistol.reserve);
      setActiveWeapon(player.activeWeaponSlot);
    };
    syncWeaponAmmoFromGame();

    const unbindAmmo = eventBus.on('weapon:ammoChanged', (data) => {
      syncWeaponAmmoFromGame();
      setIsReloading(data.isReloading);
      setReloadDuration(data.reloadDuration);
    });

    const unbindHealth = eventBus.on('player:healthChanged', (data) => {
      setHealth(data.health);
      setMaxHealth(data.maxHealth);
    });

    const unbindMoney = eventBus.on('player:moneyChanged', (data) => {
      setMoney(data.money);
    });

    const unbindWeaponSwitch = eventBus.on('weapon:switched', (data) => {
      setActiveWeapon(data.activeWeapon);
      syncWeaponAmmoFromGame();
    });

    const unbindStats = eventBus.on('game:statsChanged', (data) => {
      setStats(data);
    });

    const unbindNavigation = eventBus.on('game:navigationChanged', setNavigation);

    const initialStats = gameRef.current?.getRunStats();
    if (initialStats) {
      setStats(initialStats);
    }

    return () => {
      unbindAmmo();
      unbindHealth();
      unbindMoney();
      unbindWeaponSwitch();
      unbindStats();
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

  const currentPercent = maxAmmo > 0 ? Math.max(0, Math.min(1, ammo / maxAmmo)) : 0;
  const targetAmmo = ammo + Math.min(maxAmmo - ammo, reserve);
  const targetPercent = maxAmmo > 0 ? targetAmmo / maxAmmo : 0;

  const displayPercent = isReloading && activeWeapon === 1 ? targetPercent : currentPercent;
  const transitionDuration = isReloading && activeWeapon === 1 ? `${reloadDuration}s` : '0.15s';

  const pistolCurrentPercent =
    pistolMaxAmmo > 0 ? Math.max(0, Math.min(1, pistolAmmo / pistolMaxAmmo)) : 0;
  const pistolTargetAmmo = pistolAmmo + Math.min(pistolMaxAmmo - pistolAmmo, pistolReserve);
  const pistolTargetPercent = pistolMaxAmmo > 0 ? pistolTargetAmmo / pistolMaxAmmo : 0;
  const pistolDisplayPercent =
    isReloading && activeWeapon === 2 ? pistolTargetPercent : pistolCurrentPercent;
  const pistolTransitionDuration =
    isReloading && activeWeapon === 2 ? `${reloadDuration}s` : '0.15s';

  const renderWeaponBox = (
    slotIndex: 0 | 1,
    weaponName: string,
    fireMode: string,
    keybind: number,
    isActive: boolean,
    currentAmmo: number,
    reserveAmmo: number,
    percent: number,
    transitionDurationStr: string,
    icon?: string
  ) => {
    let ammoToneClass = '';
    if (isActive) {
      if (isReloading) ammoToneClass = 'reloading';
      else if (percent <= 0.001) ammoToneClass = 'ammo-empty';
      else if (percent < 0.25) ammoToneClass = 'ammo-low';
    }
    const showReloadHint = percent < 0.25 && reserveAmmo > 0;
    return (
      <div className={isActive ? 'weapon-primary' : 'weapon-secondary'}>
        <div
          ref={(el) => {
            weaponBoxRefs.current[slotIndex] = el;
          }}
          className={`weapon-box ${isActive ? '' : 'small'} ${ammoToneClass}`.trim()}
          style={
            {
              '--ammo-percent': percent,
              '--reload-duration': transitionDurationStr,
            } as React.CSSProperties
          }
        >
          <div className="weapon-box-border-top">
            <div className="edge-fill"></div>
          </div>
          <div className="weapon-box-border-left">
            <div className="edge-fill"></div>
          </div>
          <div className={`weapon-box-border-bottom ${isActive ? 'hidden' : ''}`}>
            <div className="edge-fill"></div>
          </div>

          {icon ? (
            <img src={icon} alt={weaponName} className="weapon-icon" />
          ) : (
            <span className="weapon-placeholder">{weaponName}</span>
          )}

          {isActive && (
            <div className="weapon-status">
              {isReloading ? 'Reloading' : showReloadHint ? 'R Reload' : fireMode}
            </div>
          )}

          <div className="weapon-box-bottom-edge">
            <div className="edge-left">
              <div className="edge-fill"></div>
            </div>
            <div className="ammo-count">
              <span>{currentAmmo + reserveAmmo}</span>
            </div>
            <div className="edge-mid">
              <div className="edge-fill"></div>
            </div>
            <div className="weapon-name">{weaponName}</div>
            <div className="edge-right">
              <div className="edge-fill"></div>
            </div>
          </div>
          <div className="weapon-box-right-edge">
            <div className="edge-top">
              <div className="edge-fill"></div>
            </div>
            <div className="keybind-number">{keybind}</div>
            <div className="edge-bottom">
              <div className="edge-fill"></div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div ref={hudRef} className="hud-container">
      <div className="mission-strip">
        <div className="mission-goal">
          <div className="floor-name">Floor {String(stats.floor).padStart(2, '0')}</div>
          <div className="mission-task">
            {stats.cashTotal === 0 ? 'Reach the exit' : money > 0 ? 'Extract to bank your cash' : 'Collect cash and extract'}
          </div>
          <div className="mission-help"><kbd>Esc</kbd> Pause</div>
        </div>

        <div className="exit-bearing">
          {navigation && (
            <>
              <div
                className="bearing-arrow"
                role="img"
                aria-label={navigation.atExit ? 'Exit reached' : `Exit bearing ${navigation.bearing} degrees clockwise from up`}
              >
                {navigation.atExit ? <Check size={18} /> : (
                  <Navigation2 size={17} fill="currentColor" style={{ transform: `rotate(${navigation.bearing}deg)` }} />
                )}
              </div>
              <span>{navigation.atExit ? 'At exit' : 'Exit'}</span>
              {!navigation.atExit && (
                <span className="bearing-distance">{navigation.meters}m</span>
              )}
            </>
          )}
        </div>

        <div className="floor-stats">
          <div className="objective-row">
            <span className="objective-label">Loot</span>
            <span className="objective-value">
              ${stats.cashCollected.toLocaleString()} / ${stats.cashTotal.toLocaleString()}
            </span>
          </div>
          {stats.bankedCash > 0 && (
            <div className="objective-row muted">
              <span className="objective-label">Bank</span>
              <span className="objective-value">${stats.bankedCash.toLocaleString()}</span>
            </div>
          )}
          <div className="objective-row muted">
            <span className="objective-label">Hostiles</span>
            <span className="objective-value">{stats.enemiesTotal - stats.enemiesKilled}</span>
          </div>
        </div>
      </div>

      {stats.floor === 1 && navigation?.inSpawn && (
        <div className="spawn-hints">
          <span><kbd>WASD</kbd> Move</span>
          <span><kbd>E</kbd> Interact</span>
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
        </div>
        <div className="health-row">
          <div className="health-bar-container">
            <div
              className="health-bar-fill"
              style={{ width: `${Math.max(0, Math.min(100, (health / maxHealth) * 100))}%` }}
            ></div>
          </div>
          <span className="health-value">{Math.ceil(health)}</span>
        </div>
      </div>

      <div className="hud-bottom-right">
        {renderWeaponBox(
          0,
          assaultRifleConfig.displayName,
          assaultRifleConfig.stats.fireMode,
          1,
          activeWeapon === 1,
          ammo,
          reserve,
          displayPercent,
          transitionDuration,
          assaultRifleIcon
        )}
        {renderWeaponBox(
          1,
          pistolConfig.displayName,
          pistolConfig.stats.fireMode,
          2,
          activeWeapon === 2,
          pistolAmmo,
          pistolReserve,
          pistolDisplayPercent,
          pistolTransitionDuration,
          pistolIcon
        )}
      </div>
    </div>
  );
}
