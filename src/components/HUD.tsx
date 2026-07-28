import { useEffect, useState } from 'react';
import { Game } from '../engine/Game';
import { eventBus } from '../engine/EventBus';
import { soundSystem } from '../engine/SoundSystem';
import m4Icon from '../assets/m4.svg';
import { DollarSign } from 'lucide-react';

export function HUD({ gameRef }: { gameRef: React.MutableRefObject<Game | null> }) {
  const [ammo, setAmmo] = useState(30);
  const [maxAmmo, setMaxAmmo] = useState(30);
  const [reserve, setReserve] = useState(120);
  const [isReloading, setIsReloading] = useState(false);
  const [reloadDuration, setReloadDuration] = useState(2);
  const [activeWeapon, setActiveWeapon] = useState<1 | 2>(1);
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  const [money, setMoney] = useState(0);

  // Sync initial state if game instance is ready
  useEffect(() => {
    if (gameRef.current) {
      setAmmo(gameRef.current.player.ammo);
      setMaxAmmo(gameRef.current.player.maxAmmo);
      setReserve(gameRef.current.player.reserveAmmo);
      setIsReloading(gameRef.current.player.isReloading);
      setReloadDuration(gameRef.current.player.reloadDuration || 2);
      setHealth(gameRef.current.player.health);
      setMaxHealth(gameRef.current.player.maxHealth);
      setMoney(gameRef.current.player.money || 0);
    }
  }, [gameRef]);

  // Event-driven reactive updates via EventBus (no setInterval polling!)
  useEffect(() => {
    const unbindAmmo = eventBus.on('weapon:ammoChanged', (data) => {
      setAmmo(data.ammo);
      setMaxAmmo(data.maxAmmo);
      setReserve(data.reserveAmmo);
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
    });

    return () => {
      unbindAmmo();
      unbindHealth();
      unbindMoney();
      unbindWeaponSwitch();
    };
  }, []);

  // Keyboard weapon selection fallback listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '1') setActiveWeapon(1);
      if (e.key === '2') setActiveWeapon(2);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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

  const displayPercent = isReloading ? targetPercent : currentPercent;
  const transitionDuration = isReloading ? `${reloadDuration}s` : '0.15s';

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
        {renderWeaponBox('Pistol', 2, activeWeapon === 2, 75, 0, 1.0, '0.15s')}
      </div>
    </div>
  );
}
