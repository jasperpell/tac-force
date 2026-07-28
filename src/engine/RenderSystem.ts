import { Player } from '../entities/Player';
import { Bullet } from '../entities/Bullet';
import { Debris } from '../entities/Debris';
import { Casing } from '../entities/Casing';
import { MagazineDrop } from '../entities/MagazineDrop';
import { SmallCabinet } from '../entities/SmallCabinet';
import { LargeCabinet } from '../entities/LargeCabinet';
import { Cash, CashPickupAnimation } from '../entities/Cash';
import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import m4SvgUrl from '../assets/m4_above.svg';
import bulletNoCasingSvgUrl from '../assets/bullet_no_casing.svg';

export interface RenderState {
  player: Player;
  bullets: Bullet[];
  debrisList: Debris[];
  casings: Casing[];
  magazines: MagazineDrop[];
  smallCabinets: SmallCabinet[];
  largeCabinets: LargeCabinet[];
  cashes: Cash[];
  walls: LineSegment[];
  cameraPos: Vector2;
  cameraZoom: number;
  muzzleFlashTimer: number;
  visualRecoil: number;
  devMode: boolean;
  accuracyAngle: number;
  pickupAnimations: CashPickupAnimation[];
}

export class RenderSystem {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;

  fowMaskCanvas: HTMLCanvasElement;
  fowMaskCtx: CanvasRenderingContext2D;
  darknessCanvas: HTMLCanvasElement;
  darknessCtx: CanvasRenderingContext2D;

  officeCarpetPattern: CanvasPattern;
  dimOfficeCarpetPattern: CanvasPattern;

  m4Image: HTMLImageElement;
  bulletImage: HTMLImageElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;

    this.officeCarpetPattern = this.createOfficeCarpetPattern(false);
    this.dimOfficeCarpetPattern = this.createOfficeCarpetPattern(true);

    this.fowMaskCanvas = document.createElement('canvas');
    this.fowMaskCanvas.width = 4000;
    this.fowMaskCanvas.height = 4000;
    this.fowMaskCtx = this.fowMaskCanvas.getContext('2d')!;

    this.darknessCanvas = document.createElement('canvas');
    this.darknessCanvas.width = canvas.width;
    this.darknessCanvas.height = canvas.height;
    this.darknessCtx = this.darknessCanvas.getContext('2d')!;

