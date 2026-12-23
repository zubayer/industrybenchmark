// Statistics helpers. Pure functions, no dependencies.

/** Error function. Abramowitz and Stegun, formula 7.1.26, absolute error below 1.5e-7. */
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const value = 1 - poly * Math.exp(-x * x);
  return x < 0 ? -value : value;
}

/** Standard normal cumulative distribution. */
export const normalCdf = (z) => (z === 0 ? 0.5 : 0.5 * (1 + erf(z / Math.SQRT2)));

/** Inverse of normalCdf (the z value for a probability), by bisection. */
export function inverseNormal(p) {
  if (!(p > 0 && p < 1)) throw new RangeError('Probability must be between 0 and 1.');
  let low = -8;
  let high = 8;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (normalCdf(middle) < p) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

/** PERT odds of finishing by `target`. With no spread in the durations the answer is simply no (0) or yes (1). */
export function probabilityByTarget(duration, sumVariance, target) {
  const gap = target - duration;
  if (sumVariance <= 0) return { z: null, probability: gap >= -1e-7 ? 1 : 0 };
  const z = Math.abs(gap) < 1e-7 ? 0 : gap / Math.sqrt(sumVariance);
  return { z, probability: normalCdf(z) };
}

/** Seeded uniform generator on [0, 1). Method: mulberry32. Same seed, same sequence. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draws. Method: Box-Muller. */
const normal = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** Gamma draw. Method: Marsaglia and Tsang (2000), with their extra step for shapes below 1. */
function gamma(shape, random) {
  if (shape < 1) return gamma(shape + 1, random) * (1 - random()) ** (1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(random);
    const v = (1 + c * x) ** 3;
    if (v > 0 && Math.log(1 - random()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/**
 * Random duration between a and b from the beta distribution that has exactly the PERT mean, (a + 4m + b) / 6,
 * and the PERT variance, ((b - a) / 6)^2. The simulation and the formula then describe the same activities.
 */
export function sampleDuration(a, m, b, random) {
  if (b <= a) return a;
  const mean = ((4 * (m - a)) / (b - a) + 1) / 6; // on a 0 to 1 scale
  const weight = 36 * mean * (1 - mean) - 1;
  const first = gamma(mean * weight, random);
  const second = gamma((1 - mean) * weight, random);
  return a + ((b - a) * first) / (first + second);
}
