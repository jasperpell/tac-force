import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { Bullet } from '../entities/Bullet';
import { Debris } from '../entities/Debris';
import { Casing } from '../entities/Casing';
import { MagazineDrop } from '../entities/MagazineDrop';
import { GunDrop } from '../entities/GunDrop';
import { BloodSplatter } from '../entities/BloodSplatter';
import { SmallCabinet } from '../entities/SmallCabinet';
import { LargeCabinet } from '../entities/LargeCabinet';
import { Cash, VISION_FOV_HALF_ANGLE_DEG } from '../entities/Cash';
import { Medkit } from '../entities/Medkit';
import { drawInteractTooltip, drawInteractProximityCircle } from './InteractTooltip';
import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { LoadedWeapon } from '../assets/3d-models/WeaponRegistry';
import type { WeaponId, WeaponRenderConfig } from '../assets/3d-models/types';
import { getWeaponGrip, gunPivotWorld, resolveCombatGrip } from '../assets/3d-models/gripPose';
import bulletNoCasingSvgUrl from '../assets/bullet_no_casing.svg';
import type { SoundFlash } from './SoundIndicator';
import { FLASH_ALPHA_BASE, FLASH_ALPHA_LOUDNESS_SCALE } from './SoundIndicator';
import { SOUND_FLASH_STYLE } from './SoundSystem';

type CharacterStyle = 'player' | 'enemy' | 'memory' | 'dead';

interface CharacterPalette {
  highlight: string;
  mid: string;
  shadow: string;
  inner: string;
}

const CHARACTER_PALETTES: Record<CharacterStyle, CharacterPalette> = {
  player: {
    highlight: '#f0f4f8',
    mid: '#c8d0d8',
    shadow: '#889098',
    inner: '#a8b0b8',
  },
  enemy: {
    highlight: '#8a8580',
    mid: '#6b6560',
    shadow: '#4a4540',
    inner: '#5a5550',
  },
  memory: {
    highlight: '#6a6560',
    mid: '#4a4540',
    shadow: '#3a3530',
    inner: '#454038',
  },
  dead: {
    highlight: '#2a2825',
    mid: '#1a1815',
    shadow: '#100f0d',
    inner: '#151311',
  },
};

export interface ExtractionZone {
  x: number;
  y: number;
  w: number;
  h: number;
  center: Vector2;
  isPlayerNearby: boolean;
}

export interface FloatingText {
  pos: Vector2;
  text: string;
  color: string;
  timer: number;
  duration: number;
}

export interface RenderState {
  player: Player;
  enemies: Enemy[];
  bullets: Bullet[];
  debrisList: Debris[];
  casings: Casing[];
  magazines: MagazineDrop[];
  gunDrops: GunDrop[];
  medkits: Medkit[];
  bloodSplatters: BloodSplatter[];
  smallCabinets: SmallCabinet[];
  largeCabinets: LargeCabinet[];
  cashes: Cash[];
  walls: LineSegment[];
  doorTooltipPositions: Vector2[];
  doorProximityPositions: Vector2[];
  extractionZone: ExtractionZone;
  floatingTexts: FloatingText[];
  cameraPos: Vector2;
  cameraZoom: number;
  muzzleFlashTimer: number;
  visualRecoil: number;
  devMode: boolean;
  accuracyAngle: number;
  soundFlashes: SoundFlash[];
  playerWeapon: LoadedWeapon;
  enemyWeapon: LoadedWeapon;
  hitmarkerTimer: number;
  hitmarkerDuration: number;
  hitmarkerIsKill: boolean;
  damageFlashTimer: number;
  screenMousePos: Vector2;
  simTime: number;
  mapSize?: { width: number; height: number };
  wallsVersion?: number;
  spawnRoomRect?: { x: number; y: number; w: number; h: number };
  extractionRoomRect?: { x: number; y: number; w: number; h: number };
  damageIndicators?: Array<{ sourcePos: Vector2; timer: number; duration: number }>;
  enemyWeapons?: Record<WeaponId, LoadedWeapon>;
}

const DEFAULT_FOW_MAP_SIZE = 1280;
const FOW_POS_EPSILON = 0.1;
const FOW_ANGLE_EPSILON = 0.002;
const EXTRACTION_EDGE_MARGIN = 36;
const SOUND_OFFSCREEN_MARGIN = 20;
const LOUD_SOUND_INDICATOR_THRESHOLD = 0.45;

export class RenderSystem {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;

  fowMaskCanvas: HTMLCanvasElement;
  fowMaskCtx: CanvasRenderingContext2D;
  darknessCanvas: HTMLCanvasElement;
  darknessCtx: CanvasRenderingContext2D;

  officeCarpetPattern: CanvasPattern;
  dimOfficeCarpetPattern: CanvasPattern;

  bulletImage: HTMLImageElement;

  private lastFowStamp: {
    eyeX: number;
    eyeY: number;
    facingAngle: number;
    wallsVersion: number;
  } | null = null;
  private lastSimTime: number = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;

    this.officeCarpetPattern = this.createOfficeCarpetPattern(false);
    this.dimOfficeCarpetPattern = this.createOfficeCarpetPattern(true);

    this.fowMaskCanvas = document.createElement('canvas');
    this.fowMaskCanvas.width = DEFAULT_FOW_MAP_SIZE;
    this.fowMaskCanvas.height = DEFAULT_FOW_MAP_SIZE;
    this.fowMaskCtx = this.fowMaskCanvas.getContext('2d')!;

    this.darknessCanvas = document.createElement('canvas');
    this.darknessCanvas.width = canvas.width;
    this.darknessCanvas.height = canvas.height;
    this.darknessCtx = this.darknessCanvas.getContext('2d')!;

