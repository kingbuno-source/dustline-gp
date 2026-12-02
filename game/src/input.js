// Dustline GP — input.js: keyboard, mouse and touch, read as one state.
// Arrow keys / WASD drive, Space is nitro, P pauses, R restarts, Enter starts.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.clicked = false;
    this.touch = { active: false, steer: 0, throttle: 0 };
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
      if (e.key === 'Enter') this.clicked = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointerdown', (e) => {
      this.clicked = true;
      this.touch.active = true;
      this.touch.x = e.clientX;
    });
    window.addEventListener('pointerup', () => { this.touch.active = false; this.touch.steer = 0; this.touch.throttle = 0; });
    window.addEventListener('pointermove', (e) => {
      if (!this.touch.active) return;
      const dx = (e.clientX - this.touch.x) / 120;
      this.touch.steer = Math.max(-1, Math.min(1, dx));
      this.touch.throttle = 1;
    });
  }

  get steer() {
    let s = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) s -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) s += 1;
    return s + this.touch.steer;
  }

  get throttle() {
    if (this.keys.has('arrowup') || this.keys.has('w') || this.touch.throttle) return 1;
    return 0;
  }

  get brake() {
    if (this.keys.has('arrowdown') || this.keys.has('s')) return 1;
    return 0;
  }

  get nitro() {
    return this.keys.has(' ');
  }

  get pausePressed() { return this.keys.has('p') || this.keys.has('escape'); }
  get restartPressed() { return this.keys.has('r'); }
  get enterPressed() { return this.keys.has('enter'); }

  consumeClick() {
    const c = this.clicked;
    this.clicked = false;
    return c;
  }
}
