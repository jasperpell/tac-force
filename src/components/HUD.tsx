import { useEffect, useState } from 'react';
import { Game } from '../engine/Game';
import { eventBus } from '../engine/EventBus';
import { soundSystem } from '../engine/SoundSystem';
import m4Icon from '../assets/m4_side.png';
import glock17Icon from '../assets/glock17_side.png';
import glock17Config from '../assets/3d-models/glock_17/glock17.json';
import { DollarSign } from 'lucide-react';

export function HUD({ gameRef }: { gameRef: React.MutableRefObject<Game | null> }) {
  const [ammo, setAmmo] = useState(30);
  const [maxAmmo, setMaxAmmo] = useState(30);
  const [reserve, setReserve] = useState(120);
  const [glock17Ammo, setGlock17Ammo] = useState(17);
  const [glock17MaxAmmo, setGlock17MaxAmmo] = useState(17);
  const [glock17Reserve, setGlock17Reserve] = useState(51);
  const [isReloading, setIsReloading] = useState(false);
  const [reloadDuration, setReloadDuration] = useState(2);
  const [activeWeapon, setActiveWeapon] = useState<1 | 2>(1);
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  const [money, setMoney] = useState(0);

  const syncWeaponAmmoFromGame = () => {
    const player = gameRef.current?.player;
    if (!player) return;
    const m4 = player.getWeaponAmmo('m4');
    const glock17 = player.getWeaponAmmo('glock17');
    setAmmo(m4.ammo);
    setMaxAmmo(m4.maxAmmo);
    setReserve(m4.reserve);
    setGlock17Ammo(glock17.ammo);
    setGlock17MaxAmmo(glock17.maxAmmo);
    setGlock17Reserve(glock17.reserve);
    setActiveWeapon(player.activeWeaponSlot);
  };

  // Sync initial state if game instance is ready
  useEffect(() => {
    syncWeaponAmmoFromGame();
  }, [gameRef]);

  // Event-driven reactive updates via EventBus (no setInterval polling!)
  useEffect(() => {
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

    return () => {
      unbindAmmo();
      unbindHealth();
      unbindMoney();
      unbindWeaponSwitch();
    };
  }, [gameRef]);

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

  const glock17CurrentPercent =
    glock17MaxAmmo > 0 ? Math.max(0, Math.min(1, glock17Ammo / glock17MaxAmmo)) : 0;
  const glock17TargetAmmo = glock17Ammo + Math.min(glock17MaxAmmo - glock17Ammo, glock17Reserve);
  const glock17TargetPercent = glock17MaxAmmo > 0 ? glock17TargetAmmo / glock17MaxAmmo : 0;
  const glock17DisplayPercent =
    isReloading && activeWeapon === 2 ? glock17TargetPercent : glock17CurrentPercent;
  const glock17TransitionDuration =
    isReloading && activeWeapon === 2 ? `${reloadDuration}s` : '0.15s';

  const renderWeaponBox = (
    weaponName: string,
    keybind: number,
    isActive: boolean,
    currentAmmo: number,
    reserveAmmo: number,
    percent: number,
    transitionDurationStr: string,
    icon?: string
  ) => {
    return (
      <div className={isActive ? 'weapon-primary' : 'weapon-secondary'}>
        <div
          className={`weapon-box ${isActive ? '' : 'small'}`}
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
    <div className="hud-container">
      <div className="hud-top-left">
        <div className="controls">
          <span>WASD</span>
          <span>Move</span>
          <span>RMB</span>
          <span>Aim</span>
          <span>LMB</span>
          <span>Shoot</span>
          <span>R</span>
          <span>Reload</span>
          <span>H</span>
          <span>Dev Mode</span>
        </div>
      </div>

      <div className="hud-bottom-left">
        <div className="money-display">
          <div className="money-item">
            <DollarSign size={20} />
            <span>{money}</span>
          </div>
        </div>
        <div className="health-bar-container">
          <div
            className="health-bar-fill"
            style={{ width: `${Math.max(0, Math.min(100, (health / maxHealth) * 100))}%` }}
          ></div>
        </div>
      </div>

      <div className="hud-bottom-right">
        {renderWeaponBox('M4', 1, activeWeapon === 1, ammo, reserve, displayPercent, transitionDuration, m4Icon)}
        {renderWeaponBox(
          glock17Config.displayName,
          2,
          activeWeapon === 2,
          glock17Ammo,
          glock17Reserve,
          glock17DisplayPercent,
          glock17TransitionDuration,
          glock17Icon
        )}
      </div>
    </div>
  );
}
