import { Vector2 } from '../engine/Vector2';
import { WALL_PADDING } from '../engine/Placement';
import type { LineSegment } from '../engine/Raycaster';
import type { CabinetCollider } from './LargeCabinet';

export class SmallCabinet {
  pos: Vector2;
  vel: Vector2;
  w: number;
  h: number;
  wallSide: number;

  constructor(x: number, y: number, w: number, h: number, wallSide: number = 0) {
    this.pos = new Vector2(x + w / 2, y + h / 2); // store center
    this.vel = new Vector2(0, 0);
    this.w = w;
    this.h = h;
    this.wallSide = wallSide;
  }

  getSegments(): LineSegment[] {
    const hw = this.w / 2;
    const hh = this.h / 2;
    const x = this.pos.x;
    const y = this.pos.y;
    const corners = [
      new Vector2(x - hw, y - hh),
      new Vector2(x + hw, y - hh),
      new Vector2(x + hw, y + hh),
      new Vector2(x - hw, y + hh),
    ];
    const segments: LineSegment[] = [];
    for (let i = 0; i < 4; i++) {
      segments.push({ p1: corners[i], p2: corners[(i + 1) % 4] });
    }
    return segments;
  }

  update(_dt: number, walls: LineSegment[], actor: CabinetCollider, deferWallResolve: boolean = false) {
    const actorPos = actor.pos;
    const actorRadius = actor.radius;

    // Actor pushing logic (Circle vs AABB)
    const closestX = Math.max(this.pos.x - this.w / 2, Math.min(actorPos.x, this.pos.x + this.w / 2));
    const closestY = Math.max(this.pos.y - this.h / 2, Math.min(actorPos.y, this.pos.y + this.h / 2));
    const closestAABBPoint = new Vector2(closestX, closestY);

    const distSq = actorPos.distSq(closestAABBPoint);
    if (distSq < actorRadius * actorRadius) {
      // 1x1 cabinet is 20x20 px (0.5x0.5 tiles), 2x1 cabinet is 40x20 or 20x40 px (1x0.5 or 0.5x1 tiles)
      const is2x1 = Math.max(this.w, this.h) > 30;
      
      // 2x1 is twice as heavy as 1x1
      const speedMult = is2x1 ? 0.3 : 0.8;
      actor.pushingCabinetSpeedMult = Math.min(actor.pushingCabinetSpeedMult, speedMult);
      
      const dist = Math.sqrt(distSq);
      const overlap = actorRadius - dist;
      
      let pushDir: Vector2;
      if (dist === 0) {
        pushDir = new Vector2(1, 0); // fallback if centers perfectly overlap
      } else {
        pushDir = closestAABBPoint.sub(actorPos).normalize();
      }

      // Actor and cabinet push each other out
      const cabinetPushRatio = is2x1 ? 0.3 : 0.7; // 2x1 resists movement more
      const actorPushRatio = 1.0 - cabinetPushRatio;
      
      this.pos.x += pushDir.x * overlap * cabinetPushRatio;
      this.pos.y += pushDir.y * overlap * cabinetPushRatio;
      
      actorPos.x -= pushDir.x * overlap * actorPushRatio;
      actorPos.y -= pushDir.y * overlap * actorPushRatio;
    }

    if (!deferWallResolve) {
      this.resolveWalls(walls);
    }
  }

