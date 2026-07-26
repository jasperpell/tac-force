import { useEffect, useState } from 'react';
import { Game } from '../engine/Game';
import { soundSystem } from '../engine/SoundSystem';
import m4Icon from '../assets/m4.svg';

export function HUD({ gameRef }: { gameRef: React.MutableRefObject<Game | null> }) {
  const [ammo, setAmmo] = useState(30);
  const [reserve, setReserve] = useState(120);
  const [isReloading, setIsReloading] = useState(false);
  const [activeWeapon, setActiveWeapon] = useState<1 | 2>(1);
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  
  useEffect(() => {
    const interval = setInterval(() => {
      if (gameRef.current) {
        setAmmo(gameRef.current.player.ammo);
        setReserve(gameRef.current.player.reserveAmmo);
        setIsReloading(gameRef.current.player.isReloading);
        setHealth(gameRef.current.player.health);
        setMaxHealth(gameRef.current.player.maxHealth);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [gameRef]);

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

  return (
    <div className="hud-container">
      <div className="hud-top-left">
        <div className="controls">
          <span>WASD</span><span>Move</span>
          <span>RMB</span><span>Aim</span>
          <span>LMB</span><span>Shoot</span>
          <span>R</span><span>Reload</span>
          <span>H</span><span>Toggle Accuracy</span>
        </div>
      </div>

      <div className="hud-bottom-left">
        <div className="health-bar-container">
          <div className="health-bar-fill" style={{ width: `${Math.max(0, Math.min(100, (health / maxHealth) * 100))}%` }}></div>
        </div>
      </div>

      <div className="hud-bottom-right">
        {/* M4 */}
        <div className={activeWeapon === 1 ? "weapon-primary" : "weapon-secondary"}>
          <div className={`weapon-box ${activeWeapon === 1 ? '' : 'small'}`}>
            <img src={m4Icon} alt="M4" className="weapon-icon" />
            <div className={`weapon-box-bottom-edge ${activeWeapon === 1 ? '' : 'hidden'}`}>
              <div className="edge-left"></div>
              <div className={`ammo-count ${isReloading ? 'reloading' : ''}`}>
                {isReloading ? 'RELOADING' : (
                  <>
                    <span>{ammo}</span>
                    <span className="slash">/</span>
                    <span>{reserve}</span>
                  </>
                )}
              </div>
              <div className="edge-mid"></div>
              <div className="weapon-name">M4</div>
              <div className="edge-right"></div>
            </div>
            <div className="weapon-box-right-edge">
              <div className="edge-top"></div>
              <div className="keybind-number">1</div>
              <div className="edge-bottom"></div>
            </div>
          </div>
        </div>

        {/* Pistol */}
        <div className={activeWeapon === 2 ? "weapon-primary" : "weapon-secondary"}>
          <div className={`weapon-box ${activeWeapon === 2 ? '' : 'small'}`}>
            <span className="weapon-placeholder">Pistol</span>
            <div className={`weapon-box-bottom-edge ${activeWeapon === 2 ? '' : 'hidden'}`}>
              <div className="edge-left"></div>
              <div className="ammo-count">
                <span>15</span>
                <span className="slash">/</span>
                <span>60</span>
              </div>
              <div className="edge-mid"></div>
              <div className="weapon-name">Pistol</div>
              <div className="edge-right"></div>
            </div>
            <div className="weapon-box-right-edge">
              <div className="edge-top"></div>
              <div className="keybind-number">2</div>
              <div className="edge-bottom"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