    this.bulletImage = new Image();
    this.bulletImage.src = bulletNoCasingSvgUrl;
  }

  private resolveEnemyWeapon(state: RenderState, enemy: Enemy): LoadedWeapon {
    return state.enemyWeapons?.[enemy.equippedWeaponId] ?? state.enemyWeapon;
  }

  private worldToScreen(
    worldPos: Vector2,
    cameraPos: Vector2,
    cameraZoom: number,
    cx: number,
    cy: number
  ): Vector2 {
    return new Vector2(
      (worldPos.x - cameraPos.x - cx) * cameraZoom + cx,
      (worldPos.y - cameraPos.y - cy) * cameraZoom + cy
    );
  }

  private getWeaponDrawSize(render: WeaponRenderConfig): { imgW: number; imgH: number } {
    const thicknessScale = render.thicknessScale ?? 1;
    const imgW = render.sourceWidth * render.scale * render.lengthScale;
    const imgH = render.sourceHeight * render.scale * thicknessScale;
    return { imgW, imgH };
  }

  private drawWeaponSprite(
    ctx: CanvasRenderingContext2D,
    weapon: LoadedWeapon
  ): void {
    const render = weapon.config.render;
    const thicknessScale = render.thicknessScale ?? 1;
    const { imgW, imgH } = this.getWeaponDrawSize(render);
    const [pivotX, pivotY] = render.abovePivot;
    ctx.drawImage(
      weapon.aboveImage,
      pivotX * render.scale * render.lengthScale,
      pivotY * render.scale * thicknessScale,
      imgW,
      imgH
    );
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

  drawCharacterBody(
    ctx: CanvasRenderingContext2D,
    pos: Vector2,
    radius: number,
    facingAngle: number,
    style: CharacterStyle
  ) {
    const palette = CHARACTER_PALETTES[style];
    const { x, y } = pos;

    const baseGrad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.1,
      x,
      y,
      radius
    );
    baseGrad.addColorStop(0, palette.highlight);
    baseGrad.addColorStop(0.55, palette.mid);
    baseGrad.addColorStop(1, palette.shadow);

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = baseGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, radius * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = palette.inner;
    ctx.fill();

    const highlightRadius = radius * 0.35;
    const highlightOffset = radius * 0.45;
    const hx = x + Math.cos(facingAngle) * highlightOffset;
    const hy = y + Math.sin(facingAngle) * highlightOffset;

    const highlightGrad = ctx.createRadialGradient(hx, hy, 0, hx, hy, highlightRadius);
    highlightGrad.addColorStop(0, palette.highlight);
    highlightGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.beginPath();
    ctx.arc(hx, hy, highlightRadius, 0, Math.PI * 2);
    ctx.fillStyle = highlightGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHand(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    style: CharacterStyle,
    radius: number = 2.5
  ) {
    const palette = CHARACTER_PALETTES[style];

    const grad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.05,
      x,
      y,
      radius
    );
    grad.addColorStop(0, palette.highlight);
    grad.addColorStop(0.6, palette.mid);
    grad.addColorStop(1, palette.shadow);

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Draws a player-shaped character (body + gun sprite) at the given pose. Used for
  // both the player and enemies so they share identical gun/body geometry.
  drawCharacter(
    ctx: CanvasRenderingContext2D,
    pos: Vector2,
    playerAngle: number,
    gunAngle: number,
    adsProgress: number,
    gunPushBack: number,
    style: CharacterStyle,
    weapon: LoadedWeapon,
    visualRecoil: number = 0,
    pickupHandWorldPos: Vector2 | null = null,
    restPose: boolean = false
  ) {
    if (style === 'dead') {
      this.drawCharacterBody(ctx, pos, 10, playerAngle, style);
      return;
    }

    ctx.save();

    let gunPivotOffsetX: number;
    let gunPivotOffsetY: number;

    if (restPose) {
      const grip = getWeaponGrip(weapon.config);
      // Low-ready carry: hands placed in body-local space (X forward, Y left),
      // gun pivots so the barrel runs from the trigger hand toward the off hand,
      // perpendicular to the body's facing direction.
      const mainHandBodyX = grip.restMainHand[0];
      const mainHandBodyY = grip.restMainHand[1];
      const offHandBodyX = grip.restOffHand[0];
      const offHandBodyY = grip.restOffHand[1];

      const cosA = Math.cos(playerAngle);
      const sinA = Math.sin(playerAngle);

      // bx = forward (facing direction), by = left (screen-space correct: since
      // canvas Y grows downward, "left of facing" is (sin, -cos), not (-sin, cos)).
      const toWorld = (bx: number, by: number) =>
        new Vector2(
          pos.x + bx * cosA + by * sinA,
          pos.y + bx * sinA - by * cosA
        );

      const mainHandWorld = toWorld(mainHandBodyX, mainHandBodyY);
      const offHandWorld = toWorld(offHandBodyX, offHandBodyY);

      const handDx = offHandWorld.x - mainHandWorld.x;
      const handDy = offHandWorld.y - mainHandWorld.y;
      gunAngle = Math.atan2(handDy, handDx);

      const gripLocalX = grip.restGripLocal;
      const gunWorldX = mainHandWorld.x - Math.cos(gunAngle) * gripLocalX;
      const gunWorldY = mainHandWorld.y - Math.sin(gunAngle) * gripLocalX;

      const recoilKickBack = visualRecoil * 5;
      const totalPushBack = gunPushBack + recoilKickBack;
      const recoiledGunWorldX = gunWorldX + Math.cos(gunAngle) * -totalPushBack;
      const recoiledGunWorldY = gunWorldY + Math.sin(gunAngle) * -totalPushBack;

      // Hand positions relative to the gun's pivot (not the main hand), since the
      // sprite/hands are drawn in the pivot-centered local frame after translate+rotate.
      const offLocalX =
        (offHandWorld.x - gunWorldX) * Math.cos(gunAngle) +
        (offHandWorld.y - gunWorldY) * Math.sin(gunAngle);
      const offLocalY =
        -(offHandWorld.x - gunWorldX) * Math.sin(gunAngle) +
        (offHandWorld.y - gunWorldY) * Math.cos(gunAngle);

      ctx.translate(recoiledGunWorldX, recoiledGunWorldY);
      ctx.rotate(gunAngle);

      this.drawHand(ctx, offLocalX, offLocalY, style);
      this.drawHand(ctx, gripLocalX, 0, style);

      this.drawWeaponSprite(ctx, weapon);

      ctx.restore();

      this.drawCharacterBody(ctx, pos, 10, playerAngle, style);
      return;
    }

    const grip = getWeaponGrip(weapon.config);
    const combatGrip = resolveCombatGrip(grip, adsProgress);
    gunPivotOffsetX = combatGrip.pivotOffsetX;
    gunPivotOffsetY = combatGrip.pivotOffsetY;

    const cosA = Math.cos(playerAngle);
    const sinA = Math.sin(playerAngle);

    const gunWorldX = pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const gunWorldY = pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;

    const recoilKickBack = visualRecoil * 5;
    const totalPushBack = gunPushBack + recoilKickBack;
    const recoiledGunWorldX = gunWorldX + Math.cos(gunAngle) * -totalPushBack;
    const recoiledGunWorldY = gunWorldY + Math.sin(gunAngle) * -totalPushBack;

    ctx.translate(recoiledGunWorldX, recoiledGunWorldY);
    ctx.rotate(gunAngle);

    if (pickupHandWorldPos) {
      const dx = pickupHandWorldPos.x - recoiledGunWorldX;
      const dy = pickupHandWorldPos.y - recoiledGunWorldY;
      const cosG = Math.cos(gunAngle);
      const sinG = Math.sin(gunAngle);
      const localHandX = dx * cosG + dy * sinG;
      const localHandY = -dx * sinG + dy * cosG;

      this.drawHand(ctx, localHandX, localHandY, style);
    } else {
      this.drawHand(ctx, combatGrip.offHandX, combatGrip.offHandY, style);
    }

    this.drawHand(ctx, combatGrip.mainHandX, combatGrip.mainHandY, style);

    this.drawWeaponSprite(ctx, weapon);

    ctx.restore();

    this.drawCharacterBody(ctx, pos, 10, playerAngle, style);
  }

  private getCharacterGunTip(
    pos: Vector2,
    playerAngle: number,
    gunAngle: number,
    adsProgress: number,
    gunPushBack: number,
    weapon: LoadedWeapon,
    visualRecoil: number = 0
  ): Vector2 {
    const grip = getWeaponGrip(weapon.config);
    const gunPivot = gunPivotWorld(pos, playerAngle, adsProgress, grip);
    const recoilKickBack = visualRecoil * 5;
    const totalPushBack = gunPushBack + recoilKickBack;
    const recoiledGunWorldX = gunPivot.x + Math.cos(gunAngle) * -totalPushBack;
    const recoiledGunWorldY = gunPivot.y + Math.sin(gunAngle) * -totalPushBack;
    const gunLength = weapon.config.render.gunLength;
    return new Vector2(
      recoiledGunWorldX + Math.cos(gunAngle) * gunLength,
      recoiledGunWorldY + Math.sin(gunAngle) * gunLength
    );
  }

  private drawMuzzleFlash(
    ctx: CanvasRenderingContext2D,
    gunTip: Vector2,
    flashTimer: number,
    walls: LineSegment[],
    largeCabinets: LargeCabinet[],
    fovPoly?: Vector2[],
    eyePos?: Vector2,
    facingAngle?: number,
    lightRadius: number = 600
  ) {
    if (flashTimer <= 0) return;

    ctx.save();
    const flashIntensity = Math.max(0, flashTimer / 0.05);

    if (fovPoly && fovPoly.length > 0) {
      ctx.beginPath();
      ctx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        ctx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      ctx.closePath();
      ctx.clip();
    }

    if (eyePos !== undefined && facingAngle !== undefined) {
      ctx.beginPath();
      ctx.moveTo(eyePos.x, eyePos.y);
      const fovHalfAngle = (VISION_FOV_HALF_ANGLE_DEG * Math.PI) / 180;
      ctx.arc(eyePos.x, eyePos.y, 3000, facingAngle - fovHalfAngle, facingAngle + fovHalfAngle);
      ctx.closePath();
      ctx.clip();
    }

    const flashWalls = Raycaster.cullSegmentsToRadius(walls, gunTip, lightRadius);
    for (const cab of largeCabinets) {
      const halfDiag = Math.hypot(cab.w, cab.h) * 0.5;
      if (
        Math.abs(cab.pos.x - gunTip.x) > lightRadius + halfDiag ||
        Math.abs(cab.pos.y - gunTip.y) > lightRadius + halfDiag
      ) {
        continue;
      }
      flashWalls.push(...Raycaster.cullSegmentsToRadius(cab.getVisionSegments(gunTip), gunTip, lightRadius));
    }
    flashWalls.push(
      ...Raycaster.getBoundingBoxSegments(
        gunTip.x - lightRadius,
        gunTip.y - lightRadius,
        gunTip.x + lightRadius,
        gunTip.y + lightRadius
      )
    );
    const flashPoly = Raycaster.getVisibilityPolygon(gunTip, flashWalls);

    if (flashPoly.length > 0) {
      ctx.beginPath();
      ctx.moveTo(flashPoly[0].x, flashPoly[0].y);
      for (let i = 1; i < flashPoly.length; i++) {
        ctx.lineTo(flashPoly[i].x, flashPoly[i].y);
      }
      ctx.closePath();
      ctx.clip();
    }

    const gradient = ctx.createRadialGradient(gunTip.x, gunTip.y, 0, gunTip.x, gunTip.y, lightRadius);
    gradient.addColorStop(0, `rgba(255, 220, 150, ${0.4 * flashIntensity})`);
    gradient.addColorStop(1, 'rgba(255, 200, 100, 0)');

    ctx.fillStyle = gradient;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillRect(gunTip.x - lightRadius, gunTip.y - lightRadius, lightRadius * 2, lightRadius * 2);

    ctx.restore();
  }

  private drawSoundFlash(ctx: CanvasRenderingContext2D, flash: SoundFlash) {
    if (flash.timer <= 0) return;

    ctx.save();
    const intensity = Math.max(0, flash.timer / flash.duration);
    const style = SOUND_FLASH_STYLE[flash.type];
    const radiusScale = style?.radiusScale ?? 1;
    const alphaScale = style?.alphaScale ?? 1;
    const lightRadius = (40 + flash.loudness * 560) * radiusScale;
    const alpha =
      (FLASH_ALPHA_BASE + flash.loudness * FLASH_ALPHA_LOUDNESS_SCALE) * intensity * alphaScale;

    const gradient = ctx.createRadialGradient(
      flash.pos.x,
      flash.pos.y,
      0,
      flash.pos.x,
      flash.pos.y,
      lightRadius
    );
    gradient.addColorStop(0, `rgba(255, 220, 150, ${alpha})`);
    gradient.addColorStop(1, 'rgba(255, 200, 100, 0)');

    ctx.fillStyle = gradient;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillRect(
      flash.pos.x - lightRadius,
      flash.pos.y - lightRadius,
      lightRadius * 2,
      lightRadius * 2
    );

    ctx.restore();
  }

  render(state: RenderState, _alpha: number = 1.0) {
    const ctx = this.ctx;

    if (this.darknessCanvas.width !== this.canvas.width || this.darknessCanvas.height !== this.canvas.height) {
      this.darknessCanvas.width = this.canvas.width;
      this.darknessCanvas.height = this.canvas.height;
    }

    const mapWidthPx = state.mapSize ? Math.max(1, Math.ceil(state.mapSize.width)) : DEFAULT_FOW_MAP_SIZE;
    const mapHeightPx = state.mapSize ? Math.max(1, Math.ceil(state.mapSize.height)) : DEFAULT_FOW_MAP_SIZE;
    if (this.fowMaskCanvas.width !== mapWidthPx || this.fowMaskCanvas.height !== mapHeightPx) {
      this.fowMaskCanvas.width = mapWidthPx;
      this.fowMaskCanvas.height = mapHeightPx;
      this.lastFowStamp = null;
    } else if (state.simTime < this.lastSimTime) {
      this.fowMaskCtx.clearRect(0, 0, this.fowMaskCanvas.width, this.fowMaskCanvas.height);
      this.lastFowStamp = null;
    }
    this.lastSimTime = state.simTime;

    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const gridSpacing = 40;
    const viewWidth = this.canvas.width / state.cameraZoom;
    const viewHeight = this.canvas.height / state.cameraZoom;
    const boundLeft = state.cameraPos.x + cx - viewWidth / 2;
    const boundTop = state.cameraPos.y + cy - viewHeight / 2;
    const boundRight = boundLeft + viewWidth;
    const boundBottom = boundTop + viewHeight;
    const startX = Math.floor(boundLeft / gridSpacing) * gridSpacing;
    const endX = boundLeft + viewWidth + gridSpacing;
    const startY = Math.floor(boundTop / gridSpacing) * gridSpacing;
    const endY = boundTop + viewHeight + gridSpacing;

    const eyePos = state.player.pos.add(state.player.dir.mul(state.player.radius * 0.5));
    const facingAngle = Math.atan2(state.player.dir.y, state.player.dir.x);
    const viewCenterX = boundLeft + viewWidth * 0.5;
    const viewCenterY = boundTop + viewHeight * 0.5;
    const eyeOffset = Math.hypot(eyePos.x - viewCenterX, eyePos.y - viewCenterY);
    const viewHalfDiag = Math.hypot(viewWidth, viewHeight) * 0.5;
    const fovMargin = 120;
    const cullRadius = viewHalfDiag + fovMargin + eyeOffset;
    const bboxPad = 48;
    const bboxMinX = Math.min(boundLeft - bboxPad, eyePos.x - bboxPad);
    const bboxMaxX = Math.max(boundRight + bboxPad, eyePos.x + bboxPad);
    const bboxMinY = Math.min(boundTop - bboxPad, eyePos.y - bboxPad);
    const bboxMaxY = Math.max(boundBottom + bboxPad, eyePos.y + bboxPad);

    const visionWalls = Raycaster.cullSegmentsToRadius(state.walls, eyePos, cullRadius).filter(w => !w.isWindow);
    for (const cab of state.largeCabinets) {
      const halfDiag = Math.hypot(cab.w, cab.h) * 0.5;
      if (
        Math.abs(cab.pos.x - eyePos.x) > cullRadius + halfDiag ||
        Math.abs(cab.pos.y - eyePos.y) > cullRadius + halfDiag
      ) {
        continue;
      }
      visionWalls.push(...Raycaster.cullSegmentsToRadius(cab.getVisionSegments(eyePos), eyePos, cullRadius));
    }
    visionWalls.push(...Raycaster.getBoundingBoxSegments(bboxMinX, bboxMinY, bboxMaxX, bboxMaxY));
    const fovPoly = Raycaster.getVisibilityPolygon(eyePos, visionWalls);

    // Update persistent memory mask (skip redundant re-stamps when pose and walls haven't changed)
    const canSkipFowStamp =
      state.wallsVersion !== undefined &&
      this.lastFowStamp !== null &&
      this.lastFowStamp.wallsVersion === state.wallsVersion &&
      Math.hypot(eyePos.x - this.lastFowStamp.eyeX, eyePos.y - this.lastFowStamp.eyeY) < FOW_POS_EPSILON &&
      Math.abs(
        Math.atan2(
          Math.sin(facingAngle - this.lastFowStamp.facingAngle),
          Math.cos(facingAngle - this.lastFowStamp.facingAngle)
        )
      ) < FOW_ANGLE_EPSILON;

    if (fovPoly.length > 0 && !canSkipFowStamp) {
      this.fowMaskCtx.save();

      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        this.fowMaskCtx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      this.fowMaskCtx.closePath();
      this.fowMaskCtx.clip();

      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(eyePos.x, eyePos.y);
      const fovHalfAngle = (VISION_FOV_HALF_ANGLE_DEG * Math.PI) / 180;
      this.fowMaskCtx.arc(eyePos.x, eyePos.y, Math.max(3000, cullRadius), facingAngle - fovHalfAngle, facingAngle + fovHalfAngle);
      this.fowMaskCtx.closePath();

      this.fowMaskCtx.fillStyle = '#ffffff';
      this.fowMaskCtx.fill();

      this.fowMaskCtx.restore();

      if (state.wallsVersion !== undefined) {
        this.lastFowStamp = {
          eyeX: eyePos.x,
          eyeY: eyePos.y,
          facingAngle,
          wallsVersion: state.wallsVersion,
        };
      }
    }

    ctx.save();

    ctx.translate(cx, cy);
    ctx.scale(state.cameraZoom, state.cameraZoom);
    ctx.translate(-cx, -cy);

    ctx.translate(-state.cameraPos.x, -state.cameraPos.y);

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

    if (state.spawnRoomRect) {
      this.drawRoomOrientationCue(ctx, state.spawnRoomRect, 'spawn', true);
    }
    if (state.extractionRoomRect) {
      this.drawRoomOrientationCue(ctx, state.extractionRoomRect, 'extraction', true);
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

    for (const splatter of state.bloodSplatters) {
      splatter.draw(ctx, true);
    }

    for (const debris of state.debrisList) {
      debris.draw(ctx, true);
    }
    for (const casing of state.casings) {
      casing.draw(ctx, true);
    }
    for (const mag of state.magazines) {
      mag.draw(ctx, true);
    }
    for (const cash of state.cashes) {
      if (cash.isBeingPickedUp) continue;
      cash.draw(ctx, true);
    }
    for (const medkit of state.medkits) {
      if (medkit.isBeingPickedUp) continue;
      medkit.draw(ctx, true);
    }
    this.drawExtractionZone(ctx, state.extractionZone, state.simTime, true);
    // Only the last position the player actually saw an enemy at is remembered in
    // the fog of war - never its true live position while out of sight.
    for (const enemy of state.enemies) {
      if (!enemy.lastSeenPos) continue;
      const enemyWeapon = this.resolveEnemyWeapon(state, enemy);
      this.drawCharacter(ctx, enemy.lastSeenPos, enemy.lastSeenAngle, 0, 0, 0, enemy.isDead ? 'dead' : 'memory', enemyWeapon, 0, null, true);
    }
    for (const gun of state.gunDrops) {
      gun.draw(ctx, true);
    }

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
    dctx.drawImage(this.fowMaskCanvas, 0, 0);
    dctx.restore();

    ctx.drawImage(this.darknessCanvas, 0, 0);

    if (state.soundFlashes.length > 0) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(state.cameraZoom, state.cameraZoom);
      ctx.translate(-cx, -cy);
      ctx.translate(-state.cameraPos.x, -state.cameraPos.y);

      for (const flash of state.soundFlashes) {
        this.drawSoundFlash(ctx, flash);
      }

      ctx.restore();
    }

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
      const fovHalfAngle = (VISION_FOV_HALF_ANGLE_DEG * Math.PI) / 180;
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

      if (state.spawnRoomRect) {
        this.drawRoomOrientationCue(ctx, state.spawnRoomRect, 'spawn', false);
      }
      if (state.extractionRoomRect) {
        this.drawRoomOrientationCue(ctx, state.extractionRoomRect, 'extraction', false);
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
      for (const splatter of state.bloodSplatters) {
        splatter.draw(ctx, false);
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
        if (cash.isBeingPickedUp) continue;
        cash.draw(ctx);
      }
      for (const medkit of state.medkits) {
        if (medkit.isBeingPickedUp) continue;
        medkit.draw(ctx);
      }
      this.drawExtractionZone(ctx, state.extractionZone, state.simTime, false);
      // Live position, only ever drawn here since this pass is clipped to the
      // player's current field of view / line of sight.
      for (const enemy of state.enemies) {
        const enemyWeapon = this.resolveEnemyWeapon(state, enemy);
        const useCombatPose =
          !enemy.isDead &&
          (enemy.awarenessState === 'engaged' || enemy.awarenessState === 'investigating');
        if (useCombatPose) {
          this.drawCharacter(
            ctx,
            enemy.pos,
            enemy.playerAngle,
            enemy.gunAngle,
            enemy.adsProgress,
            enemy.gunPushBack,
            'enemy',
            enemyWeapon,
            0,
            null,
            false
          );
        } else {
          this.drawCharacter(
            ctx,
            enemy.pos,
            enemy.playerAngle,
            0,
            0,
            0,
            enemy.isDead ? 'dead' : 'enemy',
            enemyWeapon,
            0,
            null,
            true
          );
        }
        if (!enemy.isDead) {
          enemy.drawAwarenessIndicator(
            ctx,
            state.cameraPos,
            state.cameraZoom,
            this.canvas.width,
            this.canvas.height
          );
        }

        if (!enemy.isDead && enemy.muzzleFlashTimer > 0 && useCombatPose) {
          const gunTip = this.getCharacterGunTip(
            enemy.pos,
            enemy.playerAngle,
            enemy.gunAngle,
            enemy.adsProgress,
            enemy.gunPushBack,
            enemyWeapon
          );
          this.drawMuzzleFlash(
            ctx,
            gunTip,
            enemy.muzzleFlashTimer,
            state.walls,
            state.largeCabinets,
            undefined,
            undefined,
            undefined,
            300
          );
        }
      }
      for (const gun of state.gunDrops) {
        gun.draw(ctx);
      }

      // Bullet tracers clipped to FOV so unseen enemy gunfire doesn't streak across unexplored fog
      for (const bullet of state.bullets) {
        ctx.save();
        ctx.translate(bullet.pos.x, bullet.pos.y);
        ctx.rotate(Math.atan2(bullet.dir.y, bullet.dir.x) + Math.PI / 2);

        const bulletScale = 0.15;
        ctx.drawImage(this.bulletImage, -32 * bulletScale, -32 * bulletScale, 64 * bulletScale, 64 * bulletScale);

        ctx.restore();
      }

      ctx.restore();
    }

    // Gun silhouette + body
    const playerAngle = state.player.playerAngle;
    const p = state.player.adsProgress;
    const gunAngle = state.player.gunAngle;
    const pickupHandWorldPos = state.player.getAnimatedOffHandWorldPos();

    for (const cash of state.cashes) {
      if (cash.isBeingPickedUp) {
        cash.draw(ctx);
      }
    }
    for (const medkit of state.medkits) {
      if (medkit.isBeingPickedUp) {
        medkit.draw(ctx);
      }
    }

    this.drawCharacter(
      ctx,
      state.player.pos,
      playerAngle,
      gunAngle,
      p,
      state.player.gunPushBack,
      state.player.isDead ? 'dead' : 'player',
      state.playerWeapon,
      state.visualRecoil,
      pickupHandWorldPos
    );

    for (const pos of state.doorProximityPositions) {
      drawInteractProximityCircle(ctx, pos, state.player.pos);
    }
    for (const gun of state.gunDrops) {
      drawInteractProximityCircle(ctx, gun.pos, state.player.pos);
      gun.drawTooltip(ctx);
    }
    for (const cash of state.cashes) {
      if (cash.isBeingPickedUp) continue;
      drawInteractProximityCircle(ctx, cash.pos, state.player.pos);
      cash.drawTooltip(ctx);
    }
    for (const medkit of state.medkits) {
      if (medkit.isBeingPickedUp) continue;
      drawInteractProximityCircle(ctx, medkit.pos, state.player.pos);
      medkit.drawTooltip(ctx);
    }
    for (const pos of state.doorTooltipPositions) {
      drawInteractTooltip(ctx, pos);
    }
    if (state.extractionZone.isPlayerNearby && !state.player.isDead) {
      drawInteractTooltip(ctx, state.extractionZone.center);
    }

    // Floating world popups (+$200, +60 AR, +100 HP)
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, ft.timer / ft.duration));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 6.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillText(ft.text, ft.pos.x + 0.5, ft.pos.y + 0.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.pos.x, ft.pos.y);
      ctx.restore();
    }

    const gunTip = this.getCharacterGunTip(
      state.player.pos,
      playerAngle,
      gunAngle,
      p,
      state.player.gunPushBack,
      state.playerWeapon,
      state.visualRecoil
    );

    const grip = getWeaponGrip(state.playerWeapon.config);
    const gunPivot = gunPivotWorld(state.player.pos, playerAngle, p, grip);
    const recoilKickBack = state.visualRecoil * 5;
    const totalPushBack = state.player.gunPushBack + recoilKickBack;
    const recoiledGunWorldX = gunPivot.x + Math.cos(gunAngle) * -totalPushBack;
    const recoiledGunWorldY = gunPivot.y + Math.sin(gunAngle) * -totalPushBack;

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
      this.drawMuzzleFlash(
        ctx,
        gunTip,
        state.muzzleFlashTimer,
        state.walls,
        state.largeCabinets,
        fovPoly,
        eyePos,
        facingAngle,
        600
      );
    }

    ctx.restore();

    // Screen-space damage vignette (flash on hit + subtle low-health pulse)
    const lowHealthRatio = state.player.health < 35 ? (35 - state.player.health) / 35 : 0;
    const lowHealthPulse = lowHealthRatio > 0
      ? lowHealthRatio * (0.14 + 0.08 * Math.sin(state.simTime * 5.5))
      : 0;
    const hitFlashAlpha = state.damageFlashTimer > 0 ? Math.min(0.45, state.damageFlashTimer * 1.8) : 0;
    const vignetteAlpha = Math.max(hitFlashAlpha, lowHealthPulse);
    if (vignetteAlpha > 0.01) {
      const innerR = Math.min(this.canvas.width, this.canvas.height) * 0.28;
      const outerR = Math.max(this.canvas.width, this.canvas.height) * 0.72;
      const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      vig.addColorStop(0, 'rgba(180, 20, 20, 0)');
      vig.addColorStop(1, `rgba(180, 20, 20, ${vignetteAlpha})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Off-screen directional indicators (screen space)
    if (state.soundFlashes.length > 0) {
      this.drawSoundEdgeArcs(ctx, state, cx, cy);
    }
    if (state.damageIndicators && state.damageIndicators.length > 0) {
      this.drawDamageDirectionArcs(ctx, state, cx, cy);
    }
    if (!state.player.isDead) {
      this.drawExtractionEdgeIndicator(ctx, state, cx, cy);
    }

    // Screen-space crosshair hitmarker (MW2019-style in/out punch and pull-back)
    if (state.hitmarkerTimer > 0 && state.hitmarkerDuration > 0) {
      const t = 1 - Math.max(0, Math.min(1, state.hitmarkerTimer / state.hitmarkerDuration));
      const isKill = state.hitmarkerIsKill;
      const peakT = isKill ? 0.2 : 0.22;

      let offset: number;
      if (t < peakT) {
        const u = t / peakT;
        const easeOut = 1 - (1 - u) ** 3;
        offset = isKill ? -1.5 + 9 * easeOut : -1 + 5.5 * easeOut;
      } else {
        const u = (t - peakT) / (1 - peakT);
        const easeInOut = u * u * (3 - 2 * u);
        offset = isKill
          ? 7.5 * (1 - easeInOut) - 0.5 * easeInOut
          : 4.5 * (1 - easeInOut) - 0.5 * easeInOut;
      }

      const fadeStart = isKill ? 0.45 : 0.4;
      const alpha = t < fadeStart ? 1 : Math.max(0, 1 - ((t - fadeStart) / (1 - fadeStart)) ** 1.4);
      const mx = state.screenMousePos.x;
      const my = state.screenMousePos.y;
      const inner = (isKill ? 5.5 : 4.5) + offset;
      const len = (isKill ? 8.5 : 6) + Math.max(0, offset) * 0.35;
      const outer = inner + len;
      const mainWidth = isKill ? 2.4 : 1.8;

      ctx.save();
      ctx.lineCap = 'butt';
      // Subtle dark backing so the white/red ticks stay crisp against bright walls and floors
      ctx.strokeStyle = `rgba(0, 0, 0, ${0.55 * alpha})`;
      ctx.lineWidth = mainWidth + 1.5;
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(mx + dx * (inner - 0.5), my + dy * (inner - 0.5));
        ctx.lineTo(mx + dx * (outer + 0.5), my + dy * (outer + 0.5));
        ctx.stroke();
      }
      ctx.strokeStyle = isKill
        ? `rgba(255, 42, 42, ${alpha})`
        : `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = mainWidth;
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(mx + dx * inner, my + dy * inner);
        ctx.lineTo(mx + dx * outer, my + dy * outer);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawExtractionZone(
    ctx: CanvasRenderingContext2D,
    zone: ExtractionZone,
    simTime: number,
    isDim: boolean
  ) {
    const pulse = 0.7 + 0.3 * Math.sin(simTime * 3.2);
    const fillAlpha = isDim ? 0.08 : 0.14 + 0.06 * pulse;
    const strokeAlpha = isDim ? 0.32 : 0.65 + 0.25 * pulse;

    ctx.save();
    ctx.fillStyle = `rgba(82, 209, 138, ${fillAlpha})`;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);

    ctx.strokeStyle = `rgba(82, 209, 138, ${strokeAlpha})`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(zone.x + 0.6, zone.y + 0.6, zone.w - 1.2, zone.h - 1.2);
    ctx.setLineDash([]);

    ctx.fillStyle = isDim ? 'rgba(82, 209, 138, 0.5)' : 'rgba(195, 255, 222, 0.9)';
    ctx.font = '700 6px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', zone.center.x, zone.center.y);
    ctx.restore();
  }

  private drawRoomOrientationCue(
    ctx: CanvasRenderingContext2D,
    rect: { x: number; y: number; w: number; h: number },
    kind: 'spawn' | 'extraction',
    isDim: boolean
  ) {
    if (rect.w <= 0 || rect.h <= 0) return;

    const isSpawn = kind === 'spawn';
    const fillStyle = isSpawn
      ? (isDim ? 'rgba(128, 154, 178, 0.04)' : 'rgba(155, 185, 212, 0.085)')
      : (isDim ? 'rgba(82, 186, 132, 0.035)' : 'rgba(92, 208, 146, 0.075)');
    const bracketColor = isSpawn
      ? (isDim ? 'rgba(148, 174, 198, 0.18)' : 'rgba(182, 210, 234, 0.36)')
      : (isDim ? 'rgba(92, 198, 142, 0.2)' : 'rgba(116, 226, 166, 0.38)');

    const inset = 5;
    const x1 = rect.x + inset;
    const y1 = rect.y + inset;
    const x2 = rect.x + rect.w - inset;
    const y2 = rect.y + rect.h - inset;
    const arm = Math.min(12, Math.min(rect.w, rect.h) * 0.22);

    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

    if (x2 > x1 && y2 > y1 && arm > 1) {
      ctx.strokeStyle = bracketColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(x1, y1 + arm);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + arm, y1);
      // Top-right
      ctx.moveTo(x2 - arm, y1);
      ctx.lineTo(x2, y1);
      ctx.lineTo(x2, y1 + arm);
      // Bottom-right
      ctx.moveTo(x2, y2 - arm);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - arm, y2);
      // Bottom-left
      ctx.moveTo(x1 + arm, y2);
      ctx.lineTo(x1, y2);
      ctx.lineTo(x1, y2 - arm);
      ctx.stroke();
    }

    if (isSpawn) {
      ctx.fillStyle = isDim ? 'rgba(155, 182, 206, 0.18)' : 'rgba(195, 220, 240, 0.36)';
      ctx.font = '700 6px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('IN', rect.x + rect.w / 2, rect.y + rect.h / 2);
    }

    ctx.restore();
  }

  private drawExtractionEdgeIndicator(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    cx: number,
    cy: number
  ) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const margin = EXTRACTION_EDGE_MARGIN;
    const target = this.worldToScreen(
      state.extractionZone.center,
      state.cameraPos,
      state.cameraZoom,
      cx,
      cy
    );

    if (
      target.x >= margin &&
      target.x <= w - margin &&
      target.y >= margin &&
      target.y <= h - margin
    ) {
      return;
    }

    const dx = target.x - cx;
    const dy = target.y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-3) return;

    const halfW = Math.max(1, cx - margin);
    const halfH = Math.max(1, cy - margin);
    const scaleX = Math.abs(dx) > 1e-4 ? halfW / Math.abs(dx) : Infinity;
    const scaleY = Math.abs(dy) > 1e-4 ? halfH / Math.abs(dy) : Infinity;
    const t = Math.min(scaleX, scaleY);

    const ix = cx + dx * t;
    const iy = cy + dy * t;
    const angle = Math.atan2(dy, dx);
    const ux = dx / dist;
    const uy = dy / dist;
    const pulse = 0.78 + 0.22 * Math.sin(state.simTime * 3.2);

    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark halo backing for contrast over bright floors or fog
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.58 * pulse})`;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-5, -5.5);
    ctx.lineTo(5, 0);
    ctx.lineTo(-5, 5.5);
    ctx.stroke();

    ctx.strokeStyle = `rgba(82, 209, 138, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, -5.5);
    ctx.lineTo(5, 0);
    ctx.lineTo(-5, 5.5);
    ctx.stroke();
    ctx.restore();

    const labelX = Math.max(margin - 12, Math.min(w - margin + 12, ix - ux * 17));
    const labelY = Math.max(margin - 12, Math.min(h - margin + 12, iy - uy * 17));
    ctx.save();
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(0, 0, 0, ${0.72 * pulse})`;
    ctx.fillText('EXIT', labelX + 0.8, labelY + 0.8);
    ctx.fillStyle = `rgba(195, 255, 222, ${0.92 * pulse})`;
    ctx.fillText('EXIT', labelX, labelY);
    ctx.restore();
  }

  private drawSoundEdgeArcs(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    cx: number,
    cy: number
  ) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const margin = SOUND_OFFSCREEN_MARGIN;
    const radius = Math.min(w, h) * 0.24;
    const halfSpan = 0.25;

    ctx.save();
    ctx.lineCap = 'round';
    for (const flash of state.soundFlashes) {
      if (flash.timer <= 0 || flash.duration <= 0 || flash.loudness < LOUD_SOUND_INDICATOR_THRESHOLD) {
        continue;
      }

      const sp = this.worldToScreen(flash.pos, state.cameraPos, state.cameraZoom, cx, cy);
      if (sp.x >= margin && sp.x <= w - margin && sp.y >= margin && sp.y <= h - margin) {
        continue;
      }

      const dx = sp.x - cx;
      const dy = sp.y - cy;
      if (dx * dx + dy * dy < 1) continue;

      const angle = Math.atan2(dy, dx);
      const fade = Math.max(0, Math.min(1, flash.timer / flash.duration));
      const loudnessFactor = Math.min(1, 0.45 + flash.loudness * 0.55);
      const alpha = fade * loudnessFactor * 0.78;
      if (alpha <= 0.01) continue;

      ctx.strokeStyle = `rgba(245, 176, 65, ${alpha * 0.28})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle - halfSpan, angle + halfSpan);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 196, 92, ${alpha})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle - halfSpan, angle + halfSpan);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDamageDirectionArcs(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    cx: number,
    cy: number
  ) {
    const indicators = state.damageIndicators;
    if (!indicators) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const radius = Math.min(w, h) * 0.19;
    const halfSpan = 0.34;

    ctx.save();
    ctx.lineCap = 'round';
    for (const ind of indicators) {
      if (ind.timer <= 0 || ind.duration <= 0) continue;

      const sp = this.worldToScreen(ind.sourcePos, state.cameraPos, state.cameraZoom, cx, cy);
      const dx = sp.x - cx;
      const dy = sp.y - cy;
      if (dx * dx + dy * dy < 1e-4) continue;

      const angle = Math.atan2(dy, dx);
      const ratio = Math.max(0, Math.min(1, ind.timer / ind.duration));
      const alpha = Math.pow(ratio, 0.75) * 0.92;
      if (alpha <= 0.01) continue;

      // Subtle dark backing for crisp readability
      ctx.strokeStyle = `rgba(55, 6, 8, ${alpha * 0.48})`;
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle - halfSpan, angle + halfSpan);
      ctx.stroke();

      // Sharp crimson arc
      ctx.strokeStyle = `rgba(235, 38, 48, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle - halfSpan, angle + halfSpan);
      ctx.stroke();

      // Tiny centered outward pointer chevron on the arc
      const tipX = cx + Math.cos(angle) * (radius + 6);
      const tipY = cy + Math.sin(angle) * (radius + 6);
      const baseX = cx + Math.cos(angle) * (radius + 1);
      const baseY = cy + Math.sin(angle) * (radius + 1);
      const px = -Math.sin(angle) * 3.5;
      const py = Math.cos(angle) * 3.5;
      ctx.fillStyle = `rgba(255, 72, 78, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + px, baseY + py);
      ctx.lineTo(baseX - px, baseY - py);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
