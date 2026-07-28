import { Vector2 } from './Vector2';
import { eventBus } from './EventBus';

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

  screenMousePos: Vector2 = new Vector2(0, 0);
  mousePos: Vector2 = new Vector2(0, 0);
  targetCameraZoom: number = 3;

  private canvas: HTMLCanvasElement | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundBlur: () => void;
  private boundContextMenu: (e: MouseEvent) => void;

  constructor() {
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);
  }

  init(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('wheel', this.boundWheel, { passive: false });
    window.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('contextmenu', this.boundContextMenu);
  }

  destroy() {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    if (this.canvas) {
      this.canvas.removeEventListener('mousemove', this.boundMouseMove);
      this.canvas.removeEventListener('wheel', this.boundWheel);
    }
    window.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('contextmenu', this.boundContextMenu);
    this.canvas = null;
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.key.startsWith('F')) {
      e.preventDefault();
    }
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
      eventBus.emit('weapon:reloaded', { ammo: 0, reserveAmmo: 0 }); // Signal reload action requested
    }
    if (k === 'h') {
      eventBus.emit('game:toggleDevMode', {});
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.key.startsWith('F')) {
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
    this.screenMousePos = new Vector2(e.clientX - rect.left, e.clientY - rect.top);
  }

  private handleWheel(e: WheelEvent) {
    e.preventDefault();
    const zoomFactor = 1.1;
    if (e.deltaY < 0) {
      this.targetCameraZoom *= zoomFactor;
    } else if (e.deltaY > 0) {
      this.targetCameraZoom /= zoomFactor;
    }
    this.targetCameraZoom = Math.max(1, Math.min(3, this.targetCameraZoom));
  }

  private handleMouseDown(e: MouseEvent) {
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
    this.input.isMouseDown = false;
    this.input.rightClick = false;
  }

  private handleContextMenu(e: MouseEvent) {
    e.preventDefault();
  }

  updateWorldMousePos(cameraPos: Vector2, cameraZoom: number, canvasWidth: number, canvasHeight: number) {
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const worldX = (this.screenMousePos.x - cx) / cameraZoom + cx + cameraPos.x;
    const worldY = (this.screenMousePos.y - cy) / cameraZoom + cy + cameraPos.y;
    this.mousePos = new Vector2(worldX, worldY);
  }
}
