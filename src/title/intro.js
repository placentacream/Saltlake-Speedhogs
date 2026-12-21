import { createChase } from './render.js';

const arcade = document.getElementById('arcade');
const chase = document.getElementById('chase');
const home = document.getElementById('home');
const logo = document.getElementById('logo');
const skip = document.getElementById('skip');

// Screen transitions and the race run on separate clocks. No frame from the
// attract loop can advance an actual race or restart it after menu input.
export function titleLoop({ options, engine }) {
  let draw,
    game,
    phase,
    raf,
    last,
    elapsed,
    active = false,
    sequence = 0;
  let demoScale = 1,
    average = 0,
    samples = 0,
    travel = 0;
  function still() {
    document.body.dataset.view = 'menu';
    arcade.classList.remove('live');
    chase.hidden = true;
  }
  function pose() {
    if (home.hidden) return;
    // Use layout dimensions so an in-flight title transform isn't counted twice.
    const width = logo.offsetWidth,
      height = logo.offsetHeight;
    const scale = Math.min((innerWidth * 0.78) / width, (innerHeight * 0.58) / height);
    const dx = innerWidth / 2 - (home.offsetLeft + logo.offsetLeft + width / 2);
    const dy = innerHeight / 2 - (home.offsetTop + logo.offsetTop + height / 2);
    logo.style.setProperty('--fly', 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')');
  }
  function change(next) {
    phase = next;
    arcade.dataset.phase = phase;
    const opening = ['intro', 'title'].includes(next);
    home.inert = opening;
    skip.hidden = !opening;
  }
  function failed(err) {
    console.warn('Using still title artwork', err);
    stop();
    still();
    change('static');
  }
  function sample(now) {
    if (!active || document.hidden) return;
    // The workshop renders its mannequin with the race WebGL context.
    if (document.getElementById('riderLab').open || document.getElementById('bikeLab')?.open) {
      last = null;
      raf = requestAnimationFrame(sample);
      return;
    }
    const delta = last === null ? 0 : Math.max(0, (now - last) * 0.001);
    last = now;
    // Never jump over the title on a cold GL context or after a tab switch.
    elapsed += Math.min(delta, 0.28);
    // Less than a quarter of a lane-marking period per frame. A hitch
    // mustn't make repeating lines appear to move in reverse.
    travel += Math.min(delta, 0.08) * 30;
    if (phase === 'intro' && elapsed >= 1.15) change('title');
    if (phase === 'title' && elapsed >= 2.85) change('home');
    try {
      if ((phase === 'home' || phase === 'ready') && elapsed >= 5.6) {
        change('waiting');
        const token = sequence;
        engine()
          .then((loaded) => {
            if (!active || token !== sequence || !options.motion) return;
            game = loaded;
            last = null;
            if (!document.hidden) raf = requestAnimationFrame(sample);
          })
          .catch((err) => {
            if (token === sequence) failed(err);
          });
        return;
      }
      if (game && ['waiting', 'demo'].includes(phase)) {
        if (phase === 'waiting') {
          document.body.dataset.view = 'demo';
          change('demo');
          arcade.classList.add('live');
        }
        // Adapt only the pixel budget. Gameplay keeps its own quality setting.
        if (delta > 0) {
          average += delta;
          if (++samples === 20) {
            demoScale = Math.min(
              1,
              Math.max(0.6, demoScale + (average > 0.88 ? -0.15 : average < 0.44 ? 0.08 : 0))
            );
            average = samples = 0;
          }
        }
        arcade.dataset.shot = game.playDemo(Math.min(0.1, delta), demoScale);
      } else {
        if (!draw) draw = createChase(chase);
        chase.hidden = false;
        const quality = Math.min(devicePixelRatio, 1.5, Math.sqrt(1580000 / (innerWidth * innerHeight)));
        draw(
          elapsed,
          Math.round(innerWidth * quality),
          Math.round(innerHeight * quality),
          Math.max(0, 1 - elapsed / 1.17),
          travel
        );
      }
      raf = requestAnimationFrame(sample);
    } catch (err) {
      failed(err);
    }
  }
  function stop() {
    active = false;
    sequence++;
    cancelAnimationFrame(raf);
  }
  function start(animate = true) {
    stop();
    still();
    delete arcade.dataset.shot;
    arcade.removeAttribute('data-phase');
    if (!options.motion) {
      change('static');
      return;
    }
    active = true;
    pose();
    change(animate ? 'intro' : 'ready');
    last = null;
    travel = 0;
    elapsed = animate ? 0 : 5.6;
    raf = requestAnimationFrame(sample);
  }
  function skipIntro() {
    if (!active || !['title', 'intro'].includes(phase)) return false;
    elapsed = 3.66;
    change('home');
    return true;
  }
  skip.onclick = skipIntro;
  window.addEventListener('resize', () => {
    if (active) pose();
  });
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      last = null;
      raf = requestAnimationFrame(sample);
    }
  });
  return { start, stop, skipIntro };
}
