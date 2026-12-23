import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, loadSettings, saveSettings } from '../Settings';

function browser(reduced = false) {
  const records = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  };
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }), localStorage });
  return localStorage;
}

afterEach(() => vi.unstubAllGlobals());

describe('Game settings', () => {
  it('uses the motion preference until an explicit setting is saved', () => {
    browser(true);
    expect(loadSettings()).toEqual({ volume: 100, muted: false, cameraShake: false, reducedFlashes: true, dynamicReticle: true });
    const chosen = { volume: 35, muted: true, cameraShake: true, reducedFlashes: false, dynamicReticle: false };
    expect(saveSettings(chosen)).toBe(true);
    expect(loadSettings()).toEqual(chosen);
  });

  it('keeps the chosen level through mute and unmute without changing the defaults', () => {
    browser();
    saveSettings({ ...defaultSettings(), volume: 41, muted: true });
    expect(loadSettings().volume).toBe(41);
    saveSettings({ ...loadSettings(), muted: false });
    expect(loadSettings().volume).toBe(41);
    expect(defaultSettings().volume).toBe(100);
  });

  it('recovers from invalid data and bounds numeric levels', () => {
    const storage = browser();
    const read = vi.spyOn(storage, 'getItem');
    read.mockReturnValue('unreadable');
    expect(loadSettings()).toEqual(defaultSettings());
    read.mockReturnValue('{"volume":170,"muted":"false","cameraShake":null,"reducedFlashes":true}');
    expect(loadSettings()).toEqual({ ...defaultSettings(), reducedFlashes: true });
    read.mockReturnValue('{"volume":-8}');
    expect(loadSettings().volume).toBe(0);
  });

  it('handles browsers that throw while accessing local storage', () => {
    vi.stubGlobal('window', {
      get localStorage() { throw new Error('Storage blocked'); },
    });
    expect(loadSettings()).toEqual(defaultSettings());
    expect(saveSettings(defaultSettings())).toBe(false);
  });
});
