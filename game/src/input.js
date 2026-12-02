// input.js — keyboard + mouse state for the game.

export function createInput() {
  const keys = new Set();
  const input = {
    keys,
    // True while the start button / canvas was clicked this frame.
    clicked: false,
    clickX: 0, clickY: 0,
    attach(canvas) {
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
        keys.add(e.key.toLowerCase());
      });
      window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
      window.addEventListener('blur', () => keys.clear());
      canvas.addEventListener('mousedown', (e) => {
        const r = canvas.getBoundingClientRect();
        input.clicked = true;
        input.clickX = (e.clientX - r.left) * (canvas.width / r.width);
        input.clickY = (e.clientY - r.top) * (canvas.height / r.height);
      });
    },
    // Driving input from the keyboard.
    drive() {
      const up = keys.has('arrowup') || keys.has('w');
      const down = keys.has('arrowdown') || keys.has('s');
      const left = keys.has('arrowleft') || keys.has('a');
      const right = keys.has('arrowright') || keys.has('d');
      return {
        throttle: up ? 1 : 0,
        brake: down ? 1 : 0,
        steer: (left ? -1 : 0) + (right ? 1 : 0),
      };
    },
    pressed(key) { return keys.has(key); },
    consumeClick() {
      const c = this.clicked;
      this.clicked = false;
      return c;
    },
  };
  return input;
}
