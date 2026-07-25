import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';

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

  constructor(pos: Vector2, vel: Vector2, size: number = 2, color?: string) {
    this.pos = pos;
    this.vel = vel;
    this.size = size;

    const colors = ['#888888', '#aaaaaa', '#666666', '#555555', '#776655', '#998877', '#444444'];
    this.color = color || colors[Math.floor(Math.random() * colors.length)];

    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 25;
    this.friction = 5.0 + Math.random() * 4.0;

    // Generate randomized jagged stone polygon shape
    const numPoints = 3 + Math.floor(Math.random() * 3); // 3 to 5 vertices
    this.vertices = [];
    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const radius = size * (0.6 + Math.random() * 0.8);
      this.vertices.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
    }
  }

  update(dt: number, walls: LineSegment[]) {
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
      this.vel = this.vel.sub(hitNormal.mul(2 * dot)).mul(0.3);
      if (this.vel.mag() < 10) {
        this.vel = new Vector2(0, 0);
        this.rotationSpeed = 0;
        this.isLanded = true;
      }
    } else {
      this.pos = this.pos.add(moveStep);
    }

    // Apply friction drag
    this.vel = this.vel.mul(Math.max(0, 1 - this.friction * dt));
    this.rotation += this.rotationSpeed * dt;
    this.rotationSpeed *= Math.max(0, 1 - this.friction * dt);
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    ctx.fillStyle = this.color;
    ctx.strokeStyle = '#1b1b1b';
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

    ctx.restore();
  }
}
