import { useEffect, useState } from 'react';
import { Game } from '../engine/Game';
import { eventBus } from '../engine/EventBus';
import { soundSystem } from '../engine/SoundSystem';
import assaultRifleIcon from '../assets/assault_rifle_side.png';
import pistolIcon from '../assets/pistol_side.png';
import assaultRifleConfig from '../assets/3d-models/assault_rifle/assault_rifle.json';
import pistolConfig from '../assets/3d-models/pistol/pistol.json';
import { DollarSign } from 'lucide-react';

export function HUD({ gameRef }: { gameRef: React.MutableRefObject<Game | null> }) {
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

  const pistolCurrentPercent =
    pistolMaxAmmo > 0 ? Math.max(0, Math.min(1, pistolAmmo / pistolMaxAmmo)) : 0;
  const pistolTargetAmmo = pistolAmmo + Math.min(pistolMaxAmmo - pistolAmmo, pistolReserve);
  const pistolTargetPercent = pistolMaxAmmo > 0 ? pistolTargetAmmo / pistolMaxAmmo : 0;
  const pistolDisplayPercent =
    isReloading && activeWeapon === 2 ? pistolTargetPercent : pistolCurrentPercent;
  const pistolTransitionDuration =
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
        {renderWeaponBox(
          assaultRifleConfig.displayName,
          1,
          activeWeapon === 1,
          ammo,
          reserve,
          displayPercent,
          transitionDuration,
          assaultRifleIcon
        )}
        {renderWeaponBox(
          pistolConfig.displayName,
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
