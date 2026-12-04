// Keyboard + mouse input. Keys are tracked by code so layouts do not matter;
// a click on the canvas sets an autopilot destination in world coordinates.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.click = null; // {x, y} in logical field coords, consumed by main.js
    this.pressed = new Set(); // keys pressed since last poll
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / 1280, rect.height / 720);
      const ox = (rect.width - 1280 * scale) / 2;
      const oy = (rect.height - 720 * scale) / 2;
      this.click = { x: (e.clientX - rect.left - ox) / scale, y: (e.clientY - rect.top - oy) / scale };
    });
  }

  /** The fixed-step control state for this frame. */
  control() {
    return {
      thrust: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      brake: this.keys.has('Space') || this.keys.has('ArrowDown'),
      interact: this.pressed.has('KeyE'),
    };
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
    this.click = null;
  }
}
