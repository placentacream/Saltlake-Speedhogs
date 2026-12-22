// Mutable values shared across the simulation, renderer and editor.
const cleanupDistance = 500;
// Craters live here because the height sampler can run while modules load.
const blastSites = [];
const graphics = {
  // 'full' or 'fast', from Options.
  quality: 'full',
  target: null,
  skinEnabled: false,
  aoOn: true,
  shadowPass: false,
  // Painted metal picks up the sky. Set while drawing cars.
  gloss: false,
  shadow: null,
  lightVP: null,
  clipPlanes: null,
  batchCity: false,
  bound: null,
  riderStretch: null,
  capture: null,
  group: '',
  camY: 0,
  lookY: 0,
  camX: 0,
  headlightOverride: null,
  passStats: null,
  activePass: null,
  gunMatrix: null,
  gunEye: null,
};
const track = {
  path3: null,
  curveScale: 1,
  hillScale: 1,
  course: null,
  fixtures: new Map(),
  length: 4000,
  edition: null,
};
const studioState = {
  routeDrag: null,
  lastMarker: null,
  selected: null,
  cursor: 0,
  edYaw: 0,
  edSide: 0,
  edFocus: 0,
};
const telemetry = {
  testForceVector: null,
  testForcePeak: 0,
  testForceAt: -Infinity,
  testImpulse: 0,
  testPeak: 0,
  testMag: 0,
  testNormal: 0,
  testSpawnSerial: 0,
  grindLast: -Infinity,
  grindTime: 0,
  grindCarry: 0,
  grindSpeed: 0,
};
const race = {
  park: null,
  wreck: null,
  activeFighter: null,
  nextFight: 0,
  speechUntil: 0,
  trailingLimit: cleanupDistance,
  finishRun: null,
  particles: [],
  p: null,
  rivals: null,
  traffic: null,
  mode: 'menu',
  elapsed: 0,
  boosting: false,
  notice: 0,
  crash: 0,
  hitCooldown: 0,
  attackCooldown: 0,
  frame: 0,
  knockouts: 0,
  lastTime: 0,
  sound: true,
  legacyPhysics: false,
  // 0 is the original handling, 1 the v0.3.243 handling and 2 Carve.
  physicsVariant: 2,
  leanMode: true,
  nextEntry: 1,
  driven: null,
  parkedBike: null,
  foot: null,
  physicsCarry: 0,
};
const workshop = { repaint76: null, riderPanels: null };
const controller = {
  padWalkStrafe: 0,
  padWalkLook: 0,
  padBrake: 0,
  triggerArmed: false,
  padPitch: 0,
  padSteer: 0,
  padGas: 0,
  padImpact: 0,
};
export { blastSites, cleanupDistance, controller, graphics, race, studioState, telemetry, track, workshop };
