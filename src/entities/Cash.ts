import { Vector2 } from '../engine/Vector2';
import type { Player } from './Player';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import type { LargeCabinet } from './LargeCabinet';
import type { SmallCabinet } from './SmallCabinet';

export function isPointInFOV(
  player: Player,
  targetPos: Vector2,
  walls: LineSegment[],
  largeCabinets: LargeCabinet[]
): boolean {
  const eyePos = player.pos.add(player.dir.mul(player.radius * 0.5));
  const toTarget = targetPos.sub(eyePos);
  const dist = toTarget.mag();

  if (dist === 0) return true;

  // 1. FOV Cone Angle check (80 degrees half-angle)
  const angleToTarget = Math.atan2(toTarget.y, toTarget.x);
  const playerAngle = Math.atan2(player.dir.y, player.dir.x);
  let diff = angleToTarget - playerAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;

  const fovHalfAngle = (80 * Math.PI) / 180;
  if (Math.abs(diff) > fovHalfAngle) {
    return false;
  }

  // 2. Line of sight check against non-window walls and cabinets
  const dir = toTarget.mul(1 / dist);
  const visionWalls = [...walls.filter(w => !w.isWindow)];
  for (const cab of largeCabinets) {
    visionWalls.push(...cab.getVisionSegments(eyePos));
  }

  for (const wall of visionWalls) {
    const hit = Raycaster.getIntersection(eyePos, dir, wall);
    if (hit && hit.param > 0.1 && hit.param < dist - 1.0) {
      return false;
    }
  }

  return true;
}

function hasClearReach(from: Vector2, to: Vector2, blockers: LineSegment[]): boolean {
  const toTarget = to.sub(from);
  const dist = toTarget.mag();
  if (dist === 0) return true;

  const dir = toTarget.mul(1 / dist);
  for (const wall of blockers) {
    const hit = Raycaster.getIntersection(from, dir, wall);
    if (hit && hit.param > 0.01 && hit.param < dist - 0.01) {
      return false;
    }
  }
  return true;
}

export function canPickupCash(
  player: Player,
  targetPos: Vector2,
  walls: LineSegment[],
  largeCabinets: LargeCabinet[],
  smallCabinets: SmallCabinet[] = [],
  parentCabinet: SmallCabinet | null = null
): boolean {
  const dist = targetPos.dist(player.pos);
  if ((dist - player.radius) > 20) return false;

  const eyePos = player.pos.add(player.dir.mul(player.radius * 0.5));
  const toTarget = targetPos.sub(eyePos);
  const eyeDist = toTarget.mag();
  if (eyeDist > 0) {
    const angleToTarget = Math.atan2(toTarget.y, toTarget.x);
    const playerAngle = Math.atan2(player.dir.y, player.dir.x);
    let diff = angleToTarget - playerAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff <= -Math.PI) diff += Math.PI * 2;

    const fovHalfAngle = (80 * Math.PI) / 180;
    if (Math.abs(diff) > fovHalfAngle) return false;
  }

  const blockers: LineSegment[] = [...walls];
  for (const cab of largeCabinets) {
    blockers.push(...cab.getSegments());
  }
  for (const cab of smallCabinets) {
    if (cab === parentCabinet) continue;
    blockers.push(...cab.getSegments());
  }

  const handPos = player.getFrontHandWorldPos();
  return (
    hasClearReach(player.pos, targetPos, blockers) &&
    hasClearReach(handPos, targetPos, blockers)
  );
}

export type BillData = {
  offset: Vector2;
  angle: number;
};

export class Cash {
  pos: Vector2;
  vel: Vector2;
  rotation: number;
  rotationSpeed: number;
  friction: number;
  isLanded: boolean = true;
  size: number = 5;

  isPlayerNearby: boolean = false;
  isBeingPickedUp: boolean = false;

  billCount: number;
  bills: BillData[] = [];

  // If set, cash sits on top of this cabinet and follows it when the cabinet is pushed.
  parentCabinet: SmallCabinet | null = null;
  cabinetOffset: Vector2 = new Vector2(0, 0);

  getValue(): number {
    return this.billCount * 100;
  }

