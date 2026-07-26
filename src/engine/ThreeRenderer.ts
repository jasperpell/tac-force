import * as THREE from 'three';
import type { LineSegment } from './Raycaster';
import type { SmallCabinet } from '../entities/SmallCabinet';
import type { LargeCabinet } from '../entities/LargeCabinet';
import type { Debris } from '../entities/Debris';
import type { Casing } from '../entities/Casing';
import type { MagazineDrop } from '../entities/MagazineDrop';
import type { Player } from '../entities/Player';
import type { Bullet } from '../entities/Bullet';

function generateNoiseTexture(size: number, intensity: number = 255): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const val = Math.floor(Math.random() * intensity);
    imgData.data[i] = val;
    imgData.data[i + 1] = val;
    imgData.data[i + 2] = val;
    imgData.data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export class ThreeRenderer {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  renderer: THREE.WebGLRenderer;
  
  ambientLight: THREE.AmbientLight;
  lightGroup: THREE.Group = new THREE.Group();
  muzzleFlashLight: THREE.PointLight;
  
  raycaster: THREE.Raycaster = new THREE.Raycaster();
  groundPlane: THREE.Plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0); // Z=0 plane
  
  viewportWidth: number = window.innerWidth;
  viewportHeight: number = window.innerHeight;

  // Phase 1 3D Environment visuals
  groundMesh: THREE.Mesh;
  gridHelper: THREE.GridHelper;

  // Phase 2 3D Walls
  wallMaterial: THREE.MeshStandardMaterial;
  windowMaterial: THREE.MeshStandardMaterial;
  doorMaterial: THREE.MeshStandardMaterial;
  wallMeshes: THREE.Group = new THREE.Group();

  // Phase 3 3D Objects
  cabinetMaterial: THREE.MeshStandardMaterial;
  handleMaterial: THREE.MeshStandardMaterial;
  cabinetMeshes: THREE.Group = new THREE.Group();

  casingInstancedMesh: THREE.InstancedMesh;
  magazineInstancedMesh: THREE.InstancedMesh;
  stoneDebrisInstancedMesh: THREE.InstancedMesh;
  glassDebrisInstancedMesh: THREE.InstancedMesh;
  doorDebrisInstancedMesh: THREE.InstancedMesh;
  
  dummyMatrix = new THREE.Matrix4();
  dummyObj = new THREE.Object3D();

  // Phase 4 3D Player and Weapons
  playerGroup: THREE.Group = new THREE.Group();
  playerBody: THREE.Mesh;
  gunPivotGroup: THREE.Group = new THREE.Group();
  gunMesh: THREE.Group = new THREE.Group();
  leftHand: THREE.Mesh;
  rightHand: THREE.Mesh;
  bulletInstancedMesh: THREE.InstancedMesh;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    
    // Scene setup
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0a0c); // Matching tactical dark background
    
    // Orthographic Camera looking straight down at Z=0 plane
    // +X = Right, +Y = Down (matches Canvas 2D screen coordinates)
    const aspect = this.viewportWidth / this.viewportHeight;
    const initialSize = 400;
    this.camera = new THREE.OrthographicCamera(
      -initialSize * aspect,
      initialSize * aspect,
      -initialSize, // Top is negative to align +Y pointing down on screen
      initialSize,  // Bottom is positive
      1,
      3000
    );
    
    // Camera positioned high above Z=0 looking straight down at Z=0
    this.camera.position.set(0, 0, 1000);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    
    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Ambient light
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.85); // Boosted ambient light for bright office
    this.scene.add(this.ambientLight);

    // Ceiling Lights Grid (3x3 grid of shadow-casting point lights)
    // We attach them to lightGroup which will snap to grid positions as the camera moves
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        const pLight = new THREE.PointLight(0xffffff, 200, 1200); // 200 Candelas for physical lighting
        pLight.position.set(x * 600, y * 600, 350); // Moved higher up to cast softer, wider shadows
        pLight.castShadow = true;
        pLight.shadow.mapSize.width = 1024;
        pLight.shadow.mapSize.height = 1024;
        pLight.shadow.bias = -0.001;
        
        // Soften the shadows so they feel more like diffuse office lights
        pLight.shadow.radius = 4;
        
        this.lightGroup.add(pLight);
      }
    }
    this.scene.add(this.lightGroup);

    // Ground Plane Mesh (Z = 0)
    const floorBumpMap = generateNoiseTexture(512, 150);
    floorBumpMap.repeat.set(20, 20); // Tile the noise

    const groundGeo = new THREE.PlaneGeometry(4000, 4000);
    const groundMat = new THREE.MeshPhysicalMaterial({
      color: 0x161922,
      roughness: 0.15, // Glossy polished concrete
      metalness: 0.3,
      bumpMap: floorBumpMap,
      bumpScale: 0.05,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.position.set(2000, 2000, 0);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    // Tactical 3D Grid Overlay on Ground
    this.gridHelper = new THREE.GridHelper(4000, 100, 0x2a3040, 0x1c2230);
    this.gridHelper.rotation.x = Math.PI / 2; // Rotate flat onto XY plane
    this.gridHelper.position.set(2000, 2000, 0.1);
    this.scene.add(this.gridHelper);

    // Setup materials for Phase 2 walls
    const wallBumpMap = generateNoiseTexture(256, 80);
    this.wallMaterial = new THREE.MeshPhysicalMaterial({ 
      color: 0x444855, 
      roughness: 0.7,
      bumpMap: wallBumpMap,
      bumpScale: 0.02,
    });
    this.windowMaterial = new THREE.MeshPhysicalMaterial({ 
      color: 0x88ccff, 
      emissive: 0x113355,
      transparent: true, 
      opacity: 0.65, 
      roughness: 0.1, 
      metalness: 0.8,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1
    });
    this.doorMaterial = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
    this.scene.add(this.wallMeshes);

    // Setup materials & meshes for Phase 3
    const metalBumpMap = generateNoiseTexture(256, 50);
    this.cabinetMaterial = new THREE.MeshPhysicalMaterial({ 
      color: 0xD3CDBB, 
      roughness: 0.3, 
      metalness: 0.6,
      bumpMap: metalBumpMap,
      bumpScale: 0.01,
      clearcoat: 0.4,
    });
    this.handleMaterial = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.4, metalness: 0.6 });
    this.scene.add(this.cabinetMeshes);

    const casingGeo = new THREE.CylinderGeometry(0.5, 0.5, 3, 6);
    // Cylinder is along Y axis by default. Leave it so it looks like a casing.
    const casingMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.2, metalness: 0.8 });
    this.casingInstancedMesh = new THREE.InstancedMesh(casingGeo, casingMat, 100);
    this.casingInstancedMesh.castShadow = true;
    this.casingInstancedMesh.receiveShadow = true;
    this.casingInstancedMesh.frustumCulled = false;
    this.scene.add(this.casingInstancedMesh);

    const magGeo = new THREE.BoxGeometry(10, 15, 3);
    const magMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9, metalness: 0.1 });
    this.magazineInstancedMesh = new THREE.InstancedMesh(magGeo, magMat, 20);
    this.magazineInstancedMesh.castShadow = true;
    this.magazineInstancedMesh.receiveShadow = true;
    this.magazineInstancedMesh.frustumCulled = false;
    this.scene.add(this.magazineInstancedMesh);

    const stoneGeo = new THREE.TetrahedronGeometry(1, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
    this.stoneDebrisInstancedMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, 300);
    this.stoneDebrisInstancedMesh.castShadow = true;
    this.stoneDebrisInstancedMesh.receiveShadow = true;
    this.stoneDebrisInstancedMesh.frustumCulled = false;
    this.scene.add(this.stoneDebrisInstancedMesh);

    const glassGeo = new THREE.BoxGeometry(1, 1, 1);
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xadd8e6, transparent: true, opacity: 0.6, roughness: 0.1, metalness: 0.3 });
    this.glassDebrisInstancedMesh = new THREE.InstancedMesh(glassGeo, glassMat, 300);
    this.glassDebrisInstancedMesh.castShadow = true;
    this.glassDebrisInstancedMesh.receiveShadow = true;
    this.glassDebrisInstancedMesh.frustumCulled = false;
    this.scene.add(this.glassDebrisInstancedMesh);

    const doorDebrisGeo = new THREE.BoxGeometry(1, 1, 1);
    this.doorDebrisInstancedMesh = new THREE.InstancedMesh(doorDebrisGeo, this.doorMaterial, 100);
    this.doorDebrisInstancedMesh.castShadow = true;
    this.doorDebrisInstancedMesh.receiveShadow = true;
    this.doorDebrisInstancedMesh.frustumCulled = false;
    this.scene.add(this.doorDebrisInstancedMesh);

    // --- Phase 4 Init ---
    const playerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }); // White body
    // Player body (circle in 2D is radius 10)
    // We'll use a cylinder radius 10, height 20, offset by Z=10 so it rests on floor.
    this.playerBody = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 20, 16), playerMat);
    this.playerBody.rotation.x = Math.PI / 2; // Rotate so cylinder stands vertically in Z-up world
    this.playerBody.position.z = 10;
    this.playerBody.castShadow = true;
    this.playerGroup.add(this.playerBody);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }); // White hands
    this.leftHand = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), skinMat);
    this.leftHand.castShadow = true;
    this.rightHand = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), skinMat);
    this.rightHand.castShadow = true;

    // Construct Low-poly M4
    const gunDarkMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8, metalness: 0.2 });
    const gunMetalMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.5, metalness: 0.6 });

    // Receiver (main body)
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 4), gunDarkMat);
    receiver.position.set(5, 0, 0); // offset so pivot is roughly at back/grip
    receiver.castShadow = true;
    this.gunMesh.add(receiver);

    // Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 12, 8), gunMetalMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(16, 0.5, 0);
    barrel.castShadow = true;
    this.gunMesh.add(barrel);

    // Handguard
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(7, 2.5, 3.5), gunDarkMat);
    handguard.position.set(13, 0, 0);
    handguard.castShadow = true;
    this.gunMesh.add(handguard);

    // Stock
    const stock = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 3), gunDarkMat);
    stock.position.set(-3, -0.5, 0);
    stock.castShadow = true;
    this.gunMesh.add(stock);

    // Magazine
    const mag = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 5), gunDarkMat);
    mag.position.set(8, -1, -2);
    mag.castShadow = true;
    this.gunMesh.add(mag);

    // Put gun at Z=12 (chest/shoulder height)
    this.gunMesh.position.z = 12;

    this.gunPivotGroup.add(this.gunMesh);
    this.gunPivotGroup.add(this.leftHand);
    this.gunPivotGroup.add(this.rightHand);
    this.playerGroup.add(this.gunPivotGroup);

    this.scene.add(this.playerGroup);

    // Bullets (Tracers)
    const tracerGeo = new THREE.CylinderGeometry(0.3, 0.3, 20, 4); // Thin, long
    tracerGeo.rotateZ(Math.PI / 2); // Align along X axis
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 }); // Unlit glowing orange
    this.bulletInstancedMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, 100);
    this.bulletInstancedMesh.frustumCulled = false;
    this.scene.add(this.bulletInstancedMesh);

    // Muzzle Flash
    this.muzzleFlashLight = new THREE.PointLight(0xffaa00, 0, 800);
    this.muzzleFlashLight.position.set(18, 0, 0); // At tip of barrel
    this.muzzleFlashLight.castShadow = true;
    this.muzzleFlashLight.shadow.mapSize.width = 512;
    this.muzzleFlashLight.shadow.mapSize.height = 512;
    this.gunMesh.add(this.muzzleFlashLight);

    this.resize(this.viewportWidth, this.viewportHeight, 3);
  }

  resize(width: number, height: number, zoomScale: number = 1) {
    this.viewportWidth = width;
    this.viewportHeight = height;
    
    // Scale frustum size so 3D units match 2D pixel coordinates 1:1
    const halfW = (width / 2) / zoomScale;
    const halfH = (height / 2) / zoomScale;
    
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = -halfH;   // Top is negative so +Y goes down on screen
    this.camera.bottom = halfH; // Bottom is positive
    
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  updateCamera(targetX: number, targetY: number, zoomScale: number = 1) {
    this.camera.position.x = targetX;
    this.camera.position.y = targetY;
    this.camera.lookAt(targetX, targetY, 0);
    
    // Move directional light alongside camera target
    // Snap lightGroup to nearest 600x600 grid to create illusion of infinite ceiling lights
    const gridX = Math.round(targetX / 600) * 600;
    const gridY = Math.round(targetY / 600) * 600;
    this.lightGroup.position.set(gridX, gridY, 0);

    this.resize(this.viewportWidth, this.viewportHeight, zoomScale);
  }

  private unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

  updateWalls(walls: LineSegment[]) {
    const wallHeight = 40;
    
    // Large cabinets and small cabinets will be handled as 3D objects in Phase 3
    const activeWalls = walls.filter(w => !w.isLargeCabinet);
    
    // Ensure we have enough meshes in the pool
    while (this.wallMeshes.children.length < activeWalls.length) {
      const mesh = new THREE.Mesh(this.unitBoxGeo, this.wallMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.wallMeshes.add(mesh);
    }
    
    // Hide extra meshes if we have too many
    for (let i = activeWalls.length; i < this.wallMeshes.children.length; i++) {
      this.wallMeshes.children[i].visible = false;
    }

    for (let i = 0; i < activeWalls.length; i++) {
      const wall = activeWalls[i];
      const mesh = this.wallMeshes.children[i] as THREE.Mesh;
      mesh.visible = true;
      
      const dx = wall.p2.x - wall.p1.x;
      const dy = wall.p2.y - wall.p1.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length === 0) {
        mesh.visible = false;
        continue;
      }

      const cx = (wall.p1.x + wall.p2.x) / 2;
      const cy = (wall.p1.y + wall.p2.y) / 2;
      const angle = Math.atan2(dy, dx);

      let thickness = 4;
      let material = this.wallMaterial;

      if (wall.isWindow) {
        material = this.windowMaterial;
        thickness = 2;
      } else if (wall.isDoor || wall.isBrokenDoor) {
        material = this.doorMaterial;
        thickness = 3;
      }

      mesh.material = material;
      mesh.position.set(cx, cy, wallHeight / 2);
      mesh.rotation.z = angle;
      mesh.scale.set(length, thickness, wallHeight);
    }
  }

  /**
   * Screen mouse coordinates unprojection to 3D world position on plane Z=0
   */
  screenToWorld(screenX: number, screenY: number): THREE.Vector3 {
    const ndc = new THREE.Vector2(
      (screenX / this.viewportWidth) * 2 - 1,
      -(screenY / this.viewportHeight) * 2 + 1
    );
    
    this.raycaster.setFromCamera(ndc, this.camera);
    const target = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.groundPlane, target);
    return target;
  }
  updateCabinets(smallCabinets: SmallCabinet[], largeCabinets: LargeCabinet[]) {
    const totalCabinets = smallCabinets.length + largeCabinets.length;
    
    // Pool cabinet meshes
    while (this.cabinetMeshes.children.length < totalCabinets) {
      const cabGroup = new THREE.Group();
      
      const body = new THREE.Mesh(this.unitBoxGeo, this.cabinetMaterial);
      body.castShadow = true;
      body.receiveShadow = true;
      body.name = "body";
      cabGroup.add(body);
      
      // Handles
      const handleGeo = new THREE.BoxGeometry(4, 1.5, 1);
      const handleMesh = new THREE.Mesh(handleGeo, this.handleMaterial);
      handleMesh.castShadow = true;
      handleMesh.name = "handle1";
      cabGroup.add(handleMesh);
      
      const handleMesh2 = new THREE.Mesh(handleGeo, this.handleMaterial);
      handleMesh2.castShadow = true;
      handleMesh2.name = "handle2";
      cabGroup.add(handleMesh2);
      
      this.cabinetMeshes.add(cabGroup);
    }
    
    // Hide extra
    for (let i = totalCabinets; i < this.cabinetMeshes.children.length; i++) {
      this.cabinetMeshes.children[i].visible = false;
    }
    
    const height = 30; // slightly shorter than walls
    
    const updateCab = (cab: SmallCabinet | LargeCabinet, index: number) => {
      const group = this.cabinetMeshes.children[index] as THREE.Group;
      group.visible = true;
      
      group.position.set(cab.pos.x, cab.pos.y, height / 2);
      
      const body = group.getObjectByName("body") as THREE.Mesh;
      body.scale.set(cab.w, cab.h, height);
      
      const handle1 = group.getObjectByName("handle1") as THREE.Mesh;
      const handle2 = group.getObjectByName("handle2") as THREE.Mesh;
      
      // Reset handle visibility and rotation
      handle1.visible = true;
      handle2.visible = false;
      handle1.rotation.set(0, 0, 0);
      handle2.rotation.set(0, 0, 0);
      
      const hZ = 5; // offset towards top
      
      // side: 0=bottom, 1=left, 2=top, 3=right
      // Front faces AWAY from the wall
      if (cab.wallSide === 0) { // Bottom edge (facing south)
        if (cab.w > cab.h) {
          handle1.position.set(-cab.w / 4, cab.h / 2 + 0.75, hZ);
          handle2.position.set(cab.w / 4, cab.h / 2 + 0.75, hZ);
          handle2.visible = true;
        } else {
          handle1.position.set(0, cab.h / 2 + 0.75, hZ);
        }
      } else if (cab.wallSide === 1) { // Left edge (facing west)
        handle1.rotation.z = Math.PI / 2;
        handle2.rotation.z = Math.PI / 2;
        if (cab.h > cab.w) {
          handle1.position.set(-cab.w / 2 - 0.75, -cab.h / 4, hZ);
          handle2.position.set(-cab.w / 2 - 0.75, cab.h / 4, hZ);
          handle2.visible = true;
        } else {
          handle1.position.set(-cab.w / 2 - 0.75, 0, hZ);
        }
      } else if (cab.wallSide === 2) { // Top edge (facing north)
        if (cab.w > cab.h) {
          handle1.position.set(-cab.w / 4, -cab.h / 2 - 0.75, hZ);
          handle2.position.set(cab.w / 4, -cab.h / 2 - 0.75, hZ);
          handle2.visible = true;
        } else {
          handle1.position.set(0, -cab.h / 2 - 0.75, hZ);
        }
      } else if (cab.wallSide === 3) { // Right edge (facing east)
        handle1.rotation.z = Math.PI / 2;
        handle2.rotation.z = Math.PI / 2;
        if (cab.h > cab.w) {
          handle1.position.set(cab.w / 2 + 0.75, -cab.h / 4, hZ);
          handle2.position.set(cab.w / 2 + 0.75, cab.h / 4, hZ);
          handle2.visible = true;
        } else {
          handle1.position.set(cab.w / 2 + 0.75, 0, hZ);
        }
      }

      // Apply 3D tipping physics!
      group.rotation.set(0, 0, 0); // Reset
      if (cab.pitch > 0) {
        if (cab.wallSide === 0) group.rotation.x = -cab.pitch;
        else if (cab.wallSide === 1) group.rotation.y = -cab.pitch;
        else if (cab.wallSide === 2) group.rotation.x = cab.pitch;
        else if (cab.wallSide === 3) group.rotation.y = cab.pitch;
        
        // Slightly elevate it so it doesn't clip as much into the floor while tumbling
        group.position.z = height / 2 + Math.sin(cab.pitch) * 10;
      }
    };
    
    let meshIdx = 0;
    for (const cab of smallCabinets) updateCab(cab, meshIdx++);
    for (const cab of largeCabinets) updateCab(cab, meshIdx++);
  }

  updateParticles(debris: Debris[], casings: Casing[], magazines: MagazineDrop[]) {
    // Casings
    this.casingInstancedMesh.count = casings.length;
    for (let i = 0; i < casings.length; i++) {
      const c = casings[i];
      this.dummyObj.position.set(c.pos.x, c.pos.y, c.z);
      this.dummyObj.scale.set(1, 1, 1); // Reset scale to prevent leakage from debris!
      
      // Tumble in true 3D
      this.dummyObj.rotation.set(c.rotationX, c.rotationY, c.rotationZ);
      this.dummyObj.updateMatrix();
      this.casingInstancedMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.casingInstancedMesh.instanceMatrix.needsUpdate = true;

    // Magazines
    this.magazineInstancedMesh.count = magazines.length;
    for (let i = 0; i < magazines.length; i++) {
      const m = magazines[i];
      this.dummyObj.position.set(m.pos.x, m.pos.y, m.z);
      this.dummyObj.scale.set(1, 1, 1); // Reset scale
      this.dummyObj.rotation.set(m.rotationX, m.rotationY, m.rotationZ);
      this.dummyObj.updateMatrix();
      this.magazineInstancedMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.magazineInstancedMesh.instanceMatrix.needsUpdate = true;

    // Debris
    let stoneIdx = 0;
    let glassIdx = 0;
    let doorIdx = 0;
    
    for (let i = 0; i < debris.length; i++) {
      const d = debris[i];
      
      this.dummyObj.position.set(d.pos.x, d.pos.y, d.z);
      
      if (d.isDoorDebris) {
        // Door chunks are long thin boxes. d.size is half-length.
        this.dummyObj.scale.set(d.size * 2, 3, 10);
        this.dummyObj.rotation.set(d.rotationX, d.rotationY, d.rotationZ);
        this.dummyObj.updateMatrix();
        if (doorIdx < 100) this.doorDebrisInstancedMesh.setMatrixAt(doorIdx++, this.dummyObj.matrix);
      } else if (d.color === '#add8e6') {
        // Glass shards (squashed irregularly)
        const sx = d.size * (0.6 + Math.abs(Math.sin(d.rotationZ * 11)) * 0.8);
        const sy = d.size * (0.6 + Math.abs(Math.cos(d.rotationZ * 7)) * 0.8);
        this.dummyObj.scale.set(sx, sy, 1);
        this.dummyObj.rotation.set(d.rotationX, d.rotationY, d.rotationZ);
        this.dummyObj.updateMatrix();
        if (glassIdx < 300) this.glassDebrisInstancedMesh.setMatrixAt(glassIdx++, this.dummyObj.matrix);
      } else {
        // Generic debris (wood, stone)
        this.dummyObj.scale.set(d.size * 1.5, d.size * 1.5, d.size * 1.5);
        this.dummyObj.rotation.set(d.rotationX, d.rotationY, d.rotationZ);
        this.dummyObj.updateMatrix();
        if (stoneIdx < 300) this.stoneDebrisInstancedMesh.setMatrixAt(stoneIdx++, this.dummyObj.matrix);
      }
    }
    
    this.doorDebrisInstancedMesh.count = doorIdx;
    this.doorDebrisInstancedMesh.instanceMatrix.needsUpdate = true;
    
    this.glassDebrisInstancedMesh.count = glassIdx;
    this.glassDebrisInstancedMesh.instanceMatrix.needsUpdate = true;
    
    this.stoneDebrisInstancedMesh.count = stoneIdx;
    this.stoneDebrisInstancedMesh.instanceMatrix.needsUpdate = true;
  }
  updatePlayer(player: Player, visualRecoil: number, muzzleFlashIntensity: number) {
    this.playerGroup.position.set(player.pos.x, player.pos.y, 0);
    
    // Position pivot exactly at shoulder
    const p = player.adsProgress;
    const gunPivotOffsetX = 0 * (1 - p) + 8 * p;
    const gunPivotOffsetY = 8.5 * (1 - p) + 0 * p;
    
    const cosA = Math.cos(player.playerAngle);
    const sinA = Math.sin(player.playerAngle);
    
    const pivotX = gunPivotOffsetX * cosA - gunPivotOffsetY * sinA;
    const pivotY = gunPivotOffsetX * sinA + gunPivotOffsetY * cosA;
    
    this.gunPivotGroup.position.set(pivotX, pivotY, 0);
    this.gunPivotGroup.rotation.z = player.gunAngle;
    
    const recoilKickBack = visualRecoil * 5; // 5 pixels kickback
    const totalPushBack = player.gunPushBack + recoilKickBack;
    
    this.gunMesh.position.x = -totalPushBack;
    
    const offHandY = -1 * (1 - p) + 0 * p;
    this.leftHand.position.set(16 - totalPushBack, offHandY, 12);
    this.rightHand.position.set(6 - totalPushBack, 0, 12);

    this.muzzleFlashLight.intensity = muzzleFlashIntensity * 5000; // Boost intensity heavily for physical lighting
  }

  updateBullets(bullets: Bullet[]) {
    const activeBullets = bullets.filter(b => b.active);
    this.bulletInstancedMesh.count = activeBullets.length;
    for (let i = 0; i < activeBullets.length; i++) {
      const b = activeBullets[i];
      // Place bullet at its pos, Z=12 (gun height)
      this.dummyObj.position.set(b.pos.x, b.pos.y, 12);
      const angle = Math.atan2(b.dir.y, b.dir.x);
      this.dummyObj.rotation.set(0, 0, angle);
      this.dummyObj.scale.set(1, 1, 1);
      this.dummyObj.updateMatrix();
      this.bulletInstancedMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.bulletInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