    this.m4Image = new Image();
    this.m4Image.src = m4SvgUrl;
    this.bulletImage = new Image();
    this.bulletImage.src = bulletNoCasingSvgUrl;
  }

  createOfficeCarpetPattern(isDim: boolean): CanvasPattern {
    const texture = document.createElement('canvas');
    texture.width = 128;
    texture.height = 128;
    const textureCtx = texture.getContext('2d')!;
    const palette = isDim
      ? { base: '#12181a', light: 'rgba(119, 140, 140, 0.16)', dark: 'rgba(2, 7, 9, 0.22)' }
      : { base: '#344348', light: 'rgba(188, 209, 205, 0.20)', dark: 'rgba(14, 27, 30, 0.22)' };

    textureCtx.fillStyle = palette.base;
    textureCtx.fillRect(0, 0, texture.width, texture.height);

    let seed = 0x5f3759df;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    textureCtx.lineCap = 'round';
    for (let i = 0; i < 950; i++) {
      const x = random() * texture.width;
      const y = random() * texture.height;
      const length = 1.5 + random() * 5;
      const angle = (random() - 0.5) * 1.35;
      textureCtx.strokeStyle = random() > 0.5 ? palette.light : palette.dark;
      textureCtx.lineWidth = 0.35 + random() * 0.55;
      textureCtx.beginPath();
      textureCtx.moveTo(x, y);
      textureCtx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      textureCtx.stroke();
    }

    return textureCtx.createPattern(texture, 'repeat')!;
  }

  drawOfficeCarpet(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, isDim: boolean) {
    ctx.fillStyle = isDim ? this.dimOfficeCarpetPattern : this.officeCarpetPattern;
    ctx.fillRect(left, top, width, height);
  }

  drawDoorHandle(ctx: CanvasRenderingContext2D, wall: LineSegment, isDim: boolean) {
    const dx = wall.p2.x - wall.p1.x;
    const dy = wall.p2.y - wall.p1.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) return;

    const dirX = dx / len;
    const dirY = dy / len;
    const nx = -dirY;
    const ny = dirX;

    const offset = 4;
    const baseX = wall.p2.x - dirX * offset;
    const baseY = wall.p2.y - dirY * offset;

    ctx.strokeStyle = isDim ? '#606060' : '#c0c0c0';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(baseX + nx * 2, baseY + ny * 2);
    const ex1 = baseX + nx * 3.5;
    const ey1 = baseY + ny * 3.5;
    ctx.lineTo(ex1, ey1);
    ctx.lineTo(ex1 - dirX * 3.5, ey1 - dirY * 3.5);
    ctx.stroke();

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

  render(state: RenderState, _alpha: number = 1.0) {
    const ctx = this.ctx;

    if (this.darknessCanvas.width !== this.canvas.width || this.darknessCanvas.height !== this.canvas.height) {
      this.darknessCanvas.width = this.canvas.width;
      this.darknessCanvas.height = this.canvas.height;
    }

    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const eyePos = state.player.pos.add(state.player.dir.mul(state.player.radius * 0.5));
    const visionWalls = [...state.walls.filter(w => !w.isWindow)];
    for (const cab of state.largeCabinets) {
      visionWalls.push(...cab.getVisionSegments(eyePos));
    }
    const fovPoly = Raycaster.getVisibilityPolygon(eyePos, visionWalls);

    // Update persistent memory mask
    if (fovPoly.length > 0) {
      this.fowMaskCtx.save();
      this.fowMaskCtx.translate(2000, 2000);

      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        this.fowMaskCtx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      this.fowMaskCtx.closePath();
      this.fowMaskCtx.clip();

      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(eyePos.x, eyePos.y);
      const angle = Math.atan2(state.player.dir.y, state.player.dir.x);
      const fovHalfAngle = (80 * Math.PI) / 180;
      this.fowMaskCtx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      this.fowMaskCtx.closePath();

      this.fowMaskCtx.fillStyle = '#ffffff';
      this.fowMaskCtx.fill();

      this.fowMaskCtx.restore();
    }

    ctx.save();

    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;

    ctx.translate(cx, cy);
    ctx.scale(state.cameraZoom, state.cameraZoom);
    ctx.translate(-cx, -cy);

    ctx.translate(-state.cameraPos.x, -state.cameraPos.y);

    const gridSpacing = 40;
    const viewWidth = this.canvas.width / state.cameraZoom;
    const viewHeight = this.canvas.height / state.cameraZoom;
    const boundLeft = state.cameraPos.x + cx - viewWidth / 2;
    const boundTop = state.cameraPos.y + cy - viewHeight / 2;
    const startX = Math.floor(boundLeft / gridSpacing) * gridSpacing;
    const endX = boundLeft + viewWidth + gridSpacing;
    const startY = Math.floor(boundTop / gridSpacing) * gridSpacing;
    const endY = boundTop + viewHeight + gridSpacing;

    // Draw Grayed Out Map
    this.drawOfficeCarpet(ctx, boundLeft, boundTop, viewWidth, viewHeight, true);

    if (state.devMode) {
      ctx.strokeStyle = '#121216';
      ctx.lineWidth = 1;
      for (let x = startX; x <= endX; x += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
        ctx.stroke();
      }
      for (let y = startY; y <= endY; y += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
        ctx.stroke();
      }
    }

    for (const wall of state.walls) {
      if (wall.isDoor || wall.isBrokenDoor) {
        ctx.strokeStyle = '#4a2311';
        ctx.lineWidth = 4;
      } else if (wall.isWindow) {
        ctx.strokeStyle = '#4a708b';
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 2;
      }
      ctx.beginPath();
      ctx.moveTo(wall.p1.x, wall.p1.y);
      ctx.lineTo(wall.p2.x, wall.p2.y);
      ctx.stroke();
      if (wall.hasHandle) {
        this.drawDoorHandle(ctx, wall, true);
      }
    }

    for (const cab of state.largeCabinets) {
      cab.draw(ctx, true, state.devMode);
    }
    for (const cab of state.smallCabinets) {
      cab.draw(ctx, true, state.devMode);
    }

    ctx.globalAlpha = 0.4;
    for (const debris of state.debrisList) {
      debris.draw(ctx, true);
    }
    for (const casing of state.casings) {
      casing.draw(ctx);
    }
    for (const mag of state.magazines) {
      mag.draw(ctx);
    }
    for (const cash of state.cashes) {
      cash.draw(ctx);
    }
    ctx.globalAlpha = 1.0;

    ctx.restore();

    // Darkness Mask
    const dctx = this.darknessCtx;
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = '#0a0a0c';
    dctx.fillRect(0, 0, this.darknessCanvas.width, this.darknessCanvas.height);

    dctx.globalCompositeOperation = 'destination-out';
    dctx.save();
    dctx.translate(cx, cy);
    dctx.scale(state.cameraZoom, state.cameraZoom);
    dctx.translate(-cx, -cy);
    dctx.translate(-state.cameraPos.x, -state.cameraPos.y);
    dctx.translate(-2000, -2000);
    dctx.drawImage(this.fowMaskCanvas, 0, 0);
    dctx.restore();

    ctx.drawImage(this.darknessCanvas, 0, 0);

    // Active FOV
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(state.cameraZoom, state.cameraZoom);
    ctx.translate(-cx, -cy);
    ctx.translate(-state.cameraPos.x, -state.cameraPos.y);

    if (fovPoly.length > 0) {
      ctx.save();

      ctx.beginPath();
      ctx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        ctx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      ctx.closePath();
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(eyePos.x, eyePos.y);
      const angle = Math.atan2(state.player.dir.y, state.player.dir.x);
      const fovHalfAngle = (80 * Math.PI) / 180;
      ctx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      ctx.closePath();
      ctx.clip();

      this.drawOfficeCarpet(ctx, boundLeft, boundTop, viewWidth, viewHeight, false);

      if (state.devMode) {
        ctx.strokeStyle = '#1a1a20';
        ctx.lineWidth = 1;
        for (let x = startX; x <= endX; x += gridSpacing) {
          ctx.beginPath();
          ctx.moveTo(x, startY);
          ctx.lineTo(x, endY);
          ctx.stroke();
        }
        for (let y = startY; y <= endY; y += gridSpacing) {
          ctx.beginPath();
          ctx.moveTo(startX, y);
          ctx.lineTo(endX, y);
          ctx.stroke();
        }
      }

      for (const wall of state.walls) {
        if (wall.isDoor || wall.isBrokenDoor) {
          ctx.strokeStyle = '#8b4513';
          ctx.lineWidth = 4;
        } else if (wall.isWindow) {
          ctx.strokeStyle = '#add8e6';
          ctx.lineWidth = 2;
        } else {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
        }
        ctx.beginPath();
        ctx.moveTo(wall.p1.x, wall.p1.y);
        ctx.lineTo(wall.p2.x, wall.p2.y);
        ctx.stroke();
        if (wall.hasHandle) {
          this.drawDoorHandle(ctx, wall, false);
        }
      }

      for (const cab of state.largeCabinets) {
        cab.draw(ctx, false, state.devMode);
      }
      for (const cab of state.smallCabinets) {
        cab.draw(ctx, false, state.devMode);
      }
      for (const debris of state.debrisList) {
        debris.draw(ctx, false);
      }
      for (const casing of state.casings) {
        casing.draw(ctx);
      }
      for (const mag of state.magazines) {
        mag.draw(ctx);
      }
      for (const cash of state.cashes) {
        cash.draw(ctx);
      }

      if (state.pickupAnimations) {
        for (const anim of state.pickupAnimations) {
          ctx.save();
          if (anim.elapsedTime > anim.phase1Duration) {
            const t = (anim.elapsedTime - anim.phase1Duration) / anim.phase2Duration;
            const scale = 1.0 - t * 0.6;
            const alpha = 1.0 - t;
            ctx.globalAlpha = alpha;
            ctx.translate(anim.handPos.x, anim.handPos.y);
            ctx.scale(scale, scale);
            ctx.translate(-anim.handPos.x, -anim.handPos.y);
          }
          anim.cash.draw(ctx);
          ctx.restore();

          // Draw the animated left hand
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(anim.handPos.x, anim.handPos.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    // Bullets
    for (const bullet of state.bullets) {
      ctx.save();
      ctx.translate(bullet.pos.x, bullet.pos.y);
      ctx.rotate(Math.atan2(bullet.dir.y, bullet.dir.x) + Math.PI / 2);

      const bulletScale = 0.15;
      ctx.drawImage(this.bulletImage, -32 * bulletScale, -32 * bulletScale, 64 * bulletScale, 64 * bulletScale);

      ctx.restore();
    }

    // Gun silhouette
    ctx.save();

    const playerAngle = state.player.playerAngle;
    const p = state.player.adsProgress;
    const gunPivotOffsetX = 8 * p;
    const gunPivotOffsetY = 8.5 * (1 - p);

    const cosA = Math.cos(playerAngle);
    const sinA = Math.sin(playerAngle);

    const gunWorldX = state.player.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const gunWorldY = state.player.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;

    const gunLength = 18;
    const gunAngle = state.player.gunAngle;

    const recoilKickBack = state.visualRecoil * 5;
    const totalPushBack = state.player.gunPushBack + recoilKickBack;
    const recoiledGunWorldX = gunWorldX + Math.cos(gunAngle) * -totalPushBack;
    const recoiledGunWorldY = gunWorldY + Math.sin(gunAngle) * -totalPushBack;

    ctx.translate(recoiledGunWorldX, recoiledGunWorldY);
    ctx.rotate(gunAngle);

    const scale = 0.045;
    const lengthScale = 0.5;
    const imgW = 1200 * scale * lengthScale;
    const imgH = 800 * scale;

    const hasPickupAnim = state.pickupAnimations && state.pickupAnimations.length > 0;

    ctx.fillStyle = '#ffffff';
    if (!hasPickupAnim) {
      ctx.beginPath();
      const offHandY = -1 * (1 - p);
      ctx.arc(16, offHandY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(this.m4Image, -20 * scale * lengthScale, -420 * scale, imgW, imgH);

    ctx.restore();

    // Player
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(state.player.pos.x, state.player.pos.y, state.player.radius, 0, Math.PI * 2);
    ctx.fill();

    const gunTipX = recoiledGunWorldX + Math.cos(gunAngle) * gunLength;
    const gunTipY = recoiledGunWorldY + Math.sin(gunAngle) * gunLength;

    if (state.devMode) {
      ctx.save();

      if (fovPoly.length > 0) {
        ctx.beginPath();
        ctx.moveTo(fovPoly[0].x, fovPoly[0].y);
        for (let i = 1; i < fovPoly.length; i++) {
          ctx.lineTo(fovPoly[i].x, fovPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      const baseGunAngle = state.player.baseGunAngle;
      const coneOriginX = recoiledGunWorldX;
      const coneOriginY = recoiledGunWorldY;

      ctx.translate(coneOriginX, coneOriginY);
      ctx.rotate(baseGunAngle);

      const accuracyAngle = state.accuracyAngle;

      const minAngle = Math.PI / 72;
      const maxAngle = Math.PI / 12;
      const minLength = 200;
      const maxLength = 600;

      const normalizedAngle = Math.max(0, Math.min(1, (accuracyAngle - minAngle) / (maxAngle - minAngle)));
      const coneLength = maxLength - normalizedAngle * (maxLength - minLength);

      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, coneLength);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneLength, -accuracyAngle, accuracyAngle);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // Muzzle Flash
    if (state.muzzleFlashTimer > 0) {
      ctx.save();
      const flashIntensity = Math.max(0, state.muzzleFlashTimer / 0.05);

      if (fovPoly.length > 0) {
        ctx.beginPath();
        ctx.moveTo(fovPoly[0].x, fovPoly[0].y);
        for (let i = 1; i < fovPoly.length; i++) {
          ctx.lineTo(fovPoly[i].x, fovPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      ctx.beginPath();
      ctx.moveTo(eyePos.x, eyePos.y);
      const angle = Math.atan2(state.player.dir.y, state.player.dir.x);
      const fovHalfAngle = (80 * Math.PI) / 180;
      ctx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      ctx.closePath();
      ctx.clip();

      const gunTipVec2 = new Vector2(gunTipX, gunTipY);
      const flashWalls = [...state.walls];
      for (const cab of state.largeCabinets) {
        flashWalls.push(...cab.getVisionSegments(gunTipVec2));
      }
      const flashPoly = Raycaster.getVisibilityPolygon(gunTipVec2, flashWalls);

      if (flashPoly.length > 0) {
        ctx.beginPath();
        ctx.moveTo(flashPoly[0].x, flashPoly[0].y);
        for (let i = 1; i < flashPoly.length; i++) {
          ctx.lineTo(flashPoly[i].x, flashPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      const lightRadius = 600;
      const gradient = ctx.createRadialGradient(gunTipX, gunTipY, 0, gunTipX, gunTipY, lightRadius);
      gradient.addColorStop(0, `rgba(255, 220, 150, ${0.4 * flashIntensity})`);
      gradient.addColorStop(1, 'rgba(255, 200, 100, 0)');

      ctx.fillStyle = gradient;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillRect(gunTipX - lightRadius, gunTipY - lightRadius, lightRadius * 2, lightRadius * 2);

      ctx.restore();
    }

    ctx.restore();
  }
}
