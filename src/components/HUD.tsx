import { useEffect, useState } from 'react';
import { Game } from '../engine/Game';
import { soundSystem } from '../engine/SoundSystem';

export function HUD({ gameRef }: { gameRef: React.MutableRefObject<Game | null> }) {
  const [ammo, setAmmo] = useState(30);
  const [reserve, setReserve] = useState(120);
  const [isReloading, setIsReloading] = useState(false);
  
  useEffect(() => {
    const interval = setInterval(() => {
      if (gameRef.current) {
        setAmmo(gameRef.current.player.ammo);
        setReserve(gameRef.current.player.reserveAmmo);
        setIsReloading(gameRef.current.player.isReloading);
      }
    }, 100);
    return () => clearInterval(interval);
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

      <div className="hud-bottom-right">
        <div className="weapon-name">M4</div>
        <div className={`ammo-count ${isReloading ? 'reloading' : ''}`}>
          {isReloading ? 'RELOADING' : `${ammo} / ${reserve}`}
        </div>
      </div>
    </div>
  );
}

