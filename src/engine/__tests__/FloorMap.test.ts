import { createCanvas } from 'canvas';
import { describe, expect, it } from 'vitest';
import { describeBearing, describeExit, drawFloorMap, mapPoint } from '../FloorMap';
import type { FloorMap } from '../FloorMap';
import { Map as Facility } from '../Map';
import { floorRandom } from '../RunCode';
import { Vector2 } from '../Vector2';

describe('Tactical map', () => {
  it('shows only the explored part of each wall, even after redrawing a new floor', () => {
    const explored = createCanvas(160, 160);
    const ctx = explored.getContext('2d');
    ctx.fillRect(40, 40, 40, 80);
    const plan = [{
      p1: new Vector2(40, 60), p2: new Vector2(120, 60), isDoor: true,
    }];
    const data: FloorMap = {
      floor: 1, tileSize: 40, plan, supplies: [],
      bounds: { x: 40, y: 40, w: 80, h: 80 },
      explored: explored as unknown as HTMLCanvasElement,
      player: new Vector2(60, 60), facing: 0, exit: new Vector2(100, 100),
      navigation: { bearing: 135, tiles: 2, inSpawn: true, atExit: false },
    };
    const canvas = createCanvas(1, 1);
    const pixel = (x: number, y: number) =>
      [...canvas.getContext('2d').getImageData(x, y, 1, 1).data];
    drawFloorMap(canvas as unknown as HTMLCanvasElement, data);
    expect(pixel(20, 20)).not.toEqual(pixel(20, 60)); // Door vs. open floor.
    expect(pixel(60, 20)).toEqual(pixel(60, 60)); // Door and floor both hidden.
    expect(pixel(20, 60)).not.toEqual(pixel(60, 60));

    ctx.clearRect(0, 0, 160, 160);
    drawFloorMap(canvas as unknown as HTMLCanvasElement, data);
    expect(pixel(20, 20)).toEqual(pixel(60, 60));
    expect(pixel(20, 60)).toEqual(pixel(60, 60));
  });

  it('does not broadcast changes in door or window state', () => {
    const map = new Facility(32, 32, floorRandom(0, 1));
    const before = structuredClone(map.floorPlan);
    const door = map.getSegments().find(segment => segment.isDoor)!;
    const glass = map.getSegments().find(segment => segment.isWindow)!;
    map.shatterWindow(glass.id!);
    map.interactDoorById(door.doorId!, door.p1.x + 10, door.p1.y + 5);
    map.update(1 / 60, door.p1);
    expect(map.getDoorAngle(door.doorId!)).not.toBe(0);
    expect(map.getSegments().includes(glass)).toBe(false);
    expect(map.floorPlan).toEqual(before);
  });

  it('bounds free placement to the facility, excluding the padded tile on each side', () => {
    const map = { bounds: { x: 40, y: 80, w: 600, h: 360 }, tileSize: 40 };
    expect(mapPoint(map, 10, 0)).toEqual(new Vector2(80, 120));
    expect(mapPoint(map, 800, 900)).toEqual(new Vector2(600, 400));
    expect(mapPoint(map, 142.25, 320)).toEqual(new Vector2(142.25, 320));
    expect(describeBearing({ bearing: 0, tiles: 0 })).toBe('Here');
  });

  it('gives the same distance as the HUD and wraps north correctly', () => {
    const navigation = { bearing: 359, tiles: 1, inSpawn: false, atExit: false };
    expect(describeExit(navigation)).toBe('Exit · 1 tile N');
    expect(describeExit({ ...navigation, bearing: 225, tiles: 13 })).toBe('Exit · 13 tiles SW');
    expect(describeExit({ ...navigation, atExit: true, tiles: 0 })).toBe('At exit');
  });
});