  resolveWalls(walls: LineSegment[]) {
    // Cabinet vs Walls (AABB vs Axis-Aligned LineSegment)
    const thickness = WALL_PADDING;
    for (const wall of walls) {
      const minX = Math.min(wall.p1.x, wall.p2.x) - thickness;
      const maxX = Math.max(wall.p1.x, wall.p2.x) + thickness;
      const minY = Math.min(wall.p1.y, wall.p2.y) - thickness;
      const maxY = Math.max(wall.p1.y, wall.p2.y) + thickness;

      const cabMinX = this.pos.x - this.w / 2;
      const cabMaxX = this.pos.x + this.w / 2;
      const cabMinY = this.pos.y - this.h / 2;
      const cabMaxY = this.pos.y + this.h / 2;

      if (cabMaxX > minX && cabMinX < maxX && cabMaxY > minY && cabMinY < maxY) {
        // Resolve overlap
        const overlapLeft = cabMaxX - minX;
        const overlapRight = maxX - cabMinX;
        const overlapTop = cabMaxY - minY;
        const overlapBottom = maxY - cabMinY;

        const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);

        if (minOverlap === overlapLeft) {
          this.pos.x -= overlapLeft;
        } else if (minOverlap === overlapRight) {
          this.pos.x += overlapRight;
        } else if (minOverlap === overlapTop) {
          this.pos.y -= overlapTop;
        } else if (minOverlap === overlapBottom) {
          this.pos.y += overlapBottom;
        }
      }
    }
  }

  get name(): string {
    const is2x1 = Math.max(this.w, this.h) > 30;
    return is2x1 ? "Low\nCabinet\n2" : "Low\nCabinet\n1";
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false, isDevMode: boolean = false) {
    const left = this.pos.x - this.w / 2;
    const top = this.pos.y - this.h / 2;

    // Very light contact shadow so low cabinets stay grounded yet unmistakably lower than tall cabinets
    ctx.fillStyle = isDim ? 'rgba(0, 0, 0, 0.08)' : 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(left + 0.8, top + 0.9, this.w, this.h);

    ctx.fillStyle = isDim ? '#7f7b71' : '#dad4c2'; // lighter low-profile cabinet top
    ctx.fillRect(left, top, this.w, this.h);
    
    // Crisp thin border for low-profile feel
    ctx.strokeStyle = isDim ? '#5a564e' : '#a7a191';
    ctx.lineWidth = 0.85;
    ctx.strokeRect(left, top, this.w, this.h);
    
    // Draw U-shaped handles on the FRONT edge (facing away from the wall into the room)
    const handleColor = isDim ? '#646058' : '#e4dfd2';
    ctx.strokeStyle = handleColor;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawHandleOnEdge = (cx: number, cy: number, side: number) => {
      ctx.beginPath();
      if (side === 0) { // Top wall -> Front faces SOUTH (bottom edge)
        ctx.moveTo(cx - 3, cy);
        ctx.lineTo(cx - 3, cy + 1.5);
        ctx.lineTo(cx + 3, cy + 1.5);
        ctx.lineTo(cx + 3, cy);
      } else if (side === 1) { // Right wall -> Front faces WEST (left edge)
        ctx.moveTo(cx, cy - 3);
        ctx.lineTo(cx - 1.5, cy - 3);
        ctx.lineTo(cx - 1.5, cy + 3);
        ctx.lineTo(cx, cy + 3);
      } else if (side === 2) { // Bottom wall -> Front faces NORTH (top edge)
        ctx.moveTo(cx - 3, cy);
        ctx.lineTo(cx - 3, cy - 1.5);
        ctx.lineTo(cx + 3, cy - 1.5);
        ctx.lineTo(cx + 3, cy);
      } else { // Left wall -> Front faces EAST (right edge)
        ctx.moveTo(cx, cy - 3);
        ctx.lineTo(cx + 1.5, cy - 3);
        ctx.lineTo(cx + 1.5, cy + 3);
        ctx.lineTo(cx, cy + 3);
      }
      ctx.stroke();
    };

    const side = this.wallSide;
    if (side === 0) { // Bottom edge
      const frontY = this.pos.y + this.h / 2;
      if (this.w > this.h) {
        drawHandleOnEdge(this.pos.x - this.w / 4, frontY, side);
        drawHandleOnEdge(this.pos.x + this.w / 4, frontY, side);
      } else {
        drawHandleOnEdge(this.pos.x, frontY, side);
      }
    } else if (side === 1) { // Left edge
      const frontX = this.pos.x - this.w / 2;
      if (this.h > this.w) {
        drawHandleOnEdge(frontX, this.pos.y - this.h / 4, side);
        drawHandleOnEdge(frontX, this.pos.y + this.h / 4, side);
      } else {
        drawHandleOnEdge(frontX, this.pos.y, side);
      }
    } else if (side === 2) { // Top edge
      const frontY = this.pos.y - this.h / 2;
      if (this.w > this.h) {
        drawHandleOnEdge(this.pos.x - this.w / 4, frontY, side);
        drawHandleOnEdge(this.pos.x + this.w / 4, frontY, side);
      } else {
        drawHandleOnEdge(this.pos.x, frontY, side);
      }
    } else { // Right edge
      const frontX = this.pos.x + this.w / 2;
      if (this.h > this.w) {
        drawHandleOnEdge(frontX, this.pos.y - this.h / 4, side);
        drawHandleOnEdge(frontX, this.pos.y + this.h / 4, side);
      } else {
        drawHandleOnEdge(frontX, this.pos.y, side);
      }
    }

    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';

    if (isDevMode) {
      ctx.save();
      const lines = this.name.split('\n');
      ctx.font = '4.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isDim ? '#404040' : '#505050';

      const lineHeight = 5;
      const totalHeight = lines.length * lineHeight;
      const startY = this.pos.y - totalHeight / 2 + lineHeight / 2;

      // Add padding to constrain text within cabinet bounds
      const padding = 1.5;
      const maxWidth = this.w - padding * 2;

      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], this.pos.x, startY + i * lineHeight, maxWidth);
      }
      ctx.restore();
    }
  }
}
