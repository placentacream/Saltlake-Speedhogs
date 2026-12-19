// A quick tap can begin and end between two rendered frames. Keep just the
// unsampled time and pass it through the same torque as a held control.
const turnKeys = new Set(['a', 'd', 'w', 's', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown']);

export class AirControls {
  started = new Map();
  taps = new Map();

  press(key, time) {
    if (turnKeys.has(key)) this.started.set(key, time);
  }

  release(key, time) {
    if (!this.started.has(key)) return;
    const seconds = Math.max(0, time - this.started.get(key)) / 1000;
    this.started.delete(key);
    // Match the game loop's maximum frame time, even after a stalled tab.
    this.taps.set(key, Math.min(0.05, (this.taps.get(key) || 0) + seconds));
  }

  clear() {
    this.started.clear();
    this.taps.clear();
  }

  sample(keys, dt) {
    // Once a held input has reached the simulation, its release is immediate.
    this.started.clear();
    const pressure = (key) => {
      const left = this.taps.get(key) || 0;
      if (left > dt) this.taps.set(key, left - dt);
      else if (left) this.taps.delete(key);
      return keys.has(key) ? 1 : Math.min(1, left / dt);
    };
    const axis = (a, b) => Math.max(pressure(a), pressure(b));
    this.pitch = axis('s', 'arrowdown') - axis('w', 'arrowup');
    this.steer = axis('d', 'arrowright') - axis('a', 'arrowleft');
  }
}
