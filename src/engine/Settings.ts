export interface GameSettings {
  volume: number;
  muted: boolean;
  cameraShake: boolean;
  reducedFlashes: boolean;
  dynamicReticle: boolean;
}

const KEY = 'tac-force.settings.v1';

export function defaultSettings(): GameSettings {
  const reduced = typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  return { volume: 100, muted: false, cameraShake: !reduced, reducedFlashes: reduced, dynamicReticle: true };
}

export function loadSettings(): GameSettings {
  const defaults = defaultSettings();
  try {
    const data = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (!data || typeof data !== 'object') return defaults;
    return {
      volume: Number.isFinite(data.volume) ? Math.round(Math.max(0, Math.min(100, data.volume))) : defaults.volume,
      muted: typeof data.muted === 'boolean' ? data.muted : defaults.muted,
      cameraShake: typeof data.cameraShake === 'boolean' ? data.cameraShake : defaults.cameraShake,
      dynamicReticle: typeof data.dynamicReticle === 'boolean' ? data.dynamicReticle : defaults.dynamicReticle,
      reducedFlashes: typeof data.reducedFlashes === 'boolean' ? data.reducedFlashes : defaults.reducedFlashes,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
