import { Vector2 } from './Vector2';
import { eventBus } from './EventBus';
import { actionFor, DEFAULT_KEYS } from './Keybindings';
import type { Action, Keybindings } from './Keybindings';

const movement = { up: 'w', left: 'a', down: 's', right: 'd' } as const;
function isMove(action: Action): action is keyof typeof movement {
  return Object.hasOwn(movement, action);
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
  keys: Keybindings = DEFAULT_KEYS;
  private held = new Map<string, Action>();
  input: KeyState = {
    w: false,
    a: false,
    s: false,
    d: false,
    rightClick: false,
    isMouseDown: false,
  };

  screenMousePos: Vector2 | null = null;
  pointerOverCanvas = false;
  private handleMouseLeave = () => {
    // Keep the last aim point but stop drawing a cursor where the pointer used to be.
    this.pointerOverCanvas = false;
  };
  mousePos: Vector2 = new Vector2(0, 0);

  private pendingFire: Vector2 | null = null;
  private onFirstAction?: () => void;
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

  get awaitingAction() {
    return this.onFirstAction !== undefined;
  }

  private beginAction() {
    const begin = this.onFirstAction;
    this.onFirstAction = undefined;
    begin?.();
  }

  init(canvas: HTMLCanvasElement, activeWeaponSlot: 1 | 2 = 1, onFirstAction?: () => void) {
    this.onFirstAction = onFirstAction;
    this.canvas = canvas;
    this.activeWeaponSlot = activeWeaponSlot;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('mouseleave', this.handleMouseLeave);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('contextmenu', this.boundContextMenu);

    this.unbindWeaponSwitch?.();
    this.unbindWeaponSwitch = eventBus.on('weapon:switched', (data) => {
      if (data.activeWeapon !== this.activeWeaponSlot) this.resetTrigger();
      this.activeWeaponSlot = data.activeWeapon;
    });
  }

  destroy() {
    this.onFirstAction = undefined;
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    if (this.canvas) {
      this.canvas.removeEventListener('mousemove', this.boundMouseMove);
      this.canvas.removeEventListener('mouseleave', this.handleMouseLeave);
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
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const action = actionFor(this.keys, e.key);
    if (!action || action === 'map') return;
    e.preventDefault();
    // A key held across a pause must be released before it can act again.
    if (e.repeat) return;
    if (action !== 'debug') this.beginAction();
    if (isMove(action) || action === 'interact' || action === 'decoy') {
      // The printed key can change while held (e.g. Shift released before 1).
      this.held.set(e.code || e.key.toLowerCase(), action);
    }
    if (action === 'decoy') {
      eventBus.emit('decoy:input', 'aim');
      return;
    }
    if (isMove(action)) {
      this.input[movement[action]] = true;
      return;
    }
    eventBus.emit('decoy:input', 'cancel');
    if (action === 'rifle' || action === 'pistol') {
      eventBus.emit('weapon:switched', { activeWeapon: action === 'rifle' ? 1 : 2 });
    } else if (action === 'interact') eventBus.emit('game:interact', { position: this.mousePos });
    else if (action === 'reload') eventBus.emit('weapon:reloadRequested', {});
    else if (action === 'debug') eventBus.emit('game:toggleDevMode', {});
  }

  private handleKeyUp(e: KeyboardEvent) {
    const code = e.code || e.key.toLowerCase();
    const action = this.held.get(code);
    if (!action) return;
    this.held.delete(code);
    if (isMove(action)) this.input[movement[action]] = false;
    if (action === 'interact') eventBus.emit('game:releaseInteract', {});
    if (action === 'decoy') {
      eventBus.emit('decoy:input', e.ctrlKey || e.metaKey || e.altKey ? 'cancel' : 'throw');
    }
  }

  /** Capture a tap and its aim point even when mouseup precedes the next tick. */
  takeFirePress(): Vector2 | null {
    const aim = this.pendingFire;
    this.pendingFire = null;
    return aim;
  }

  private resetTrigger() {
    this.input.isMouseDown = false;
    this.pendingFire = null;
  }

  private handleMouseMove(e: MouseEvent) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointerOverCanvas = true;
    this.screenMousePos = new Vector2(
      (e.clientX - rect.left) * this.canvas.width / rect.width,
      (e.clientY - rect.top) * this.canvas.height / rect.height
    );
  }

  private handleMouseDown(e: MouseEvent) {
    this.handleMouseMove(e);
    if (e.button !== 0 && e.button !== 2) return;
    this.beginAction();
    eventBus.emit('decoy:input', 'cancel');
    if (e.button === 0) {
      if (!this.input.isMouseDown) this.pendingFire ??= this.screenMousePos;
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
    this.held.clear();
    this.pointerOverCanvas = false;
    this.input.w = this.input.a = this.input.s = this.input.d = false;
    this.resetTrigger();
    this.input.rightClick = false;
  }

  private handleContextMenu(e: MouseEvent) {
    e.preventDefault();
  }

  private handleWheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.deltaY) return;
    const now = performance.now();
    if (now - this.lastWheelSwitchTime < InputManager.WHEEL_SWITCH_COOLDOWN_MS) return;
    this.lastWheelSwitchTime = now;
    this.beginAction();
    eventBus.emit('decoy:input', 'cancel');
    const nextWeapon: 1 | 2 = this.activeWeaponSlot === 1 ? 2 : 1;
    eventBus.emit('weapon:switched', { activeWeapon: nextWeapon });
  }

  updateWorldMousePos(
    cameraPos: Vector2, cameraZoom: number, canvasWidth: number, canvasHeight: number, playerPos: Vector2,
    aim: Vector2 | null = this.screenMousePos
  ) {
    // The player retains the last valid facing until the pointer enters the game.
    this.mousePos = this.worldPointer(cameraPos, cameraZoom, canvasWidth, canvasHeight, aim) ?? playerPos;
  }

  worldPointer(
    cameraPos: Vector2, cameraZoom: number, canvasWidth: number, canvasHeight: number,
    aim: Vector2 | null = this.screenMousePos
  ): Vector2 | null {
    if (!aim) return null;
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const worldX = (aim.x - cx) / cameraZoom + cx + cameraPos.x;
    const worldY = (aim.y - cy) / cameraZoom + cy + cameraPos.y;
    return new Vector2(worldX, worldY);
  }
}
