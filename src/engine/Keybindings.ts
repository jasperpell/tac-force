export const DEFAULT_KEYS = {
  up: 'w', left: 'a', down: 's', right: 'd',
  interact: 'e', reload: 'r', decoy: 'q', map: 'm',
  rifle: '1', pistol: '2', debug: 'h',
} as const;

export type Action = keyof typeof DEFAULT_KEYS;
export type Keybindings = Readonly<Record<Action, string>>;
export const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
const STORAGE_KEY = 'tac-force.keys.v1';

const namedKeys: Record<string, string> = {
  ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→', ' ': 'Space',
};

/** Store the printed character, not the physical US key position. */
export function bindingKey(key: string): string | null {
  if (Object.hasOwn(namedKeys, key)) return key;
  const lower = key.toLowerCase();
  return /^[\p{L}\p{N}]$/u.test(lower) ? lower : null;
}

export function keyLabel(key: string): string {
  return namedKeys[key] ?? key.toUpperCase();
}

export function movementLabel(keys: Keybindings): string {
  const move = [keys.up, keys.left, keys.down, keys.right];
  return move.map(keyLabel).join(move.includes(' ') ? ' ' : '');
}

export function isMapShortcut(event: KeyboardEvent, keys: Keybindings): boolean {
  return !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey &&
    bindingKey(event.key) === keys.map;
}

export function actionFor(keys: Keybindings, key: string) {
  const value = bindingKey(key);
  return ACTIONS.find(action => keys[action] === value);
}

/** Swap an occupied key so a command can never be left unbound. */
export function rebind(keys: Keybindings, action: Action, key: string): Keybindings {
  const value = bindingKey(key);
  if (!value || keys[action] === value) return keys;
  const previous = actionFor(keys, value);
  const next = { ...keys, [action]: value };
  if (previous) next[previous] = keys[action];
  return next;
}

export function loadKeybindings(): Keybindings {
  try {
    const data = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    const keys = { ...DEFAULT_KEYS } as Record<Action, string>;
    const used = new Set<string>();
    for (const action of ACTIONS) {
      const key = typeof data?.[action] === 'string' && bindingKey(data[action]);
      if (!key || used.has(key)) return DEFAULT_KEYS;
      keys[action] = key;
      used.add(key);
    }
    return keys;
  } catch {
    return DEFAULT_KEYS;
  }
}

export function saveKeybindings(keys: Keybindings): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
    return true;
  } catch {
    return false;
  }
}
