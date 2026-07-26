import { useEffect, useRef } from 'react';
import { HUD } from './components/HUD';
import { Game } from './engine/Game';
import './index.css';

function App() {
  const canvas2dRef = useRef<HTMLCanvasElement>(null);
  const canvas3dRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    if (!canvas2dRef.current || !canvas3dRef.current) return;

    // Set full screen canvas
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas2dRef.current) {
        canvas2dRef.current.width = w;
        canvas2dRef.current.height = h;
      }
      if (canvas3dRef.current) {
        canvas3dRef.current.width = w;
        canvas3dRef.current.height = h;
      }
    };
    window.addEventListener('resize', resize);
    resize();

    // Start Game with 2D overlay canvas and 3D WebGL canvas
    const game = new Game(canvas2dRef.current, canvas3dRef.current);
    gameRef.current = game;
    game.start();

    return () => {
      window.removeEventListener('resize', resize);
      game.stop();
      gameRef.current = null;
    };
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <canvas
        ref={canvas3dRef}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 1 }}
      />
      <canvas
        ref={canvas2dRef}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 2 }}
      />
      <HUD gameRef={gameRef} />
    </div>
  );
}

export default App;
