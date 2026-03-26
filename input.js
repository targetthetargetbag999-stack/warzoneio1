export class InputController {
  constructor() {
    this.keys = {};
    this.mouse = { dx: 0, dy: 0, buttons: 0 };
    this.locked = false;
    this._listeners = [];
    this._init();
  }

  _init() {
    const onKey = (e) => {
      const down = e.type === 'keydown';
      this.keys[e.code] = down;
    };
    const onMouseMove = (e) => {
      if (this.locked) {
        this.mouse.dx += e.movementX;
        this.mouse.dy += e.movementY;
      }
    };
    const onMouseDown = (e) => { this.mouse.buttons |= (1 << e.button); };
    const onMouseUp   = (e) => { this.mouse.buttons &= ~(1 << e.button); };
    const onPointerLock = () => { this.locked = !!document.pointerLockElement; };

    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLock);

    this._listeners = [
      ['keydown', onKey], ['keyup', onKey],
      ['mousemove', onMouseMove], ['mousedown', onMouseDown], ['mouseup', onMouseUp],
      ['pointerlockchange', onPointerLock],
    ];
  }

  requestLock(canvas) {
    canvas.requestPointerLock();
  }

  consumeMouse() {
    const dx = this.mouse.dx, dy = this.mouse.dy;
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return { dx, dy };
  }

  isDown(code) { return !!this.keys[code]; }
  isMouseDown(btn = 0) { return !!(this.mouse.buttons & (1 << btn)); }

  destroy() {
    for (const [evt, fn] of this._listeners) document.removeEventListener(evt, fn);
  }
}
