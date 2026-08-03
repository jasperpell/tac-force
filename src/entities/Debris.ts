import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import { soundSystem } from '../engine/SoundSystem';

export class Debris {
  pos: Vector2;
  vel: Vector2;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  vertices: Vector2[];
  friction: number;
  isLanded: boolean = false;
  isDoorDebris: boolean = false;
  hasHandle: boolean = false;
  emitIndicatorOnBounce: boolean;

  static dimColor(hex: string): string {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const f = 0.45;
    const toHex = (v: number) => Math.round(v * f).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  constructor(
    pos: Vector2,
    vel: Vector2,
    size: number = 2,
    color?: string,
    customVertices?: Vector2[],
    hasHandle?: boolean,
    emitIndicatorOnBounce: boolean = true
  ) {
    this.pos = pos;
    this.vel = vel;
    this.size = size;
    this.emitIndicatorOnBounce = emitIndicatorOnBounce;

    const colors = ['#888888', '#aaaaaa', '#666666', '#555555', '#776655', '#998877', '#444444'];
    this.color = color || colors[Math.floor(Math.random() * colors.length)];

    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 25;
    this.friction = 5.0 + Math.random() * 4.0;

    if (customVertices) {
      this.vertices = customVertices;
      this.isDoorDebris = true;
      this.hasHandle = hasHandle || false;
    } else {
      // Generate randomized jagged stone polygon shape
      const numPoints = 3 + Math.floor(Math.random() * 3); // 3 to 5 vertices
      this.vertices = [];
      for (let i = 0; i < numPoints; i++) {
        const angle = (i / numPoints) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const radius = size * (0.6 + Math.random() * 0.8);
        this.vertices.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
      }
    }
  }

  update(dt: number, walls: LineSegment[], playerPos?: Vector2) {
    if (this.isLanded) return;

    const speed = this.vel.mag();
    if (speed < 3) {
      this.vel = new Vector2(0, 0);
      this.rotationSpeed = 0;
      this.isLanded = true;
      return;
    }

    const moveStep = this.vel.mul(dt);
    const moveDist = moveStep.mag();
    const moveDir = moveDist > 0 ? moveStep.mul(1 / moveDist) : new Vector2(0, 0);

    let hitSomething = false;
    let closestParam = moveDist;
    let hitNormal: Vector2 | null = null;

    for (const wall of walls) {
      const hit = Raycaster.getIntersection(this.pos, moveDir, wall);
      if (hit && hit.param >= 0 && hit.param <= closestParam) {
        closestParam = hit.param;
        hitSomething = true;

        const wallVec = wall.p2.sub(wall.p1);
        let normal = new Vector2(-wallVec.y, wallVec.x).normalize();
        if (moveDir.dot(normal) > 0) {
          normal = normal.mul(-1);
        }
        hitNormal = normal;
      }
    }

    if (hitSomething && hitNormal) {
      this.pos = this.pos.add(moveDir.mul(closestParam));
      // Bounce with damping
      const dot = this.vel.dot(hitNormal);
      const impactSpeed = Math.abs(dot);
      
      this.vel = this.vel.sub(hitNormal.mul(2 * dot)).mul(0.3);
      if (this.vel.mag() < 10) {
        this.vel = new Vector2(0, 0);
        this.rotationSpeed = 0;
        this.isLanded = true;
      }
      
      if (impactSpeed > 20 && playerPos) {
        const volumeMult = Math.min(1, impactSpeed / 200);
        if (this.color === '#add8e6') {
          soundSystem.playGlassBounce(this.pos, playerPos, volumeMult, this.emitIndicatorOnBounce);
        } else {
          soundSystem.playDebrisBounce(this.pos, playerPos, volumeMult, this.emitIndicatorOnBounce);
        }
      }
    } else {
      this.pos = this.pos.add(moveStep);
    }

    // Apply friction drag
    this.vel = this.vel.mul(Math.max(0, 1 - this.friction * dt));
    this.rotation += this.rotationSpeed * dt;
    this.rotationSpeed *= Math.max(0, 1 - this.friction * dt);
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    if (this.isDoorDebris) {
      // Draw door chunk as a line
      ctx.strokeStyle = isDim ? '#4a2311' : '#8b4513';
      ctx.lineWidth = 4;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      
      const p1x = -this.size;
      const p1y = 0;
      const p2x = this.size;
      const p2y = 0;

      ctx.beginPath();
      ctx.moveTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.stroke();

      // Draw door handle
      if (this.hasHandle) {
        const dx = p2x - p1x;
        const dy = p2y - p1y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0) {
          const dirX = dx / len;
          const dirY = dy / len;
          const nx = -dirY; // 0
          const ny = dirX;  // 1
          
          const offset = Math.min(4, len / 2);
          const baseX = p2x - dirX * offset;
          const baseY = p2y - dirY * offset;
          
          ctx.strokeStyle = isDim ? '#606060' : '#c0c0c0'; // Silver
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          
          // Side 1 (right)
          ctx.beginPath();
          ctx.moveTo(baseX + nx * 2, baseY + ny * 2);
          const ex1 = baseX + nx * 3.5;
          const ey1 = baseY + ny * 3.5;
          ctx.lineTo(ex1, ey1);
          ctx.lineTo(ex1 - dirX * 3.5, ey1 - dirY * 3.5);
          ctx.stroke();
          
          // Side 2 (left)
          ctx.beginPath();
          ctx.moveTo(baseX - nx * 2, baseY - ny * 2);
          const ex2 = baseX - nx * 3.5;
          const ey2 = baseY - ny * 3.5;
          ctx.lineTo(ex2, ey2);
          ctx.lineTo(ex2 - dirX * 3.5, ey2 - dirY * 3.5);
          ctx.stroke();
          
          ctx.lineCap = 'butt';
          ctx.lineJoin = 'miter';
        }
      }
    } else {
      ctx.fillStyle = isDim ? Debris.dimColor(this.color) : this.color;
      ctx.strokeStyle = isDim ? '#0e0e0e' : '#1b1b1b';
      ctx.lineWidth = 0.5;

      ctx.beginPath();
      if (this.vertices.length > 0) {
        ctx.moveTo(this.vertices[0].x, this.vertices[0].y);
        for (let i = 1; i < this.vertices.length; i++) {
          ctx.lineTo(this.vertices[i].x, this.vertices[i].y);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}
