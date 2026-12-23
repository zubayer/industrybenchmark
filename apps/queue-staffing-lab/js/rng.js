// Repeatable random numbers.

/** mulberry32: a small generator that gives the same numbers from 0 up to 1 for the same seed. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random time between events that happen `rate` times an hour on average. */
export const exponential = (random, rate) => -Math.log(1 - random()) / rate;
