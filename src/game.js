import { City } from './world/city.js';
import { fresh } from './race/session.js';
import { loop } from './race/loop.js';

City.install();
fresh();
requestAnimationFrame(loop);
import { race, track } from './state.js';
import { update } from './race/simulation.js';
import { render } from './render/scene.js';
if (__TEST__) window.playtest = { race, track, update, render };
