export interface WeaponViewConfig {
  size: [number, number];
  padding: number;
  /** Mirror the baked sprite horizontally (vertical axis flip). */
  flipX?: boolean;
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
  /** World-space distance from pivot to muzzle tip. */
  gunLength: number;
  /** side sprite height / width ratio for dropped guns and HUD. */
  sideAspect: number;
  /** Native width/height of the above (in-hand) sprite source. */
  sourceWidth: number;
  sourceHeight: number;
}

export interface WeaponStats {
  magSize: number;
  reserve: number;
  fireRate: number;
  reloadDuration: number;
}

export interface WeaponConfig {
  id: string;
  displayName: string;
  /** GLTF path relative to src/3d-models/ (omit for SVG-only weapons). */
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

export type WeaponId = 'm4' | 'glock17';
