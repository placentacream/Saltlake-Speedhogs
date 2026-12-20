const physicsBreakdown = {};
const diag = {
  active: false,
  rows: [],
  limit: Infinity,
  write: 0,
  events: [],
  stepTimes: [],
  pairSeen: new Map(),
  pairIds: new WeakMap(),
  nextPairId: 0,
  started: 0,
  calls: {},
  errors: [],
};
export { diag, physicsBreakdown };
