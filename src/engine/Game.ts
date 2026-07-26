import { ThreeRenderer } from './ThreeRenderer';
import { Player } from '../entities/Player';
import { Bullet } from '../entities/Bullet';
import { Debris } from '../entities/Debris';
import { Casing } from '../entities/Casing';
import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import m4SvgUrl from '../assets/m4_above.svg';
import m4MagSvgUrl from '../assets/m4_magazine.svg';
import m4MagLoadedSvgUrl from '../assets/m4_magazine_loaded.svg';
import bulletNoCasingSvgUrl from '../assets/bullet_no_casing.svg';
import casingSvgUrl from '../assets/casing.svg';
import { MagazineDrop } from '../entities/MagazineDrop';
import { SmallCabinet } from '../entities/SmallCabinet';
import { LargeCabinet } from '../entities/LargeCabinet';
import { soundSystem } from './SoundSystem';
import { Map } from './Map';

export class Game {
  player: Player;
  bullets: Bullet[] = [];
  debrisList: Debris[] = [];
  casings: Casing[] = [];
  magazines: MagazineDrop[] = [];
  smallCabinets: SmallCabinet[] = [];
  largeCabinets: LargeCabinet[] = [];
  walls: LineSegment[] = [];
  map: Map;
  
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  threeRenderer?: ThreeRenderer;

  m4Image: HTMLImageElement;
  m4MagImage: HTMLImageElement;
  m4MagLoadedImage: HTMLImageElement;
  bulletImage: HTMLImageElement;
  casingImage: HTMLImageElement;
  
  input = { w: false, a: false, s: false, d: false, rightClick: false, isMouseDown: false };
  screenMousePos: Vector2 = new Vector2(0, 0);
  mousePos: Vector2 = new Vector2(0, 0);
  cameraPos: Vector2 = new Vector2(0, 0);
  cameraZoom: number = 3;
  targetCameraZoom: number = 3;
  currentBaseAccuracy: number = Math.PI / 48;
  
  fowMaskCanvas: HTMLCanvasElement;
  fowMaskCtx: CanvasRenderingContext2D;
  darknessCanvas: HTMLCanvasElement;
  darknessCtx: CanvasRenderingContext2D;
  
  lastTime: number = 0;
  isRunning: boolean = false;

  muzzleFlashTimer: number = 0;
  visualRecoil: number = 0;
  showAccuracyCone: boolean = true;

  constructor(canvas: HTMLCanvasElement, canvas3d?: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    
    if (canvas3d) {
      this.threeRenderer = new ThreeRenderer(canvas3d);
    }
    
    this.map = new Map(32, 32);
    
    // Init player
    this.player = new Player(this.map.spawnRoom.centerX * this.map.tileSize, this.map.spawnRoom.centerY * this.map.tileSize);
    
    // Init persistent memory canvases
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
    this.m4MagImage = new Image();
    this.m4MagImage.src = m4MagSvgUrl;
    this.m4MagLoadedImage = new Image();
    this.m4MagLoadedImage.src = m4MagLoadedSvgUrl;
    this.bulletImage = new Image();
    this.bulletImage.src = bulletNoCasingSvgUrl;
    this.casingImage = new Image();
    this.casingImage.src = casingSvgUrl;
    
    // Init walls and cabinets
    this.walls = this.map.getSegments();
    if (this.threeRenderer) this.threeRenderer.updateWalls(this.walls);
    
    this.smallCabinets = this.map.smallCabinetsData.map(c => new SmallCabinet(c.x, c.y, c.w, c.h, c.wallSide));
    this.largeCabinets = this.map.largeCabinetsData.map(c => new LargeCabinet(c.x, c.y, c.w, c.h, c.wallSide));
    
    this.setupInputs();
  }

  setupInputs() {
    window.addEventListener('keydown', (e) => {
      // Prevent browser default actions (like scrolling with space/arrows)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.key.startsWith('F')) {
        e.preventDefault();
      }
      const k = e.key.toLowerCase();
      if (k === 'w') this.input.w = true;
      if (k === 's') this.input.s = true;
      if (k === 'a') this.input.a = true;
      if (k === 'd') this.input.d = true;
      if (k === 'e') {
        this.map.interact(this.player.pos.x, this.player.pos.y, 20); // half a tile (40 / 2)
      }
      if (k === 'r') {
        this.triggerReload();
      }
      if (k === 'h') {
        this.showAccuracyCone = !this.showAccuracyCone;
      }
    });
    
