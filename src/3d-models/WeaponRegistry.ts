import m4Config from './m4.json';
import glock17Config from './glock17.json';
import type { LoadedWeapon, WeaponConfig, WeaponId } from './types';

// Runtime sprites (Vite-bundled). GLTF sources live under ./glock_17/ etc.
import m4AboveUrl from '../assets/m4_above.svg';
import m4SideUrl from '../assets/m4.svg';
import glock17AboveUrl from '../assets/glock17_above.png';
import glock17SideUrl from '../assets/glock17_side.png';

const CONFIGS: Record<WeaponId, WeaponConfig> = {
  m4: m4Config as WeaponConfig,
  glock17: glock17Config as WeaponConfig,
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load weapon image: ${src}`));
    img.src = src;
  });
}

const IMAGE_SOURCES: Record<WeaponId, { above: string; side: string }> = {
  m4: { above: m4AboveUrl, side: m4SideUrl },
  glock17: { above: glock17AboveUrl, side: glock17SideUrl },
};

class WeaponRegistryImpl {
  private weapons = new Map<WeaponId, LoadedWeapon>();
  private ready: Promise<void>;

  constructor() {
    this.ready = this.loadAll();
  }

  private async loadAll(): Promise<void> {
    const ids = Object.keys(CONFIGS) as WeaponId[];
    await Promise.all(
      ids.map(async (id) => {
        const config = CONFIGS[id];
        const sources = IMAGE_SOURCES[id];
        const [aboveImage, sideImage] = await Promise.all([
          loadImage(sources.above),
          loadImage(sources.side),
        ]);
        this.weapons.set(id, { config, aboveImage, sideImage });
      })
    );
  }

  async whenReady(): Promise<void> {
    await this.ready;
  }

  get(id: WeaponId): LoadedWeapon {
    const weapon = this.weapons.get(id);
    if (!weapon) throw new Error(`Unknown weapon: ${id}`);
    return weapon;
  }

  getByHudSlot(slot: 1 | 2): LoadedWeapon {
    for (const weapon of this.weapons.values()) {
      if (weapon.config.hudSlot === slot) return weapon;
    }
    throw new Error(`No weapon for HUD slot ${slot}`);
  }

  getAll(): LoadedWeapon[] {
    return [...this.weapons.values()];
  }
}

export const weaponRegistry = new WeaponRegistryImpl();

export type { LoadedWeapon, WeaponId } from './types';

export function getWeaponIdForSlot(slot: 1 | 2): WeaponId {
  return slot === 1 ? 'm4' : 'glock17';
}
