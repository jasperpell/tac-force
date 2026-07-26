import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import { soundSystem } from '../engine/SoundSystem';

export class Debris {
  pos: Vector2;
  vel: Vector2;
  size: number;
  color: string;
  rotationX: number = 0;
  rotationY: number = 0;
  rotationZ: number = 0;
  rotSpeedX: number = 0;
  rotSpeedY: number = 0;
  rotSpeedZ: number = 0;
  vertices: Vector2[];
  friction: number;
  isLanded: boolean = false;
  isDoorDebris: boolean = false;
  hasHandle: boolean = false;
  z: number;
  velZ: number;

  constructor(pos: Vector2, vel: Vector2, size: number = 2, color?: string, customVertices?: Vector2[], hasHandle?: boolean) {
    this.pos = pos;
    this.vel = vel;
    this.size = size;

    const colors = ['#888888', '#aaaaaa', '#666666', '#555555', '#776655', '#998877', '#444444'];
    this.color = color || colors[Math.floor(Math.random() * colors.length)];

    this.rotationX = Math.random() * Math.PI * 2;
    this.rotationY = Math.random() * Math.PI * 2;
    this.rotationZ = Math.random() * Math.PI * 2;
    this.rotSpeedX = (Math.random() - 0.5) * 30; // Wild tumble
    this.rotSpeedY = (Math.random() - 0.5) * 30;
    this.rotSpeedZ = (Math.random() - 0.5) * 30;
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
    
    this.z = 20 + Math.random() * 10; // Mid-wall height
    this.velZ = (Math.random() - 0.5) * 80; // Fly up or down
  }

  update(dt: number, walls: LineSegment[], playerPos?: Vector2) {
    if (this.isLanded) return;

    const speed = this.vel.mag();
    if (speed < 3 && this.z <= 1 && Math.abs(this.velZ) < 5) {
      this.vel = new Vector2(0, 0);
      this.velZ = 0;
      this.rotSpeedX = 0;
      this.rotSpeedY = 0;
      this.rotSpeedZ = 0;
      this.rotationX = Math.round(this.rotationX / Math.PI) * Math.PI;
      this.rotationY = Math.round(this.rotationY / Math.PI) * Math.PI;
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
        this.rotSpeedX = 0;
        this.rotSpeedY = 0;
        this.rotSpeedZ = 0;
        this.isLanded = true;
      }
      
      if (impactSpeed > 20 && this.z < 15) {
        const dist = playerPos ? this.pos.dist(playerPos) : 0;
        const volumeMult = Math.min(1, impactSpeed / 200);
        if (this.color === '#add8e6') {
          soundSystem.playGlassBounce(dist, volumeMult);
        } else {
          soundSystem.playDebrisBounce(dist, volumeMult);
        }
      }
    } else {
      this.pos = this.pos.add(moveStep);
    }

    // Apply friction drag
    this.vel = this.vel.mul(Math.max(0, 1 - this.friction * dt));
    this.rotationX += this.rotSpeedX * dt;
    this.rotationY += this.rotSpeedY * dt;
    this.rotationZ += this.rotSpeedZ * dt;
    const rotDrag = Math.max(0, 1 - this.friction * dt);
    this.rotSpeedX *= rotDrag;
    this.rotSpeedY *= rotDrag;
    this.rotSpeedZ *= rotDrag;

    // Apply Z-axis physics
    this.velZ -= 300 * dt; // Gravity
    this.z += this.velZ * dt;
    
    if (this.z <= 1) { // Hit the floor (radius ~1)
      this.z = 1;
      
      if (Math.abs(this.velZ) > 20) {
        // Bounce
        this.velZ *= -0.4;
        this.vel = this.vel.mul(0.6); // Lose some lateral velocity on bounce
        
        const dist = playerPos ? this.pos.dist(playerPos) : 0;
        const volumeMult = Math.min(1, Math.abs(this.velZ) / 150);
        if (this.color === '#add8e6') {
          soundSystem.playGlassBounce(dist, volumeMult);
        } else {
          soundSystem.playDebrisBounce(dist, volumeMult);
        }
      } else {
        // Settle
        this.velZ = 0;
        this.vel = this.vel.mul(0.8); // High friction when sliding on floor
        if (this.vel.mag() < 3) {
          this.vel = new Vector2(0, 0);
          this.rotSpeedX = 0;
          this.rotSpeedY = 0;
          this.rotSpeedZ = 0;
          this.isLanded = true;
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotationZ);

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
    }

    ctx.restore();
  }
}
