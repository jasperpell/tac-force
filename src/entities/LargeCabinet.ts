import { Vector2 } from '../engine/Vector2';
import { WALL_PADDING } from '../engine/Placement';
import type { LineSegment } from '../engine/Raycaster';
import { dentSegmentList } from '../engine/Raycaster';

// Structural type shared by anything that can bump into/push a tall cabinet
// (Player, Enemy, ...) so this class doesn't need to depend on a concrete actor class.
export interface CabinetCollider {
  pos: Vector2;
  radius: number;
  pushingCabinetSpeedMult: number;
}

export class LargeCabinet {
  pos: Vector2;
  vel: Vector2;
  w: number;
  h: number;
  wallSide: number;
  localSegments: LineSegment[];
  shapeVersion = 0;

  constructor(x: number, y: number, w: number, h: number, wallSide: number = 0) {
    this.pos = new Vector2(x + w / 2, y + h / 2); // store center
    this.vel = new Vector2(0, 0);
    this.w = w;
    this.h = h;
    this.wallSide = wallSide;

    const hw = w / 2;
    const hh = h / 2;
    this.localSegments = [
      { p1: new Vector2(-hw, -hh), p2: new Vector2(hw, -hh), isLargeCabinet: true, sideTag: 'top' },
      { p1: new Vector2(hw, -hh), p2: new Vector2(hw, hh), isLargeCabinet: true, sideTag: 'right' },
      { p1: new Vector2(hw, hh), p2: new Vector2(-hw, hh), isLargeCabinet: true, sideTag: 'bottom' },
      { p1: new Vector2(-hw, hh), p2: new Vector2(-hw, -hh), isLargeCabinet: true, sideTag: 'left' }
    ];
  }

  getSegments(): LineSegment[] {
    return this.localSegments.map(s => ({
      p1: s.p1.add(this.pos),
      p2: s.p2.add(this.pos),
      isLargeCabinet: true,
      cabinet: this,
      localSeg: s,
      sideTag: s.sideTag
    }));
  }

  getVisionSegments(eyePos: Vector2): LineSegment[] {
    const dirFromEye = eyePos.sub(this.pos);
    return this.getSegments().filter(s => {
      const mid = s.p1.add(s.p2).mul(0.5);
      const dirFromCenter = mid.sub(this.pos);
      return dirFromCenter.dot(dirFromEye) <= 0;
    });
  }

  dent(localSeg: LineSegment, hitPos: Vector2, bulletDir: Vector2, radius: number = 1, depth: number = 1) {
    const localHitPos = hitPos.sub(this.pos);
    const hw = this.w / 2;
    const hh = this.h / 2;
    const maxDepth = Math.min(4, Math.min(hw, hh) * 0.25);
    this.shapeVersion++;
    dentSegmentList(this.localSegments, localSeg, localHitPos, bulletDir, radius, depth, hw, hh, maxDepth);
  }

