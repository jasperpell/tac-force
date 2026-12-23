import { Vector2 } from './Vector2';
import type { SoundType } from './SoundSystem';

export interface Bearing {
  bearing: number;
  tiles: number;
}

export interface Navigation extends Bearing {
  waypoint?: Bearing;
  atExit: boolean;
  inSpawn: boolean;
}

export interface RunStats {
  floor: number;
  cashCollected: number;
  cashTotal: number;
  bankedCash: number;
  enemiesKilled: number;
  /** Absent on saves created before guards could be restrained. */
  enemiesSubdued?: number;
  enemiesTotal: number;
  runTime: number;
  shotsFired: number;
  shotsHit: number;
  timesSpotted: number;
}

export type GameEventMap = {
  'bullet:fired': { position: Vector2; direction: Vector2; speed: number };
  'player:damaged': { health: number; maxHealth: number; amount: number; sourcePos?: Vector2 };
  'player:healthChanged': { health: number; maxHealth: number };
  'player:moneyChanged': { money: number };
  'player:died': {};
  'weapon:reloadRequested': {};
  'weapon:reloaded': { ammo: number; reserveAmmo: number };
  'weapon:ammoChanged': {
    ammo: number;
    maxAmmo: number;
    reserveAmmo: number;
    isReloading: boolean;
    reloadDuration: number;
  };
  'weapon:switched': { activeWeapon: 1 | 2 };
  'game:devModeToggled': { devMode: boolean };
  'game:toggleDevMode': {};
  'decoy:input': 'aim' | 'throw' | 'cancel';
  'decoy:changed': { remaining: number; aiming: boolean };
  'game:interact': { position: Vector2 };
  'game:releaseInteract': {};
  'game:deployed': {};
  'game:exposureChanged': number;
  'game:statsChanged': RunStats;
  'game:navigationChanged': Navigation;
  'game:runEnded': { outcome: 'dead' | 'extracted'; stats: RunStats };
  'player:footstep': { pos: Vector2 };
  'sound:played': { pos: Vector2; type: SoundType; loudness: number; delay?: number };
};

type EventKey = keyof GameEventMap;
type EventCallback<K extends EventKey> = (data: GameEventMap[K]) => void;

export class EventBus {
  private listeners: { [K in EventKey]?: Array<EventCallback<K>> } = {};

  on<K extends EventKey>(event: K, callback: EventCallback<K>): () => void {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    (this.listeners[event] as Array<EventCallback<K>>).push(callback);

    // Return unbind function for convenience
    return () => this.off(event, callback);
  }

  off<K extends EventKey>(event: K, callback: EventCallback<K>): void {
    const callbacks = this.listeners[event];
    if (callbacks) {
      this.listeners[event] = (callbacks as Array<EventCallback<K>>).filter(cb => cb !== callback) as any;
    }
  }

  emit<K extends EventKey>(event: K, data: GameEventMap[K]): void {
    const callbacks = this.listeners[event];
    if (callbacks) {
      callbacks.forEach(callback => callback(data));
    }
  }

  once<K extends EventKey>(event: K, callback: EventCallback<K>): void {
    const unbind = this.on(event, (data) => {
      unbind();
      callback(data);
    });
  }

  clear(): void {
    this.listeners = {};
  }
}

export const eventBus = new EventBus();
