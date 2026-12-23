import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIONS, actionFor, bindingKey, DEFAULT_KEYS, isMapShortcut, keyLabel,
  loadKeybindings, movementLabel, rebind, saveKeybindings,
} from '../Keybindings';
import { InputManager } from '../InputManager';
import { eventBus } from '../EventBus';

afterEach(() => {
  vi.unstubAllGlobals();
  eventBus.clear();
});

describe('Keyboard preferences', () => {
  it('maps printed letters, numbers, arrows and Space, leaving menu controls reserved', () => {
    expect(actionFor(DEFAULT_KEYS, 'W')).toBe('up');
    expect(bindingKey('É')).toBe('é');
    expect(bindingKey('7')).toBe('7');
    expect(keyLabel('ArrowDown')).toBe('↓');
    expect(keyLabel(' ')).toBe('Space');
    expect(movementLabel(DEFAULT_KEYS)).toBe('WASD');
    for (const key of ['Escape', 'Tab', 'Enter', 'Control', 'F1', 'constructor', '']) {
      expect(bindingKey(key)).toBeNull();
      expect(rebind(DEFAULT_KEYS, 'map', key)).toBe(DEFAULT_KEYS);
    }
  });

  it('exchanges occupied keys without losing any command or changing the defaults', () => {
    for (const action of ACTIONS) {
      for (const other of ACTIONS) {
        const next = rebind(DEFAULT_KEYS, action, DEFAULT_KEYS[other].toUpperCase());
        expect(next[action]).toBe(DEFAULT_KEYS[other]);
        expect(next[other]).toBe(DEFAULT_KEYS[action]);
        expect(new Set(Object.values(next)).size).toBe(ACTIONS.length);
      }
    }
    expect(DEFAULT_KEYS.interact).toBe('e');
  });

  it('restores complete layouts and rejects missing, conflicting or invalid keys', () => {
    let stored = '';
    vi.stubGlobal('window', { localStorage: {
      setItem: (_key: string, value: string) => { stored = value; },
      getItem: () => stored,
    } });
    const next = rebind(rebind(DEFAULT_KEYS, 'interact', ' '), 'up', 'ArrowUp');
    expect(saveKeybindings(next)).toBe(true);
    expect(loadKeybindings()).toEqual(next);
    for (const bad of ['{', 'null', '{"up":"y"}', ...['E', 'Escape', 5].map(up => JSON.stringify({ ...DEFAULT_KEYS, up }))]) {
      stored = bad;
      expect(loadKeybindings()).toEqual(DEFAULT_KEYS);
    }
  });

  it('keeps input usable when browser storage fails', () => {
    vi.stubGlobal('window', { get localStorage() { throw Error('unavailable'); } });
    expect(loadKeybindings()).toEqual(DEFAULT_KEYS);
    expect(saveKeybindings(DEFAULT_KEYS)).toBe(false);
  });

  it('uses the assigned map key without intercepting shortcuts or composition', () => {
    const keys = rebind(DEFAULT_KEYS, 'map', 'v');
    const shortcut = (event: Partial<KeyboardEvent>) => isMapShortcut(event as KeyboardEvent, keys);
    expect(shortcut({ key: 'V' })).toBe(true);
    expect(shortcut({ key: 'm' })).toBe(false);
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
      expect(shortcut({ key: 'v', [modifier]: true })).toBe(false);
    }
  });
});

describe('Custom input', () => {
  function setup() {
    vi.stubGlobal('window', new EventTarget());
    const input = new InputManager();
    input.keys = {
      up: '1', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', rifle: 'o', pistol: 'p',
      interact: ' ', reload: 'f', debug: 'j', decoy: 'b', map: 'v',
    };
    const deploy = vi.fn();
    input.init(new EventTarget() as HTMLCanvasElement, 1, deploy);
    function key(value: string, type = 'keydown', props = {}) {
      const e = Object.assign(new Event(type, { cancelable: true }), { key: value, ...props });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    }
    return { input, key, deploy };
  }

  it('leaves former keys inactive and releases movement by its original physical key', () => {
    const { input, key, deploy } = setup();
    for (const unused of ['w', 'e', 'r', 'q', 'm', 'h', '2', 'v']) expect(key(unused)).toBe(false);
    expect(deploy).not.toHaveBeenCalled();
    expect(key('1', 'keydown', { code: 'Digit1' })).toBe(true);
    expect(input.input.w).toBe(true);
    key('&', 'keyup', { code: 'Digit1', ctrlKey: true });
    expect(input.input.w).toBe(false);
    key('ArrowRight');
    expect(input.input.d).toBe(true);
    expect(deploy).toHaveBeenCalledTimes(1);
    input.destroy();
    expect(input.input.d).toBe(false);
  });

  it('routes tap, release and hold actions, then forgets held keys on blur', () => {
    const { input, key, deploy } = setup();
    const debug = vi.fn(), use = vi.fn(), release = vi.fn(), decoy = vi.fn(), ammo = vi.fn(), swap = vi.fn();
    eventBus.on('game:toggleDevMode', debug);
    eventBus.on('game:interact', use);
    eventBus.on('game:releaseInteract', release);
    eventBus.on('decoy:input', decoy);
    eventBus.on('weapon:reloadRequested', ammo);
    eventBus.on('weapon:switched', swap);
    key('j');
    expect(debug).toHaveBeenCalledTimes(1);
    expect(deploy).not.toHaveBeenCalled();
    key(' ');
    key(' ', 'keydown', { repeat: true });
    key(' ', 'keyup');
    expect(use).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    key('p');
    expect(swap).toHaveBeenLastCalledWith({ activeWeapon: 2 });
    key('o');
    expect(swap).toHaveBeenLastCalledWith({ activeWeapon: 1 });
    key('f');
    expect(ammo).toHaveBeenCalledTimes(1);
    key('b');
    expect(decoy).toHaveBeenLastCalledWith('aim');
    key('B', 'keyup');
    expect(decoy).toHaveBeenLastCalledWith('throw');
    key('b');
    window.dispatchEvent(new Event('blur'));
    decoy.mockClear();
    key('b', 'keyup');
    expect(decoy).not.toHaveBeenCalled();
    input.destroy();
  });
});