  update(_dt: number, walls: LineSegment[], player: CabinetCollider, deferWallResolve: boolean = false) {
    const playerPos = player.pos;
    const playerRadius = player.radius;

    // Player pushing logic (Circle vs AABB)
    const closestX = Math.max(this.pos.x - this.w / 2, Math.min(playerPos.x, this.pos.x + this.w / 2));
    const closestY = Math.max(this.pos.y - this.h / 2, Math.min(playerPos.y, this.pos.y + this.h / 2));
    const closestAABBPoint = new Vector2(closestX, closestY);

    const distSq = playerPos.distSq(closestAABBPoint);
    if (distSq < playerRadius * playerRadius) {
      // Tall cabinets are pushable but twice as heavy as Low Cabinet 2
      // Low Cabinet 2: speedMult = 0.3, cabinetPushRatio = 0.3
      // Tall Cabinet: speedMult = 0.15, cabinetPushRatio = 0.15
      const speedMult = 0.15;
      player.pushingCabinetSpeedMult = Math.min(player.pushingCabinetSpeedMult, speedMult);
      
      const dist = Math.sqrt(distSq);
      const overlap = playerRadius - dist;
      
      let pushDir: Vector2;
      if (dist === 0) {
        pushDir = new Vector2(1, 0); // fallback if centers perfectly overlap
      } else {
        pushDir = closestAABBPoint.sub(playerPos).normalize();
      }

      // Player and cabinet push each other out
      const cabinetPushRatio = 0.15; // Twice as heavy as Low Cabinet 2 (0.3)
      const playerPushRatio = 1.0 - cabinetPushRatio;
      
      this.pos.x += pushDir.x * overlap * cabinetPushRatio;
      this.pos.y += pushDir.y * overlap * cabinetPushRatio;
      
      playerPos.x -= pushDir.x * overlap * playerPushRatio;
      playerPos.y -= pushDir.y * overlap * playerPushRatio;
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
          this.vel.x = Math.min(0, this.vel.x);
        } else if (minOverlap === overlapRight) {
          this.pos.x += overlapRight;
          this.vel.x = Math.max(0, this.vel.x);
        } else if (minOverlap === overlapTop) {
          this.pos.y -= overlapTop;
          this.vel.y = Math.min(0, this.vel.y);
        } else if (minOverlap === overlapBottom) {
          this.pos.y += overlapBottom;
          this.vel.y = Math.max(0, this.vel.y);
        }
      }
    }
  }

  get name(): string {
    return "Tall\nCabinet";
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false, isDevMode: boolean = false) {
    const hw = this.w / 2;
    const hh = this.h / 2;
    const left = this.pos.x - hw;
    const top = this.pos.y - hh;

    const traceOutline = (ox: number = 0, oy: number = 0) => {
      ctx.beginPath();
      if (this.localSegments.length > 0) {
        ctx.moveTo(this.pos.x + this.localSegments[0].p1.x + ox, this.pos.y + this.localSegments[0].p1.y + oy);
        for (let i = 0; i < this.localSegments.length; i++) {
          const p2 = this.localSegments[i].p2;
          ctx.lineTo(this.pos.x + p2.x + ox, this.pos.y + p2.y + oy);
        }
      } else {
        ctx.rect(left + ox, top + oy, this.w, this.h);
      }
      ctx.closePath();
    };

    // Subtle grounded drop shadow to convey tall, vision-blocking mass
    ctx.save();
    traceOutline(2.6, 3.2);
    ctx.fillStyle = isDim ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.38)';
    ctx.fill();
    ctx.restore();

    // Heavy darker top fill with gentle top-left to bottom-right height gradient
    const topGrad = ctx.createLinearGradient(left, top, left + this.w, top + this.h);
    if (isDim) {
      topGrad.addColorStop(0, '#4c4840');
      topGrad.addColorStop(1, '#393630');
    } else {
      topGrad.addColorStop(0, '#8f8879');
      topGrad.addColorStop(1, '#686256');
    }
    traceOutline();
    ctx.fillStyle = topGrad;
    ctx.fill();

    // Inner bevel shading & top-surface panel seam clipped to outline (preserves dents)
    ctx.save();
    traceOutline();
    ctx.clip();

    traceOutline();
    ctx.strokeStyle = isDim ? 'rgba(18, 16, 14, 0.45)' : 'rgba(26, 22, 16, 0.36)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Subtle directional bevel highlight on upper-left edge
    ctx.strokeStyle = isDim ? 'rgba(255, 252, 240, 0.06)' : 'rgba(255, 250, 232, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(left + 1.5, top + this.h - 2);
    ctx.lineTo(left + 1.5, top + 1.5);
    ctx.lineTo(left + this.w - 2, top + 1.5);
    ctx.stroke();

    // Inset top cap seam to read like a tall locker/filing cabinet roof
    if (this.w > 10 && this.h > 10) {
      ctx.strokeStyle = isDim ? 'rgba(20, 18, 16, 0.35)' : 'rgba(34, 30, 24, 0.32)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(left + 3, top + 3, this.w - 6, this.h - 6);
    }

    ctx.restore();

    // Crisp dark rim edge separating tall cover clearly from low cabinets and floor
    traceOutline();
    ctx.strokeStyle = isDim ? '#24211d' : '#2d2822';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Draw I-shaped handles on the FRONT edge (facing away from the wall into the room)
    const handleColor = isDim ? '#56524b' : '#c6bfb0';
    ctx.strokeStyle = handleColor;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawHandleOnEdge = (cx: number, cy: number, side: number) => {
      ctx.beginPath();
      if (side === 0) { // Top wall -> Front faces SOUTH (bottom edge)
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy + 1.5);
      } else if (side === 1) { // Right wall -> Front faces WEST (left edge)
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - 1.5, cy);
      } else if (side === 2) { // Bottom wall -> Front faces NORTH (top edge)
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - 1.5);
      } else { // Left wall -> Front faces EAST (right edge)
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 1.5, cy);
      }
      ctx.stroke();
    };

    const side = this.wallSide;
    if (side === 0) { // Bottom edge
      const frontY = this.pos.y + this.h / 2;
      if (this.w > this.h) {
        drawHandleOnEdge(this.pos.x - this.w / 16, frontY, side);
        drawHandleOnEdge(this.pos.x + this.w / 16, frontY, side);
      } else {
        drawHandleOnEdge(this.pos.x, frontY, side);
      }
    } else if (side === 1) { // Left edge
      const frontX = this.pos.x - this.w / 2;
      if (this.h > this.w) {
        drawHandleOnEdge(frontX, this.pos.y - this.h / 16, side);
        drawHandleOnEdge(frontX, this.pos.y + this.h / 16, side);
      } else {
        drawHandleOnEdge(frontX, this.pos.y, side);
      }
    } else if (side === 2) { // Top edge
      const frontY = this.pos.y - this.h / 2;
      if (this.w > this.h) {
        drawHandleOnEdge(this.pos.x - this.w / 16, frontY, side);
        drawHandleOnEdge(this.pos.x + this.w / 16, frontY, side);
      } else {
        drawHandleOnEdge(this.pos.x, frontY, side);
      }
    } else { // Right edge
      const frontX = this.pos.x + this.w / 2;
      if (this.h > this.w) {
        drawHandleOnEdge(frontX, this.pos.y - this.h / 16, side);
        drawHandleOnEdge(frontX, this.pos.y + this.h / 16, side);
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
      ctx.fillStyle = isDim ? '#8a857b' : '#e4dfd3';

      const lineHeight = 7;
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
