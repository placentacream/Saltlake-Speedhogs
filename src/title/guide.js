const keyboard = {
  park: [
    ['Shift or W', 'Accelerate'],
    ['A / D', 'Steer or spin in the air'],
    ['S', 'Brake, then reverse'],
    ['W / S in air', 'Front flip / backflip'],
    ['Space', 'Hop or do a no-hander'],
    ['N', 'Boost'],
    ['R', 'Restart the big jump'],
    'Hold Shift to launch. Tap to adjust your angle, hold to keep rotating and countersteer to stop. You can flip and spin together.',
  ],
  ride: [
    ['Shift', 'Accelerate'],
    ['A / D or ← / →', 'Steer'],
    ['S or ↓', 'Brake'],
    ['N', 'Use nitro'],
    ['Space', 'Vault a car'],
    ['F', 'Get off when stopped'],
    ['R', 'Reset to road (+3s)'],
    ['Esc or P', 'Pause'],
    'In the air, hold W to pitch forward or S to pitch back. Tap the opposite key to stop rotating. Use H to change steering.',
  ],
  walk: [
    ['W / S or ↑ / ↓', 'Walk forward or back'],
    ['A / D or ← / →', 'Turn'],
    ['Shift', 'Run'],
    ['F', 'Get on or get in'],
    ['R', 'Return to the road (+3s)'],
    'Try the teal car just ahead of the start on the left. Get close to a stopped car or your bike, then press F.',
  ],
  drive: [
    ['W or Shift', 'Accelerate'],
    ['A / D', 'Steer'],
    ['S', 'Brake'],
    ['Space', 'Reverse'],
    ['F', 'Get out when stopped'],
    ['R', 'Reset to road (+3s)'],
    'You can finish the race in a car. Slow down before tight turns. Your bike stays where you left it.',
  ],
  fight: [
    ['J or left click', 'Strike left'],
    ['K or right click', 'Strike right'],
    ['M', 'Cycle melee weapon'],
    ['G', 'Draw or holster pistol'],
    ['Aim and click', 'Fire'],
    'Hold a strike and release to charge it. Weapons work on the bike and on foot. Dodge red helicopter targeting marks.',
  ],
};
const touch = {
  park: [
    ['Gas', 'Accelerate'],
    ['◀ / ▶', 'Steer or spin in the air'],
    ['Brake', 'Brake, then reverse'],
    ['Front / Back', 'Flip in the air'],
    ['Hop / Hands', 'Hop or do a no-hander'],
    ['Boost', 'Accelerate faster'],
    ['Restart jump', 'Return to the big ramp'],
    'Hold Gas to launch. Tap to adjust, hold to keep turning and press the opposite direction to stop. You can flip and spin together.',
  ],
  ride: [
    ['Gas', 'Accelerate'],
    ['◀ / ▶', 'Steer'],
    ['Brake', 'Slow down'],
    ['N₂O', 'Use nitro'],
    ['Vault', 'Jump over a car'],
    ['Get off', 'Dismount when stopped'],
    ['Reset', 'Return to road (+3s)'],
    'In the air, hold Nose ↓ or Brake ↑ to rotate. Tap the opposite button to level out.',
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
