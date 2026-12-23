import { VISION_FOV_HALF_ANGLE_DEG } from '../entities/Cash';
import type { LargeCabinet } from '../entities/LargeCabinet';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Vector2 } from './Vector2';

interface ViewInput {
  eye: Vector2;
  facing: number;
  left: number;
  top: number;
  width: number;
  height: number;
  walls: LineSegment[];
  wallsVersion?: number;
  cabinets: LargeCabinet[];
}

export class PlayerView {
  readonly polygon = new Path2D();
  readonly cone = new Path2D();
  readonly empty: boolean;
  private readonly input: ViewInput;
  private readonly cover: { cabinet: LargeCabinet; x: number; y: number; version: number }[];

  constructor(input: ViewInput) {
    this.input = input;
    const { eye, facing, left, top, width, height, walls, cabinets } = input;
    // Actors can move cover without changing the map's wall version.
    this.cover = cabinets.map(cabinet => ({
      cabinet, x: cabinet.pos.x, y: cabinet.pos.y, version: cabinet.shapeVersion,
    }));

    const offset = Math.hypot(eye.x - left - width / 2, eye.y - top - height / 2);
    const radius = Math.hypot(width, height) / 2 + 120 + offset;
    const segments = Raycaster.cullSegmentsToRadius(walls, eye, radius).filter(w => !w.isWindow);
    for (const cab of cabinets) {
      const limit = radius + Math.hypot(cab.w, cab.h) * 0.5;
      if (Math.abs(cab.pos.x - eye.x) > limit || Math.abs(cab.pos.y - eye.y) > limit) continue;
      segments.push(...Raycaster.cullSegmentsToRadius(cab.getVisionSegments(eye), eye, radius));
    }
    // The extra space closes the polygon outside the frame, including during camera shake.
    const pad = 48;
    segments.push(...Raycaster.getBoundingBoxSegments(
      Math.min(left, eye.x) - pad, Math.min(top, eye.y) - pad,
      Math.max(left + width, eye.x) + pad, Math.max(top + height, eye.y) + pad,
    ));
    const points = Raycaster.getVisibilityPolygon(eye, segments);
    this.empty = points.length === 0;
    for (const point of points) this.polygon.lineTo(point.x, point.y);
    this.polygon.closePath();

    const half = VISION_FOV_HALF_ANGLE_DEG * Math.PI / 180;
    this.cone.moveTo(eye.x, eye.y);
    this.cone.arc(eye.x, eye.y, Math.max(3000, radius), facing - half, facing + half);
    this.cone.closePath();
  }

  matches(next: ViewInput): boolean {
    const last = this.input;
    return next.wallsVersion !== undefined && last.wallsVersion === next.wallsVersion && last.walls === next.walls &&
      last.left === next.left && last.top === next.top && last.width === next.width && last.height === next.height &&
      last.eye.x === next.eye.x && last.eye.y === next.eye.y && last.facing === next.facing &&
      this.cover.length === next.cabinets.length && this.cover.every(({ cabinet, x, y, version }, i) =>
        cabinet === next.cabinets[i] && cabinet.pos.x === x && cabinet.pos.y === y && cabinet.shapeVersion === version);
  }

  // Both tests operate in world space, before applying the camera transform.
  contains(ctx: CanvasRenderingContext2D, { x, y }: Vector2): boolean {
    const { left, top, width, height } = this.input;
    return x >= left && x < left + width && y >= top && y < top + height &&
      ctx.isPointInPath(this.cone, x, y) && ctx.isPointInPath(this.polygon, x, y);
  }

  remember(mask: CanvasRenderingContext2D) {
    if (this.empty) return;
    const { left, top, width, height } = this.input;
    mask.save();
    mask.beginPath();
    mask.rect(left, top, width, height);
    mask.clip();
    mask.clip(this.polygon);
    mask.fillStyle = '#ffffff';
    mask.fill(this.cone);
    mask.restore();
  }
}
