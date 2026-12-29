// Mutable values shared across the simulation, renderer and editor.
const cleanupDistance = 500;
// Craters live here because the height sampler can run while modules load.
const blastSites = [];
const graphics = {
  skinEnabled: false,
  aoOn: true,
  shadowPass: false,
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
  giant: null,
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
  // The running wild event, or null. See src/wild/.
  wild: null,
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
  // Keep the published selector (H → A → C → D → F → G). 1 is the v0.3.243 test reference.
  physicsVariant: 7,
  leanMode: true,
  nextEntry: 1,
  driven: null,
  parkedBike: null,
  foot: null,
  physicsCarry: 0,
};
// Shared by the controls, menu hints and every rider on the island.
export function usesChassis() {
  return [3, 5, 6, 7].includes(race.physicsVariant);
}
const workshop = { repaint76: null, riderPanels: null };
const controller = {
  padWalkStrafe: 0,
  padWalkLook: 0,
  padBrake: 0,
  triggerArmed: false,
  padPitch: 0,
  padSteer: 0,
  touchSteer: null,
  padGas: 0,
  padImpact: 0,
};
export { blastSites, cleanupDistance, controller, graphics, race, studioState, telemetry, track, workshop };
