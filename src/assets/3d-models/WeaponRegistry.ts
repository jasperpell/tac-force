import assaultRifleConfig from './assault_rifle/assault_rifle.json';
import pistolConfig from './pistol/pistol.json';
import type { LoadedWeapon, WeaponConfig, WeaponId } from './types';

// Runtime sprites (Vite-bundled).
import assaultRifleAboveUrl from '../assault_rifle_above.png';
import assaultRifleSideUrl from '../assault_rifle_side.png';
import pistolAboveUrl from '../pistol_above.png';
import pistolSideUrl from '../pistol_side.png';

const CONFIGS: Record<WeaponId, WeaponConfig> = {
  assault_rifle: assaultRifleConfig as WeaponConfig,
  pistol: pistolConfig as WeaponConfig,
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
  assault_rifle: { above: assaultRifleAboveUrl, side: assaultRifleSideUrl },
  pistol: { above: pistolAboveUrl, side: pistolSideUrl },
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
  return slot === 1 ? 'assault_rifle' : 'pistol';
}
