export interface WeaponViewConfig {
  size: [number, number];
  padding: number;
  /** Mirror the baked sprite horizontally (vertical axis flip). */
  flipX?: boolean;
  /** Override orthographic camera position (unit direction, scaled at bake time). */
  cameraPosition?: [number, number, number];
  /** Override camera up vector. */
  cameraUp?: [number, number, number];
  /** Values > 1 tighten the orthographic frustum so the model appears larger. */
  zoom?: number;
  /** Optional Y-axis rotation override for this view (radians). */
  modelRotation?: number;
}

/** Hand and body pivot positions for combat and low-ready poses. */
export interface WeaponGripConfig {
  /** Trigger hand in gun-pivot local space. */
  mainHand: [number, number];
  /** Support hand at hip fire (adsProgress = 0). */
  offHandHip: [number, number];
  /** Support hand at full ADS (adsProgress = 1). */
  offHandADS: [number, number];
  /** Gun pivot offset from body at hip fire [forward, left]. */
  pivotHip: [number, number];
  /** Gun pivot offset from body at full ADS. */
  pivotADS: [number, number];
  /** Low-ready main hand in body-local space [forward, left]. */
  restMainHand: [number, number];
  /** Low-ready off hand in body-local space. */
  restOffHand: [number, number];
  /** Distance along barrel from main hand to gun pivot in rest pose. */
  restGripLocal: number;
}

export interface WeaponRenderConfig {
  /** Draw offset in source-pixel space (above/in-hand sprite). */
  abovePivot: [number, number];
  scale: number;
  lengthScale: number;
  /** Scales sprite height (barrel-axis thickness) independently of length. Defaults to 1. */
  thicknessScale?: number;
  /** World-space distance from pivot to muzzle tip. */
  gunLength: number;
  /** side sprite height / width ratio for dropped guns and HUD. */
  sideAspect: number;
  /** Native width/height of the above (in-hand) sprite source. */
  sourceWidth: number;
  sourceHeight: number;
}

export type FireMode = 'semi' | 'auto';

export interface WeaponStats {
  magSize: number;
  reserve: number;
  /** Minimum seconds between shots (trigger reset / cyclic rate). */
  fireRate: number;
  reloadDuration: number;
  /** Semi-auto requires a full trigger release between shots; auto fires while held. */
  fireMode: FireMode;
  /** Damage dealt to enemies per hit. */
  damage: number;
  /** Bullet travel speed in world pixels per second. */
  bulletSpeed: number;
  /** Knockback force applied on enemy hit. */
  knockback: number;
  /** Radius within which enemies are alerted to a gunshot. */
  alertRadius: number;
  /** Visual and accuracy recoil multiplier (1.0 = rifle baseline). */
  recoil: number;
  /** Multiplier applied to base aim spread (higher = less accurate). */
  accuracySpread: number;
}

export interface WeaponConfig {
  id: WeaponId;
  displayName: string;
  /** GLTF path relative to the weapon JSON file's directory (omit for SVG-only weapons). */
  model?: string;
  /** Optional Y-axis rotation in radians applied before baking. */
  modelRotation?: number;
  views?: {
    above: WeaponViewConfig;
    side: WeaponViewConfig;
  };
  render: WeaponRenderConfig;
  grip?: WeaponGripConfig;
  stats: WeaponStats;
  hudSlot: 1 | 2;
}

export interface LoadedWeapon {
  config: WeaponConfig;
  aboveImage: HTMLImageElement;
  sideImage: HTMLImageElement;
}

export type WeaponId = 'assault_rifle' | 'pistol';
