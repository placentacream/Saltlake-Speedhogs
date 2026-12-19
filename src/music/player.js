import theme from './Saltlake Speedhogs.mp3';
import bogged from './Bogged in Saltlake.mp3';
import brooklyn from './Brooklyn Saltlake.mp3';
import backlog from './Backlog Speedhog.mp3';
import { race } from '../state.js';
import { shuffled } from './playlist.js';

const intro = { title: 'Saltlake Speedhogs', url: theme };
const tracks = [
  intro,
  { title: 'Bogged in Saltlake', url: bogged },
  { title: 'Brooklyn Saltlake', url: brooklyn },
  { title: 'Backlog Speedhog', url: backlog },
];

// Reuse one media element so a gesture also unlocks later songs on mobile.
const player = document.getElementById('music');
const enable = document.getElementById('musicStart');
let current,
  mode,
  pending = 0;
let queue = [];
const failed = new Set();

function select(track) {
  pending++;
  player.pause();
  current = track;
  player.title = track.title;
  player.src = track.url;
}

function next() {
  const playable = tracks.filter((track) => !failed.has(track));
  if (!playable.length) return;
  if (!queue.length) queue = shuffled(playable, current);
  select(queue.shift());
}

function wanted() {
  return (
    race.sound &&
    !document.hidden &&
    current &&
    !failed.has(current) &&
    (mode === 'title' ? race.mode === 'menu' || race.mode === 'demo' : race.mode === 'race')
  );
}

export function syncMusic() {
  enable.hidden = true;
  if (!wanted()) {
    pending++;
    player.pause();
    return;
  }
  if (!player.paused) return;
  const request = ++pending;
  player.play().catch((error) => {
    if (request !== pending || !wanted()) return;
    if (error.name === 'NotAllowedError') enable.hidden = mode !== 'title';
  });
}

export function titleMusic() {
  mode = 'title';
  player.loop = true;
  player.volume = 0.54;
  queue = [];
  select(intro);
  syncMusic();
}

export function gameMusic() {
  if (mode !== 'play') {
    mode = 'play';
    player.loop = false;
    player.volume = 0.36;
    next();
  }
  syncMusic();
}

player.addEventListener('ended', () => {
  if (mode !== 'play' || !player.ended) return;
  next();
  syncMusic();
});
player.addEventListener('error', () => {
  if (!current || !player.error) return;
  failed.add(current);
  if (mode === 'play') next();
  syncMusic();
});

// A fresh browser may decline autoplay. Retry inside the first real gesture,
// including keyboard navigation captured by the title and touch-only play.
function unlock() {
  if (player.paused && wanted()) syncMusic();
}
document.addEventListener('visibilitychange', syncMusic);
window.addEventListener('keydown', unlock, true);
window.addEventListener('pointerdown', unlock, true);
window.addEventListener('touchend', unlock, true);
enable.onclick = unlock;
