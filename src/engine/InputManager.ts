import { Vector2 } from './Vector2';
import { eventBus } from './EventBus';

export function isMapShortcut(event: KeyboardEvent): boolean {
  return event.key.toLowerCase() === 'm' && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export interface KeyState {
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
  rightClick: boolean;
  isMouseDown: boolean;
}

export class InputManager {
  input: KeyState = {
    w: false,
    a: false,
    s: false,
    d: false,
    rightClick: false,
    isMouseDown: false,
  };

  screenMousePos: Vector2 | null = null;
  mousePos: Vector2 = new Vector2(0, 0);

  private canvas: HTMLCanvasElement | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundBlur: () => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private unbindWeaponSwitch: (() => void) | null = null;
  private activeWeaponSlot: 1 | 2 = 1;
  private lastWheelSwitchTime = -Infinity;
  private static readonly WHEEL_SWITCH_COOLDOWN_MS = 120;

  constructor() {
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
  }

  init(canvas: HTMLCanvasElement, activeWeaponSlot: 1 | 2 = 1) {
    this.canvas = canvas;
    this.activeWeaponSlot = activeWeaponSlot;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('contextmenu', this.boundContextMenu);

    this.unbindWeaponSwitch?.();
    this.unbindWeaponSwitch = eventBus.on('weapon:switched', (data) => {
      this.activeWeaponSlot = data.activeWeapon;
    });
  }

  destroy() {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    if (this.canvas) {
      this.canvas.removeEventListener('mousemove', this.boundMouseMove);
      this.canvas.removeEventListener('mousedown', this.boundMouseDown);
      this.canvas.removeEventListener('wheel', this.boundWheel);
    }
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('contextmenu', this.boundContextMenu);
    this.unbindWeaponSwitch?.();
    this.unbindWeaponSwitch = null;
    this.activeWeaponSlot = 1;
    this.lastWheelSwitchTime = -Infinity;
    this.canvas = null;
    this.handleBlur();
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.key.startsWith('F') &&
      e.key !== 'Tab' &&
      e.key !== 'Escape'
    ) {
      e.preventDefault();
    }
    // A key held across a pause must be released before it can act again.
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'w') this.input.w = true;
    if (k === 's') this.input.s = true;
    if (k === 'a') this.input.a = true;
    if (k === 'd') this.input.d = true;

    if (k === '1') {
      eventBus.emit('weapon:switched', { activeWeapon: 1 });
    }
    if (k === '2') {
      eventBus.emit('weapon:switched', { activeWeapon: 2 });
    }
    if (k === 'e') {
      eventBus.emit('game:interact', { position: this.mousePos });
    }
    if (k === 'r') {
      eventBus.emit('weapon:reloadRequested', {});
    }
    if (k === 'h') {
      eventBus.emit('game:toggleDevMode', {});
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.key.startsWith('F') &&
      e.key !== 'Tab' &&
      e.key !== 'Escape'
    ) {
      e.preventDefault();
    }
    const k = e.key.toLowerCase();
    if (k === 'w') this.input.w = false;
    if (k === 's') this.input.s = false;
    if (k === 'a') this.input.a = false;
    if (k === 'd') this.input.d = false;
  }

  private handleMouseMove(e: MouseEvent) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.screenMousePos = new Vector2(
      (e.clientX - rect.left) * this.canvas.width / rect.width,
      (e.clientY - rect.top) * this.canvas.height / rect.height
    );
  }

  private handleMouseDown(e: MouseEvent) {
    this.handleMouseMove(e);
    if (e.button === 0) {
      this.input.isMouseDown = true;
    } else if (e.button === 2) {
      this.input.rightClick = true;
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.input.isMouseDown = false;
    } else if (e.button === 2) {
      this.input.rightClick = false;
    }
  }

  private handleBlur() {
    this.input.w = this.input.a = this.input.s = this.input.d = false;
    this.input.isMouseDown = false;
    this.input.rightClick = false;
  }

  private handleContextMenu(e: MouseEvent) {
    e.preventDefault();
  }

  private handleWheel(e: WheelEvent) {
    if (!(Math.abs(e.deltaY) > 0)) return;
    const now = performance.now();
    if (now - this.lastWheelSwitchTime < InputManager.WHEEL_SWITCH_COOLDOWN_MS) return;
    this.lastWheelSwitchTime = now;
    const nextWeapon: 1 | 2 = this.activeWeaponSlot === 1 ? 2 : 1;
    eventBus.emit('weapon:switched', { activeWeapon: nextWeapon });
  }

  updateWorldMousePos(
    cameraPos: Vector2, cameraZoom: number, canvasWidth: number, canvasHeight: number, playerPos: Vector2
  ) {
    if (!this.screenMousePos) {
      // The player retains the last valid facing until the pointer enters the game.
      this.mousePos = playerPos;
      return;
    }
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const worldX = (this.screenMousePos.x - cx) / cameraZoom + cx + cameraPos.x;
    const worldY = (this.screenMousePos.y - cy) / cameraZoom + cy + cameraPos.y;
    this.mousePos = new Vector2(worldX, worldY);
  }
}
