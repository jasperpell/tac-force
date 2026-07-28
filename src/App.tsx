import { useEffect, useRef } from 'react';
import { HUD } from './components/HUD';
import { Game } from './engine/Game';
import './index.css';

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;

    // Set full screen canvas
    const resize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', resize);
    resize();

    // Start Game
    const game = new Game(canvasRef.current);
    gameRef.current = game;
    (window as any).game = game;
    game.start();

    return () => {
      window.removeEventListener('resize', resize);
      game.stop();
      gameRef.current = null;
      delete (window as any).game;
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} />
      <HUD gameRef={gameRef} />
    </>
  );
}

export default App;
