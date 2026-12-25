const keyboard = {
  pad: [
    ['RT / LT', 'Accelerate / brake'],
    ['Left stick', 'Steer and pitch'],
    ['Right stick', 'Look or aim'],
    ['LB / RB', 'Lean back / nitro'],
    ['Y', 'Get off or get in'],
    ['X / B', 'Strike left or right'],
    ['Start', 'Pause'],
    'In menus, move with the D-pad or left stick, select with A and go back with B. Hold D-pad up and use the right stick to change weapons. Click the left stick to reset.',
  ],
  ride: [
    ['Shift', 'Accelerate'],
    ['A / D or ← / →', 'Steer'],
    ['S or ↓', 'Brake'],
    ['N', 'Use nitro'],
    ['Space', 'Lean back or vault a car'],
    ['F', 'Get off when stopped'],
    ['R', 'Reset or restart the jump'],
    ['Esc', 'Pause'],
    'In the air use W / S to pitch and A / D to spin. In Flow, Z / X roll. Countersteer to slow the rotation. Tab opens the island map. H changes steering. B triggers Bunny’s special move.',
  ],
  walk: [
    ['W / S or ↑ / ↓', 'Walk forward or back'],
    ['A / D or ← / →', 'Turn'],
    ['Shift', 'Run'],
    ['F', 'Get on or get in'],
    ['R', 'Reset or restart the jump'],
    'Hold Shift to sprint. C switches the walking camera. Stop beside a vehicle and press F.',
  ],
  drive: [
    ['W or Shift', 'Accelerate'],
    ['A / D', 'Steer'],
    ['S', 'Brake'],
    ['Space', 'Reverse'],
    ['F', 'Get out when stopped'],
    ['R', 'Reset or restart the jump'],
    'You can finish the race in a car. Slow down before tight turns. Your bike stays where you left it.',
  ],
  fight: [
    ['J or left click', 'Strike left'],
    ['K or right click', 'Strike right'],
    ['1 / 2', 'Fists / Machete'],
    ['3 / 4', 'Spiked bat / Pistol'],
    ['5 / 6', 'Grenade / Dynamite'],
    ['7', 'Airstrike · click target'],
    ['Left click / Q', 'Throw selected explosive'],
    ['M / G', 'Cycle melee / Toggle pistol'],
    ['Aim and click', 'Fire'],
    'Hold a strike and release to charge it. Airstrikes also work while driving. Dodge red helicopter targeting marks.',
  ],
};
const touch = {
  pad: keyboard.pad,
  ride: [
    ['Gas', 'Accelerate'],
    ['◀ / ▶', 'Steer'],
    ['Brake', 'Slow down'],
    ['N₂O', 'Use nitro'],
    ['Vault', 'Jump over a car'],
    ['Get off', 'Dismount when stopped'],
    ['Reset', 'Reset or restart the jump'],
    'Slide between the steering arrows for small turns. Use Nose ↓ or Brake ↑ in the air. On the island, tap Map for events. Amber arrows warn of a bend or crest.',
  ],
  walk: [
    ['Forward / Back', 'Walk'],
    ['◀ / ▶', 'Turn'],
    ['Run', 'Run forward'],
    ['Get on', 'Mount your bike'],
    ['Get in', 'Enter a stopped car'],
    keyboard.walk.at(-1).split('. ')[0] + '.',
  ],
  drive: [
    ['Gas', 'Accelerate'],
    ['◀ / ▶', 'Steer'],
    ['Brake', 'Slow down'],
    ['Reverse', 'Back up'],
    ['Get out', 'Exit when stopped'],
    keyboard.drive.at(-1),
  ],
  fight: [
    ['L Hit / R Hit', 'Strike left or right'],
    ['Weapon', 'Cycle melee weapon'],
    ['Grenade / Dynamite', 'Select, then tap to throw'],
    ['Airstrike', 'Tap target · 3 s reload'],
    ['Pistol', 'Draw or holster'],
    ['Tap target', 'Fire'],
    keyboard.fight.at(-1),
  ],
};
export function showGuide(id) {
  const list = document.getElementById('guide');
  const lines = (matchMedia('(pointer:coarse)').matches ? touch : keyboard)[id];
  list.replaceChildren();
  for (const [key, action] of lines.slice(0, -1)) {
    const dt = document.createElement('dt'),
      dd = document.createElement('dd');
    dt.textContent = key;
    dd.textContent = action;
    list.append(dt, dd);
  }
  document.getElementById('hint').textContent = lines.at(-1);
  for (const btn of document.querySelectorAll('[data-tab]'))
    btn.setAttribute('aria-pressed', btn.dataset.tab === id);
}