  constructor(pos: Vector2, vel: Vector2 = new Vector2(0, 0), rotation: number = Math.random() * Math.PI * 2) {
    this.pos = pos;
    this.vel = vel;
    this.rotation = rotation;
    this.rotationSpeed = (Math.random() - 0.5) * 5;
    this.friction = 4.0 + Math.random() * 2.0;

    // Equal 1/3 chance to spawn 1, 2, or 3 dollar bills
    const rand = Math.random();
    this.billCount = rand < 1 / 3 ? 1 : rand < 2 / 3 ? 2 : 3;

    const baseAngle = (Math.random() - 0.5) * 0.4;
    for (let i = 0; i < this.billCount; i++) {
      const offset = new Vector2((Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 2.2);
      const angle = baseAngle + (i === 0 ? 0 : (Math.random() > 0.5 ? 1 : -1) * (0.3 + Math.random() * 0.5) * i);
      this.bills.push({ offset, angle });
    }
  }

  setParentCabinet(cabinet: SmallCabinet) {
    this.parentCabinet = cabinet;
    this.cabinetOffset = this.pos.sub(cabinet.pos);
  }

  update(
    _dt: number,
    player?: Player,
    walls: LineSegment[] = [],
    largeCabinets: LargeCabinet[] = [],
    smallCabinets: SmallCabinet[] = []
  ) {
    if (this.parentCabinet && !this.isBeingPickedUp) {
      this.pos = this.parentCabinet.pos.add(this.cabinetOffset);
    }

    if (this.isBeingPickedUp) {
      this.isPlayerNearby = false;
      return;
    }

    if (player) {
      this.isPlayerNearby = canPickupCash(
        player,
        this.pos,
        walls,
        largeCabinets,
        smallCabinets,
        this.parentCabinet
      );
    } else {
      this.isPlayerNearby = false;
    }
  }

  private drawSingleBill(ctx: CanvasRenderingContext2D, width: number, height: number, isDim: boolean = false) {
    // Drop shadow
    ctx.fillStyle = isDim ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-width / 2 + 0.6, -height / 2 + 0.6, width, height);

    // Outer dark green bill border
    ctx.fillStyle = isDim ? '#0e1e0b' : '#1c3b17';
    ctx.fillRect(-width / 2, -height / 2, width, height);

    // Main bill body - US dollar bill green
    const pad = 0.6;
    ctx.fillStyle = isDim ? '#3a5530' : '#6b9e58';
    ctx.fillRect(-width / 2 + pad, -height / 2 + pad, width - pad * 2, height - pad * 2);

    // Inner fine border line
    ctx.strokeStyle = isDim ? '#1a2e16' : '#2d5423';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(-width / 2 + pad + 0.3, -height / 2 + pad + 0.3, width - (pad + 0.3) * 2, height - (pad + 0.3) * 2);

    // Center oval portrait frame
    ctx.fillStyle = isDim ? '#1a2e16' : '#2d5423';
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.18, height * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Center head silhouette / inner portrait
    ctx.fillStyle = isDim ? '#4a6b3e' : '#85ba71';
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.12, height * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Corner dollar marks
    ctx.fillStyle = isDim ? '#0e1e0b' : '#1c3b17';
    const cx = width / 2 - 1.2;
    const cy = height / 2 - 1.0;

    ctx.fillRect(-cx - 0.4, -cy - 0.4, 0.8, 0.8);
    ctx.fillRect(cx - 0.4, -cy - 0.4, 0.8, 0.8);
    ctx.fillRect(-cx - 0.4, cy - 0.4, 0.8, 0.8);
    ctx.fillRect(cx - 0.4, cy - 0.4, 0.8, 0.8);
  }

  private drawETooltip(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

    const radius = 5.5; // Circular badge, 11px diameter

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.arc(0.5, 0.5, radius, 0, Math.PI * 2);
    ctx.fill();

    // Dark HUD background (#0a0a0c)
    ctx.fillStyle = 'rgba(10, 10, 12, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // White HUD border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // 'E' Key text in JetBrains Mono matching HUD font
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', 0, 0.5);

    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, isDim: boolean = false) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotation);

    const billWidth = 10.5;
    const billHeight = 5.0;

    for (const bill of this.bills) {
      ctx.save();
      ctx.translate(bill.offset.x, bill.offset.y);
      ctx.rotate(bill.angle);
      this.drawSingleBill(ctx, billWidth, billHeight, isDim);
      ctx.restore();
    }

    ctx.restore();

    // Draw 'E' tooltip covering the cash when player is within pickup range and in FOV
    if (this.isPlayerNearby) {
      this.drawETooltip(ctx);
    }
  }
}
