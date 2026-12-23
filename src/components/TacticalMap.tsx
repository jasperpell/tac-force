import { useLayoutEffect, useRef, useState } from 'react';
import { Crosshair, Diamond, DollarSign, MapPin, Navigation2, Plus, X } from 'lucide-react';
import { describeBearing, describeExit, drawFloorMap, mapPoint } from '../engine/FloorMap';
import type { FloorMap } from '../engine/FloorMap';
import { bearingTo } from '../engine/Navigation';
import type { Vector2 } from '../engine/Vector2';
import './TacticalMap.css';

interface TacticalMapProps {
  map: FloorMap;
  onWaypointChange: (point: Vector2 | null) => void;
}

export function TacticalMap({ map, onWaypointChange }: TacticalMapProps) {
  const [cursor, setCursor] = useState<Vector2 | null>(null);
  const { bounds, tileSize, waypoint } = map;
  const start = waypoint ?? map.player;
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
        <button
          className="map-plan"
          aria-label="Pin a location on the floor plan. North is up. Arrow keys move by one tile, Enter places the pin."
          onClick={event => {
            if (event.detail === 0) {
              onWaypointChange(cursor ?? start);
            } else {
              const rect = canvas.current!.getBoundingClientRect();
              onWaypointChange(mapPoint(map,
                bounds.x + (event.clientX - rect.left) * bounds.w / rect.width,
                bounds.y + (event.clientY - rect.top) * bounds.h / rect.height,
              ));
            }
            setCursor(null);
          }}
          onBlur={() => setCursor(null)}
          onKeyDown={event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const x = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
            const y = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
            if (!x && !y) return;
            event.preventDefault();
            const from = cursor ?? start;
            setCursor(mapPoint(map, from.x + x * tileSize, from.y + y * tileSize));
          }}
        >
          <canvas ref={canvas} aria-hidden="true" />
        </button>
        {map.supplies.map((item, index) => {
          const label = item.kind === 'cash' ? `Cash · $${item.value.toLocaleString()}` : 'Medkit';
          return (
            <button
              key={index}
              className={`map-supply map-${item.kind}`}
              title={label}
              aria-label={`Pin ${label}`}
              aria-pressed={waypoint?.distSq(item.pos) === 0}
              onClick={() => onWaypointChange(waypoint?.distSq(item.pos) === 0 ? null : item.pos)}
              style={position(item.pos)}
            >
              {item.kind === 'cash' ? <DollarSign /> : <Plus />}
            </button>
          );
        })}
        <span className="map-exit" style={position(map.exit)}><Diamond /></span>
        <span className="map-player" style={position(map.player)}>
          <Navigation2 fill="currentColor" style={{ transform: `rotate(${map.facing + Math.PI / 2}rad)` }} />
        </span>
        {waypoint && <MapPin className="map-pin" style={position(waypoint)} aria-hidden="true" />}
        {cursor && <Crosshair className="map-cursor" style={position(cursor)} aria-hidden="true" />}
      </div>
      <div className="map-legend">
        <span><Navigation2 fill="currentColor" /> You</span>
        <span><Diamond /> Exit</span>
        <span className="map-door">Door</span>
        <span className="map-glass">Glass</span>
        <span><i className="map-cash"><DollarSign /></i> Cash</span>
        <span><i className="map-medkit"><Plus /></i> Medkit</span>
      </div>
      <div className="map-pin-controls" aria-live="polite">
        {cursor ? (
          <span>{describeBearing(bearingTo(map.player, cursor, tileSize))} · Enter to pin</span>
        ) : map.navigation.waypoint ? (
          <>
            <span>Pin · {describeBearing(map.navigation.waypoint)}</span>
            <button onClick={() => onWaypointChange(null)}><X /> Clear pin</button>
          </>
        ) : <span>Click to pin · Arrows + Enter</span>}
      </div>
    </figure>
  );
}
