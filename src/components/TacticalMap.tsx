import { useLayoutEffect, useRef } from 'react';
import { Diamond, Navigation2 } from 'lucide-react';
import { describeExit, drawFloorMap } from '../engine/FloorMap';
import type { FloorMap } from '../engine/FloorMap';
import type { Vector2 } from '../engine/Vector2';
import './TacticalMap.css';

export function TacticalMap({ map }: { map: FloorMap }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => drawFloorMap(canvas.current!, map), [map]);

  function position(point: Vector2) {
    const { x, y, w, h } = map.bounds;
    return { left: `${(point.x - x) / w * 100}%`, top: `${(point.y - y) / h * 100}%` };
  }

  return (
    <figure className="tactical-map">
      <figcaption>
        <span>Floor {String(map.floor).padStart(2, '0')}</span>
        <span>{describeExit(map.navigation)}</span>
      </figcaption>
      <div className="map-frame">
        <canvas ref={canvas} aria-label="Explored floor plan, north up. One square per tile." />
        <span className="map-exit" style={position(map.exit)}><Diamond /></span>
        <span className="map-player" style={position(map.player)}>
          <Navigation2 fill="currentColor" style={{ transform: `rotate(${map.facing + Math.PI / 2}rad)` }} />
        </span>
      </div>
      <div className="map-legend">
        <span><Navigation2 fill="currentColor" /> You</span>
        <span><Diamond /> Exit</span>
        <span>Door</span>
        <span>Glass</span>
      </div>
    </figure>
  );
}
