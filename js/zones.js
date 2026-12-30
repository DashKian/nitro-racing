// Scenery zones repeat every CYCLE metres along the endless road: forest & lake, city skyline,
// tunnel, long lake bridge and desert. Weather changes on its own 1500 m cycle.
export const CYCLE = 2400;
export const ZONES = {
  city: [200, 750],
  tunnel: [850, 1090],
  bridge: [1250, 1650],
  desert: [1800, 2250],
};

const wrap = s => ((s % CYCLE) + CYCLE) % CYCLE;

export function inZone(s, name) {
  const [a, b] = ZONES[name], m = wrap(s);
  return m >= a && m < b;
}

/** 0 outside the zone, 1 inside it, with a smooth ramp over the last `ramp` metres inside each edge. */
export function zoneMix(s, name, ramp = 28) {
  const [a, b] = ZONES[name], m = wrap(s);
  if (m <= a || m >= b) return 0;
  const d = Math.min(m - a, b - m);
  return Math.min(1, d / ramp);
}