    window.addEventListener('keyup', (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.key.startsWith('F')) {
        e.preventDefault();
      }
      const k = e.key.toLowerCase();
      if (k === 'w') this.input.w = false;
      if (k === 's') this.input.s = false;
      if (k === 'a') this.input.a = false;
      if (k === 'd') this.input.d = false;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.screenMousePos = new Vector2(e.clientX - rect.left, e.clientY - rect.top);
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = 1.1;
      if (e.deltaY < 0) {
        this.targetCameraZoom *= zoomFactor;
      } else if (e.deltaY > 0) {
        this.targetCameraZoom /= zoomFactor;
      }
      this.targetCameraZoom = Math.max(1, Math.min(3, this.targetCameraZoom));
    }, { passive: false });

    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) { // Left click
        this.input.isMouseDown = true;
      } else if (e.button === 2) { // Right click
        this.input.rightClick = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.input.isMouseDown = false;
      } else if (e.button === 2) {
        this.input.rightClick = false;
      }
    });

    window.addEventListener('blur', () => {
      this.input.isMouseDown = false;
      this.input.rightClick = false;
    });

    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  triggerReload() {
    const wasEmpty = this.player.ammo === 0;
    if (this.player.reload()) {
      const playerAngle = this.player.playerAngle;
      const p = this.player.adsProgress;
      const gunPivotOffsetX = 0 * (1 - p) + 8 * p;
      const gunPivotOffsetY = 12 * (1 - p) + 0 * p;
      const cosA = Math.cos(playerAngle);
      const sinA = Math.sin(playerAngle);
      
      const gunWorldX = this.player.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
      const gunWorldY = this.player.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;
      const gunAngle = this.player.gunAngle;
      const gunLength = 40;
      
      // Magazine location is ~40% down the gun
      const magOriginX = gunWorldX + Math.cos(gunAngle) * (gunLength * 0.4 - this.player.gunPushBack);
      const magOriginY = gunWorldY + Math.sin(gunAngle) * (gunLength * 0.4 - this.player.gunPushBack);
      
      // Launch left or right relative to the gun's angle (exactly perpendicular)
      const isRight = Math.random() > 0.5;
      const dropAngle = gunAngle + (isRight ? Math.PI / 2 : -Math.PI / 2);
      
      // Throw with some speed
      const dropSpeed = 80 + Math.random() * 40;
      const dropVel = new Vector2(Math.cos(dropAngle), Math.sin(dropAngle)).mul(dropSpeed);
      
      const dropImage = wasEmpty ? this.m4MagImage : this.m4MagLoadedImage;
      this.magazines.push(new MagazineDrop(new Vector2(magOriginX, magOriginY), dropVel, dropImage));
      
      // Mag takes a short moment to hit the ground after being ejected
      soundSystem.playMagDrop(0, 0.4);
    }
  }

  tryShoot(time: number) {
    // accuracy is no longer read here
    if (this.player.shoot(time, this.getAccuracyAngle())) {
      this.muzzleFlashTimer = 0.05; // 50ms flash
      this.visualRecoil = 1.0;
      const playerAngle = Math.atan2(this.player.dir.y, this.player.dir.x);
      const p = this.player.adsProgress;
      const gunPivotOffsetX = 4 * (1 - p) + 8 * p;
      const gunPivotOffsetY = 8.5 * (1 - p) + 0 * p; // right shoulder
      
      const cosA = Math.cos(playerAngle);
      const sinA = Math.sin(playerAngle);
      
      const gunWorldX = this.player.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
      const gunWorldY = this.player.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;
      
      const gunLength = 18;
      const gunAngle = this.player.gunAngle;
      
      const gunTipX = gunWorldX + Math.cos(gunAngle) * (gunLength - this.player.gunPushBack);
      const gunTipY = gunWorldY + Math.sin(gunAngle) * (gunLength - this.player.gunPushBack);
      
      // The gun already sways inside the cone by accuracyAngle, so we just shoot where it points
      const finalBulletAngle = gunAngle;
      
      const bulletDir = new Vector2(Math.cos(finalBulletAngle), Math.sin(finalBulletAngle));
      
      const gunRoot = new Vector2(gunWorldX, gunWorldY);
      let gunTip = new Vector2(gunTipX, gunTipY);
      
      const gunTipVec = gunTip.sub(gunRoot);
      const gunTipDist = gunTipVec.mag();
      const bulletCollisionWalls = [...this.walls];
      for (const cab of this.largeCabinets) {
        const cx = cab.pos.x;
        const cy = cab.pos.y;
        const hw = cab.w / 2;
        const hh = cab.h / 2;
        bulletCollisionWalls.push(
          { p1: new Vector2(cx - hw, cy - hh), p2: new Vector2(cx + hw, cy - hh), isLargeCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx + hw, cy - hh), p2: new Vector2(cx + hw, cy + hh), isLargeCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx + hw, cy + hh), p2: new Vector2(cx - hw, cy + hh), isLargeCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx - hw, cy + hh), p2: new Vector2(cx - hw, cy - hh), isLargeCabinet: true, cabinetRef: cab }
        );
      }
      for (const cab of this.smallCabinets) {
        const cx = cab.pos.x;
        const cy = cab.pos.y;
        const hw = cab.w / 2;
        const hh = cab.h / 2;
        bulletCollisionWalls.push(
          { p1: new Vector2(cx - hw, cy - hh), p2: new Vector2(cx + hw, cy - hh), isCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx + hw, cy - hh), p2: new Vector2(cx + hw, cy + hh), isCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx + hw, cy + hh), p2: new Vector2(cx - hw, cy + hh), isCabinet: true, cabinetRef: cab },
          { p1: new Vector2(cx - hw, cy + hh), p2: new Vector2(cx - hw, cy - hh), isCabinet: true, cabinetRef: cab }
        );
      }

      if (gunTipDist > 0) {
        const gunTipDir = gunTipVec.normalize();
        let minMuzzleParam = gunTipDist;
        for (const wall of bulletCollisionWalls) {
          const hit = Raycaster.getIntersection(gunRoot, gunTipDir, wall);
          if (hit && hit.param > 0 && hit.param < minMuzzleParam) {
            minMuzzleParam = hit.param;
          }
        }
        if (minMuzzleParam < gunTipDist) {
          gunTip = gunRoot.add(gunTipDir.mul(Math.max(0, minMuzzleParam - 0.1)));
        }
      }
      
      let closestHit: any = null;
      let closestWall: LineSegment | null = null;
      let minParam = Infinity;

      for (const wall of bulletCollisionWalls) {
        const hit = Raycaster.getIntersection(gunTip, bulletDir, wall);
        if (hit && hit.param > 0 && hit.param < minParam) {
          minParam = hit.param;
          closestHit = hit;
          closestWall = wall;
        }
      }

      let hitPos = gunTip.add(bulletDir.mul(2000));
      if (closestHit && closestWall) {
        hitPos = new Vector2(closestHit.x, closestHit.y);
        
        const wallVec = closestWall.p2.sub(closestWall.p1);
        let normal = new Vector2(-wallVec.y, wallVec.x).normalize();
        if (bulletDir.dot(normal) > 0) {
          normal = normal.mul(-1);
        }

        const oppositeDir = bulletDir.mul(-1);
        let impactColor = undefined;
        if (closestWall.isDoor || closestWall.isBrokenDoor) impactColor = '#8b5a2b';
        else if (closestWall.isWindow) impactColor = '#add8e6';
        else if (closestWall.isLargeCabinet) impactColor = '#D3CDBB';
        
        this.spawnDebris(hitPos, oppositeDir, impactColor);

        const distToPlayer = Math.sqrt((hitPos.x - this.player.pos.x)**2 + (hitPos.y - this.player.pos.y)**2);
        if (!closestWall.isWindow) {
          soundSystem.playWallHit(distToPlayer);
        }

        if (closestWall.isBreakable || closestWall.isDoor || closestWall.isWindow) {
          let detachedChunks: any[] = [];
          
          if (closestWall.isWindow && closestWall.id) {
            const baseId = closestWall.id.split('_').slice(0, 2).join('_');
            const windowSegments = this.map.getSegments().filter(s => s.id?.startsWith(baseId) && s.isWindow);
            let totalLen = 0;
            for (const s of windowSegments) {
              totalLen += s.p1.dist(s.p2);
            }
            // Randomize durability between 2 and 4 shots deterministically based on baseId
            const seed = parseInt(baseId.split('_')[1], 10) || 0;
            const rand = Math.abs(Math.sin(seed * 12.9898)) % 1;
            const shotsToBreak = 2 + Math.floor(rand * 3); // 2, 3, or 4
            
            // A full tile is 40. Each shot removes 2 pixels.
            const lengthThreshold = 40.1 - (shotsToBreak - 1) * 2;
            
            if (totalLen <= lengthThreshold) {
              detachedChunks = this.map.shatterWindow(baseId);
              soundSystem.playGlassShatter(distToPlayer);
            } else {
              const res = this.map.breakWallChunk(closestWall, hitPos, 2);
              detachedChunks = res.detachedChunks;
              soundSystem.playGlassCrack(distToPlayer);
            }
          } else {
            const res = this.map.breakWallChunk(closestWall, hitPos, 2); // minimal chunk (2 pixels)
            detachedChunks = res.detachedChunks;
          }
          
          if (detachedChunks && detachedChunks.length > 0) {
            for (const chunk of detachedChunks) {
              const p1 = chunk.p1;
              const p2 = chunk.p2;
              const center = new Vector2((p1.x + p2.x)/2, (p1.y + p2.y)/2);
              const dir = p2.sub(p1).normalize();
              const len = p1.dist(p2);
              const thickness = 4;
              
              const v1 = new Vector2(-len/2, -thickness/2);
              const v2 = new Vector2(len/2, -thickness/2);
              const v3 = new Vector2(len/2, thickness/2);
              const v4 = new Vector2(-len/2, thickness/2);
              
              const chunkVel = bulletDir.mul(100).add(new Vector2((Math.random()-0.5)*50, (Math.random()-0.5)*50));
              let debrisColor = undefined;
              if (chunk.isDoor) debrisColor = '#8b5a2b';
              else if (closestWall.isWindow) debrisColor = '#add8e6';
              
              const isDoorChunk = chunk.isDoor;
              const customVertices = isDoorChunk ? [v1, v2, v3, v4] : undefined;
              const debris = new Debris(center, chunkVel, len/2, debrisColor, customVertices, chunk.hasHandle);
              debris.rotationZ = Math.atan2(dir.y, dir.x);
              
              this.debrisList.push(debris);
            }
          }
        } else if (!closestWall.isDoor) {
          this.map.dentWallChunk(closestWall, hitPos, bulletDir, 1, 1); // minimal radius (1) and depth (1)
        }

        // Apply tipping physics if a cabinet was shot
        if ((closestWall as any).cabinetRef) {
          const cab = (closestWall as any).cabinetRef;
          // Determine if hit came from front or back relative to wallSide
          // For simplicity, just tip it backwards by imparting positive pitchVelocity
          cab.pitchVelocity += 8.0; // Strong kick
        }
      }

      const bulletSpeed = 6000;
      this.bullets.push(new Bullet(gunTip, hitPos, bulletSpeed));

      // Spawn casing
      const casingEjectAngle = gunAngle + Math.PI / 2 + (Math.random() - 0.5) * 0.5;
      const casingSpeed = 300 + Math.random() * 150;
      const casingVel = new Vector2(Math.cos(casingEjectAngle), Math.sin(casingEjectAngle)).mul(casingSpeed);
      const casingOriginX = gunWorldX + Math.cos(gunAngle) * (gunLength * 0.3 - this.player.gunPushBack);
      const casingOriginY = gunWorldY + Math.sin(gunAngle) * (gunLength * 0.3 - this.player.gunPushBack);
      this.casings.push(new Casing(new Vector2(casingOriginX, casingOriginY), casingVel, this.casingImage));
      
      if (this.player.ammo === 0) {
        this.triggerReload();
      }
    } else {
      if (this.player.ammo === 0 && !this.player.isReloading) {
        this.triggerReload();
      }
    }
  }

  getTargetBaseAccuracy(): number {
    let accuracyAngle = Math.PI / 48; // Base 3.75 degrees (standing still)
    const isMoving = this.input.w || this.input.a || this.input.s || this.input.d;
    
    if (this.player.isADS) {
      if (isMoving) {
        accuracyAngle = Math.PI / 48; // ADS while moving = hip fire standing
      } else {
        accuracyAngle = Math.PI / 120; // 1.5 degree (aiming down sights standing still)
      }
    } else if (isMoving) {
      accuracyAngle = Math.PI / 16; // 11.25 degrees
    }
    return accuracyAngle;
  }

  getAccuracyAngle(): number {
    return this.currentBaseAccuracy + this.player.accuracyPenalty;
  }

  spawnDebris(pos: Vector2, normal?: Vector2, color?: string) {
    const numDebris = 2 + Math.floor(Math.random() * 3); // 2 to 4 fragments
    for (let i = 0; i < numDebris; i++) {
      let dirAngle: number;
      if (normal) {
        // Scatter in arc away from surface normal
        const baseAngle = Math.atan2(normal.y, normal.x);
        dirAngle = baseAngle + (Math.random() - 0.5) * (Math.PI * 0.7);
      } else {
        // 360 degree explosion
        dirAngle = Math.random() * Math.PI * 2;
      }

      const speed = 80 + Math.random() * 260; // 80 to 340 px/sec
      const vel = new Vector2(Math.cos(dirAngle), Math.sin(dirAngle)).mul(speed);
      const size = 1.0 + Math.random() * 2.0; // 1.0 to 3.0 px stone fragment

      this.debrisList.push(new Debris(pos, vel, size, color));
    }

    // Limit maximum debris count to avoid performance degradation over long sessions
    const maxDebris = 300;
    if (this.debrisList.length > maxDebris) {
      this.debrisList.splice(0, this.debrisList.length - maxDebris);
    }
  }

  start() {
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop.bind(this));
  }

  stop() {
    this.isRunning = false;
  }

  loop(time: number) {
    if (!this.isRunning) return;
    
    const dt = (time - this.lastTime) / 1000;
    this.lastTime = time;
    
    this.update(dt);
    this.draw();
    
    requestAnimationFrame(this.loop.bind(this));
  }

  update(dt: number) {
    this.map.update(dt, this.player.pos);
    this.walls = this.map.getSegments();
    if (this.threeRenderer) {
      this.threeRenderer.updateWalls(this.walls);
    }
    
    this.currentBaseAccuracy += (this.getTargetBaseAccuracy() - this.currentBaseAccuracy) * 10 * dt;

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
    }
    
    this.visualRecoil += (0 - this.visualRecoil) * 15 * dt;

    // Smoothly interpolate zoom
    this.cameraZoom += (this.targetCameraZoom - this.cameraZoom) * 10 * dt;

    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    
    // Convert screen space to world space using current camera and zoom
    if (this.threeRenderer) {
      const world3D = this.threeRenderer.screenToWorld(this.screenMousePos.x, this.screenMousePos.y);
      this.mousePos = new Vector2(world3D.x, world3D.y);
    } else {
      const worldX = (this.screenMousePos.x - cx) / this.cameraZoom + cx + this.cameraPos.x;
      const worldY = (this.screenMousePos.y - cy) / this.cameraZoom + cy + this.cameraPos.y;
      this.mousePos = new Vector2(worldX, worldY);
    }

    this.player.update(dt, this.input, this.mousePos, this.walls, this.getAccuracyAngle(), this.map);

    if (this.input.isMouseDown) {
      this.tryShoot(performance.now() / 1000);
    }
    
    for (const b of this.bullets) {
      b.update(dt, this.walls);
    }
    this.bullets = this.bullets.filter(b => b.active);

    for (const cab of this.smallCabinets) {
      cab.update(dt, this.walls, this.player);
    }
    for (const cab of this.largeCabinets) {
      cab.update(dt, this.walls, this.player);
    }

    for (const debris of this.debrisList) {
      debris.update(dt, this.walls, this.player.pos);
      if (!debris.isDoorDebris) {
        const distSq = this.player.pos.distSq(debris.pos);
        const pushRadius = this.player.radius + debris.size;
        if (distSq < pushRadius * pushRadius && distSq > 0) {
          const dist = Math.sqrt(distSq);
          const pushDir = debris.pos.sub(this.player.pos).normalize();
          
          let overlap = pushRadius - dist;
          let safeOverlap = overlap;
          for (const wall of this.walls) {
            const hit = Raycaster.getIntersection(debris.pos, pushDir, wall);
            if (hit && hit.param > 0 && hit.param < safeOverlap) {
              safeOverlap = Math.max(0, hit.param - 0.1);
            }
          }
          if (safeOverlap > 0) {
            debris.pos = debris.pos.add(pushDir.mul(safeOverlap));
          }
          
          const pushSpeed = 10 + overlap * 5; // even heavier
          debris.vel = debris.vel.add(pushDir.mul(pushSpeed));
          if (debris.vel.mag() > 60) { // much lower max cap
            debris.vel = debris.vel.normalize().mul(60);
          }
          debris.isLanded = false;
          debris.rotSpeedZ += (Math.random() - 0.5) * 4;
        }
      }
    }
    
    for (const casing of this.casings) {
      casing.update(dt, this.walls, this.player.pos);

      const distSq = this.player.pos.distSq(casing.pos);
      const pushRadius = this.player.radius + 2; // Casing approximate radius
      if (distSq < pushRadius * pushRadius && distSq > 0) {
        const dist = Math.sqrt(distSq);
        const pushDir = casing.pos.sub(this.player.pos).normalize();
        
        let overlap = pushRadius - dist;
        let safeOverlap = overlap;
        for (const wall of this.walls) {
          const hit = Raycaster.getIntersection(casing.pos, pushDir, wall);
          if (hit && hit.param > 0 && hit.param < safeOverlap) {
            safeOverlap = Math.max(0, hit.param - 0.1);
          }
        }
        if (safeOverlap > 0) {
          casing.pos = casing.pos.add(pushDir.mul(safeOverlap));
        }

        const pushSpeed = 100 + overlap * 50;
        casing.vel = casing.vel.add(pushDir.mul(pushSpeed));
        if (casing.vel.mag() > 400) {
          casing.vel = casing.vel.normalize().mul(400);
        }
        casing.isLanded = false;
        casing.rotSpeedZ += (Math.random() - 0.5) * 30;
      }
    }
    
    for (const mag of this.magazines) {
      mag.update(dt, this.walls);

      const distSq = this.player.pos.distSq(mag.pos);
      const pushRadius = this.player.radius + 4;
      if (distSq < pushRadius * pushRadius && distSq > 0) {
        const dist = Math.sqrt(distSq);
        const pushDir = mag.pos.sub(this.player.pos).normalize();
        
        let overlap = pushRadius - dist;
        let safeOverlap = overlap;
        for (const wall of this.walls) {
          const hit = Raycaster.getIntersection(mag.pos, pushDir, wall);
          if (hit && hit.param > 0 && hit.param < safeOverlap) {
            safeOverlap = Math.max(0, hit.param - 0.1);
          }
        }
        if (safeOverlap > 0) {
          mag.pos = mag.pos.add(pushDir.mul(safeOverlap));
        }

        const pushSpeed = 100 + overlap * 50;
        mag.vel = mag.vel.add(pushDir.mul(pushSpeed));
        if (mag.vel.mag() > 400) mag.vel = mag.vel.normalize().mul(400);
        mag.isLanded = false;
        mag.rotSpeedZ += (Math.random() - 0.5) * 15;
      }
    }

    // Entity vs Entity Collisions (Debris & Casings & Magazines)
    const physEntities: { obj: any, radius: number, mass: number }[] = [];
    for (const d of this.debrisList) physEntities.push({ obj: d, radius: d.size, mass: d.size * d.size });
    for (const c of this.casings) physEntities.push({ obj: c, radius: 2, mass: 4 });
    for (const m of this.magazines) physEntities.push({ obj: m, radius: 4, mass: 20 });

    for (let i = 0; i < physEntities.length; i++) {
      for (let j = i + 1; j < physEntities.length; j++) {
        const a = physEntities[i].obj;
        const b = physEntities[j].obj;
        
        // Optimization: skip if both are landed
        if (a.isLanded && b.isLanded) continue;
        
        const distSq = a.pos.distSq(b.pos);
        const minD = physEntities[i].radius + physEntities[j].radius;
        if (distSq < minD * minD && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const overlap = minD - dist;
          const pushDir = a.pos.sub(b.pos).normalize();
          
          const massA = physEntities[i].mass;
          const massB = physEntities[j].mass;
          const totalMass = massA + massB;
          const ratioA = massB / totalMass;
          const ratioB = massA / totalMass;
          
          a.pos = a.pos.add(pushDir.mul(overlap * ratioA));
          b.pos = b.pos.sub(pushDir.mul(overlap * ratioB));
          
          const relVel = a.vel.sub(b.vel);
          const velAlongNormal = relVel.dot(pushDir);
          
          if (velAlongNormal < 0) {
            const restitution = 0.5;
            const impulse = -(1 + restitution) * velAlongNormal / (1/massA + 1/massB);
            const impulseVec = pushDir.mul(impulse);
            
            a.vel = a.vel.add(impulseVec.mul(1/massA));
            b.vel = b.vel.sub(impulseVec.mul(1/massB));
            
            a.isLanded = false;
            b.isLanded = false;
            
            a.rotSpeedZ += (Math.random() - 0.5) * 5;
            b.rotSpeedZ += (Math.random() - 0.5) * 5;
          }
        }
      }
    }
    
    // Update Camera
    // Simple follow camera with slight mouse look-ahead
    const lookAhead = this.mousePos.sub(this.player.pos).mul(0.2);
    const targetCamPos = this.player.pos.add(lookAhead).sub(new Vector2(cx, cy));
    this.cameraPos = this.cameraPos.add(targetCamPos.sub(this.cameraPos).mul(5 * dt)); // Lerp

    if (this.threeRenderer) {
      const lerpedWorldX = this.cameraPos.x + cx;
      const lerpedWorldY = this.cameraPos.y + cy;
      this.threeRenderer.updateCamera(lerpedWorldX, lerpedWorldY, this.cameraZoom);
      this.threeRenderer.updateCabinets(this.smallCabinets, this.largeCabinets);
      this.threeRenderer.updateParticles(this.debrisList, this.casings, this.magazines);
      const muzzleFlashIntensity = Math.max(0, this.muzzleFlashTimer / 0.05);
      this.threeRenderer.updatePlayer(this.player, this.visualRecoil, muzzleFlashIntensity);
      this.threeRenderer.updateBullets(this.bullets);
    }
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
    
    // Distance from the swinging edge (p2)
    const offset = 4;
    const baseX = wall.p2.x - dirX * offset;
    const baseY = wall.p2.y - dirY * offset;
    
    // Draw handles
    ctx.strokeStyle = isDim ? '#606060' : '#c0c0c0'; // Silver (dimmer in FOW)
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

  draw() {
    const ctx = this.ctx;
    
    // Ensure darkness canvas matches screen size
    if (this.darknessCanvas.width !== this.canvas.width || this.darknessCanvas.height !== this.canvas.height) {
      this.darknessCanvas.width = this.canvas.width;
      this.darknessCanvas.height = this.canvas.height;
    }
    
    if (this.threeRenderer) {
      this.threeRenderer.render();
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else {
      // Clear background (unrevealed floor/blind spots)
      ctx.fillStyle = '#0a0a0c'; 
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    
    const eyePos = this.player.pos.add(this.player.dir.mul(this.player.radius * 0.5));
    const visionWalls = this.walls.filter(w => !w.isWindow);
    const fovPoly = Raycaster.getVisibilityPolygon(eyePos, visionWalls);
    
    // 1. Update persistent memory mask
    if (fovPoly.length > 0) {
      this.fowMaskCtx.save();
      // Translate to the mask's coordinate system
      this.fowMaskCtx.translate(2000, 2000);
      
      // Clip to 360 degree FOV to respect walls
      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        this.fowMaskCtx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      this.fowMaskCtx.closePath();
      this.fowMaskCtx.clip();
      
      // Draw the 160 degree cone into the mask
      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.moveTo(eyePos.x, eyePos.y);
      const angle = Math.atan2(this.player.dir.y, this.player.dir.x);
      const fovHalfAngle = 80 * Math.PI / 180; // 160 degrees total
      this.fowMaskCtx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      this.fowMaskCtx.closePath();
      
      this.fowMaskCtx.fillStyle = '#ffffff';
      this.fowMaskCtx.fill();
      
      // Also reveal a small 50px radius circle around the player so they are never in pitch darkness
      this.fowMaskCtx.beginPath();
      this.fowMaskCtx.arc(this.player.pos.x, this.player.pos.y, 50, 0, Math.PI * 2);
      this.fowMaskCtx.fill();
      
      this.fowMaskCtx.restore();
    }
    
    ctx.save();
    
    // Apply camera transform and zoom
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    
    ctx.translate(cx, cy);
    ctx.scale(this.cameraZoom, this.cameraZoom);
    ctx.translate(-cx, -cy);
    
    ctx.translate(-this.cameraPos.x, -this.cameraPos.y);
    
    const gridSpacing = 40;
    const viewWidth = this.canvas.width / this.cameraZoom;
    const viewHeight = this.canvas.height / this.cameraZoom;
    const boundLeft = this.cameraPos.x + cx - viewWidth / 2;
    const boundTop = this.cameraPos.y + cy - viewHeight / 2;
    const startX = Math.floor(boundLeft / gridSpacing) * gridSpacing;
    const endX = boundLeft + viewWidth + gridSpacing;
    const startY = Math.floor(boundTop / gridSpacing) * gridSpacing;
    const endY = boundTop + viewHeight + gridSpacing;

    // --- 2. Draw Grayed Out Map (Global) ---
    // Floor
    if (!this.threeRenderer) {
      ctx.fillStyle = '#0a0a0c'; // Keep floor same as bg color
      ctx.fillRect(boundLeft, boundTop, viewWidth, viewHeight);
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'; // Dim memory area in 3D
      ctx.fillRect(boundLeft, boundTop, viewWidth, viewHeight);
    }
    
    if (!this.threeRenderer) {
      // Grid
      ctx.strokeStyle = '#121216';
      ctx.lineWidth = 1;
      for (let x = startX; x <= endX; x += gridSpacing) {
        ctx.beginPath(); ctx.moveTo(x, startY); ctx.lineTo(x, endY); ctx.stroke();
      }
      for (let y = startY; y <= endY; y += gridSpacing) {
        ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
      }
      
      // Walls
      for (const wall of this.walls) {
        if (wall.isDoor || wall.isBrokenDoor) {
          ctx.strokeStyle = '#4a2311'; // Dark brown
          ctx.lineWidth = 4;
        } else if (wall.isWindow) {
          ctx.strokeStyle = '#4a708b'; // Dim blue for FOW
          ctx.lineWidth = 2;
        } else {
          ctx.strokeStyle = '#333333'; // Dark gray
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
    }

    if (!this.threeRenderer) {
      // Cabinets on explored floor (dimmed, full opacity)
      for (const cab of this.largeCabinets) {
        cab.draw(ctx, true);
      }
      for (const cab of this.smallCabinets) {
        cab.draw(ctx, true);
      }

      // Debris, casings, magazines on explored floor (dimmed with alpha)
      ctx.globalAlpha = 0.4;
      for (const debris of this.debrisList) {
        debris.draw(ctx, true);
      }
      for (const casing of this.casings) {
        casing.draw(ctx);
      }
      for (const mag of this.magazines) {
        mag.draw(ctx);
      }
      ctx.globalAlpha = 1.0;
    }


    
    // Restore ctx so we can draw the darkness mask over the un-transformed screen
    ctx.restore();
    
    // --- 3. Draw Darkness Mask (Hide unexplored areas) ---
    const dctx = this.darknessCtx;
    // Fill darkness
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = '#0a0a0c';
    dctx.fillRect(0, 0, this.darknessCanvas.width, this.darknessCanvas.height);
    
    // Cut out explored areas
    dctx.globalCompositeOperation = 'destination-out';
    dctx.save();
    dctx.translate(cx, cy);
    dctx.scale(this.cameraZoom, this.cameraZoom);
    dctx.translate(-cx, -cy);
    dctx.translate(-this.cameraPos.x, -this.cameraPos.y);
    dctx.translate(-2000, -2000); // inverse of mask translation
    dctx.drawImage(this.fowMaskCanvas, 0, 0);
    dctx.restore();
    
    // Apply darkness mask to main canvas
    ctx.drawImage(this.darknessCanvas, 0, 0);
    
    // --- 4. Draw Active FOV (Revealed/Updated) ---
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(this.cameraZoom, this.cameraZoom);
    ctx.translate(-cx, -cy);
    ctx.translate(-this.cameraPos.x, -this.cameraPos.y);

    if (fovPoly.length > 0) {
      ctx.save();
      
      // Clip to 360 visibility polygon
      ctx.beginPath();
      ctx.moveTo(fovPoly[0].x, fovPoly[0].y);
      for (let i = 1; i < fovPoly.length; i++) {
        ctx.lineTo(fovPoly[i].x, fovPoly[i].y);
      }
      ctx.closePath();
      ctx.clip();
      
      // Clip to 160 degree cone AND a 50px circle around the player
      ctx.beginPath();
      ctx.moveTo(eyePos.x, eyePos.y);
      const angle = Math.atan2(this.player.dir.y, this.player.dir.x);
      const fovHalfAngle = 80 * Math.PI / 180;
      ctx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      ctx.closePath();
      
      // Add the circle to the same path before clipping
      ctx.arc(this.player.pos.x, this.player.pos.y, 50, 0, Math.PI * 2);
      ctx.clip();
      
      // Draw revealed floor
      if (!this.threeRenderer) {
        ctx.fillStyle = '#111111';
        ctx.fillRect(boundLeft, boundTop, viewWidth, viewHeight);
      } else {
        // Clear the 2D dimming overlay inside the active FOV cone to reveal bright 3D scene
        ctx.clearRect(boundLeft, boundTop, viewWidth, viewHeight);
      }
      
      if (!this.threeRenderer) {
        // Draw revealed grid
        ctx.strokeStyle = '#1a1a20';
        ctx.lineWidth = 1;
        for (let x = startX; x <= endX; x += gridSpacing) {
          ctx.beginPath(); ctx.moveTo(x, startY); ctx.lineTo(x, endY); ctx.stroke();
        }
        for (let y = startY; y <= endY; y += gridSpacing) {
          ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
        }
        
        // Draw revealed walls
        for (const wall of this.walls) {
          if (wall.isDoor || wall.isBrokenDoor) {
            ctx.strokeStyle = '#8b4513'; // Brown
            ctx.lineWidth = 4;
          } else if (wall.isWindow) {
            ctx.strokeStyle = '#add8e6'; // Light blue for revealed window
            ctx.lineWidth = 2;
          } else {
            ctx.strokeStyle = '#ffffff'; // White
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
      }

      if (!this.threeRenderer) {
        // Draw revealed debris & cabinets inside active FOV
        for (const cab of this.largeCabinets) {
          cab.draw(ctx, false);
        }
        for (const cab of this.smallCabinets) {
          cab.draw(ctx, false);
        }
        for (const debris of this.debrisList) {
          debris.draw(ctx, false);
        }
        for (const casing of this.casings) {
          casing.draw(ctx);
        }
        for (const mag of this.magazines) {
          mag.draw(ctx);
        }
      }

      
      ctx.restore();
    }
    
    // Draw bullets
    if (!this.threeRenderer) {
      for (const bullet of this.bullets) {
        ctx.save();
        ctx.translate(bullet.pos.x, bullet.pos.y);
        ctx.rotate(Math.atan2(bullet.dir.y, bullet.dir.x) + Math.PI / 2);
        
        const bulletScale = 0.15; // Scale down the 64x64 SVG for realistic sizing
        ctx.drawImage(this.bulletImage, -32 * bulletScale, -32 * bulletScale, 64 * bulletScale, 64 * bulletScale);
        
        ctx.restore();
      }
    }
    
    // Draw gun silhouette
    ctx.save();
    
    const playerAngle = this.player.playerAngle;
    
    // The pivot point of the gun relative to the player
    const p = this.player.adsProgress;
    const gunPivotOffsetX = 0 * (1 - p) + 8 * p; // Center of the player circle
    const gunPivotOffsetY = 8.5 * (1 - p) + 0 * p; // right shoulder
    
    const cosA = Math.cos(playerAngle);
    const sinA = Math.sin(playerAngle);
    
    // Rotate offset to world space
    const gunWorldX = this.player.pos.x + gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const gunWorldY = this.player.pos.y + gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;
    
    const gunLength = 18;
    const gunAngle = this.player.gunAngle;
    
    const recoilKickBack = this.visualRecoil * 5; // 5 pixels kickback
    const totalPushBack = this.player.gunPushBack + recoilKickBack;
    const recoiledGunWorldX = gunWorldX + Math.cos(gunAngle) * -totalPushBack;
    const recoiledGunWorldY = gunWorldY + Math.sin(gunAngle) * -totalPushBack;
    
    ctx.translate(recoiledGunWorldX, recoiledGunWorldY);
    ctx.rotate(gunAngle);
    
    // Draw gun centered at its pivot (grip), made more compact (shorter)
    const scale = 0.045; // Increased scale to make the gun "wider" (thicker vertically)
    const lengthScale = 0.5; // Decreased length scale to make it even shorter
    const imgW = 1200 * scale * lengthScale;
    const imgH = 800 * scale;
    
    if (!this.threeRenderer) {
      // Draw left hand under the gun (forward on the handguard)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      const offHandY = -1 * (1 - p) + 0 * p;
      ctx.arc(16, offHandY, 2.5, 0, Math.PI * 2); // Reduced radius from 3.5 to 2.5 to make it smaller
      ctx.fill();
      
      // Draw right hand at the grip
      ctx.beginPath();
      ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      
      // Set offset so the back of the model (x=20 in SVG) is at the pivot
      ctx.drawImage(this.m4Image, -20 * scale * lengthScale, -420 * scale, imgW, imgH);
    }
    
    ctx.restore();
    
    if (!this.threeRenderer) {
      // Draw player
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(this.player.pos.x, this.player.pos.y, this.player.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    
    const gunTipX = recoiledGunWorldX + Math.cos(gunAngle) * gunLength;
    const gunTipY = recoiledGunWorldY + Math.sin(gunAngle) * gunLength;

    if (this.showAccuracyCone) {
      // Draw cone of accuracy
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
      
      // Cone of accuracy is centered on baseGunAngle (where you're aiming)
      const baseGunAngle = this.player.baseGunAngle;
      const coneOriginX = recoiledGunWorldX;
      const coneOriginY = recoiledGunWorldY;
      
      ctx.translate(coneOriginX, coneOriginY);
      ctx.rotate(baseGunAngle);
      
      const accuracyAngle = this.getAccuracyAngle();
      
      // Map accuracy angle to cone length (wider angle = shorter cone)
      const minAngle = Math.PI / 72; // Most accurate
      const maxAngle = Math.PI / 12; // Least accurate
      const minLength = 200;
      const maxLength = 600;
      
      // Normalize angle between 0 and 1
      const normalizedAngle = Math.max(0, Math.min(1, (accuracyAngle - minAngle) / (maxAngle - minAngle)));
      // Invert so larger angle = smaller length
      const coneLength = maxLength - normalizedAngle * (maxLength - minLength);
      
      // Create gradient fading out
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, coneLength);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.15)'); // visible at tip
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');    // transparent at end
      
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneLength, -accuracyAngle, accuracyAngle);
      ctx.closePath();
      ctx.fill();
      
      ctx.restore();
    }
    
    // --- Muzzle Flash ---
    if (this.muzzleFlashTimer > 0 && !this.threeRenderer) {
      ctx.save();
      const flashIntensity = Math.max(0, this.muzzleFlashTimer / 0.05);
      
      // Clip to player FOV visibility polygon & 160-degree cone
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
      const angle = Math.atan2(this.player.dir.y, this.player.dir.x);
      const fovHalfAngle = 80 * Math.PI / 180;
      ctx.arc(eyePos.x, eyePos.y, 3000, angle - fovHalfAngle, angle + fovHalfAngle);
      ctx.closePath();
      ctx.clip();
      
      const flashPoly = Raycaster.getVisibilityPolygon(new Vector2(gunTipX, gunTipY), this.walls);
      
      if (flashPoly.length > 0) {
        ctx.beginPath();
        ctx.moveTo(flashPoly[0].x, flashPoly[0].y);
        for (let i = 1; i < flashPoly.length; i++) {
          ctx.lineTo(flashPoly[i].x, flashPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      // Lighting effect
      const lightRadius = 600;
      const gradient = ctx.createRadialGradient(gunTipX, gunTipY, 0, gunTipX, gunTipY, lightRadius);
      gradient.addColorStop(0, `rgba(255, 220, 150, ${0.4 * flashIntensity})`);
      gradient.addColorStop(1, 'rgba(255, 200, 100, 0)');
      
      ctx.fillStyle = gradient;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillRect(gunTipX - lightRadius, gunTipY - lightRadius, lightRadius * 2, lightRadius * 2);
      
      ctx.restore(); // Restore from light clip
    }
    
    ctx.restore();
  }
}
