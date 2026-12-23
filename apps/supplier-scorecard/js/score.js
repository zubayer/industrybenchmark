// The rules: scores as ratios to the best supplier, weights, total landed cost, and whether first place holds. Pure functions.
export const CRITERIA = ['delivery', 'quality', 'price', 'lead'];
export const PPM_PER_PERCENT = 10_000;
/** Weights are typed with up to a few decimals, so 33.3 + 33.3 + 33.4 has to be exactly 100. */
export const sumOf = (weights) => Number(CRITERIA.reduce((sum, c) => sum + weights[c], 0).toFixed(6));

/** Defects as a percent, whichever unit was typed. Null when nothing was typed. */
export const defectPercent = (s) => (s.defects === null ? null : s.unit === 'ppm' ? s.defects / PPM_PER_PERCENT : s.defects);

const RAW = { delivery: (s) => s.otd, quality: defectPercent, price: (s) => s.price, lead: (s) => s.lead };
/** What a supplier still needs before it can be ranked. A criterion with weight 0 isn't needed. */
export const missing = (s, weights) => CRITERIA.filter((c) => weights[c] > 0 && RAW[c](s) === null);

/** Smaller is better: the best gets 1, twice as much gets one half. */
const less = (best, value) => best / value;
const lowest = (values) => Math.min(...values.filter((v) => v !== null));

/**
 * Each criterion from 0 to 1, against the best in `group`. Null where nothing was typed.
 * Defect rates below `floor` count as the floor, because nothing can be divided by 0.
 * `quality: 'good'` compares good parts (99.5 against 99) in place of defects (0.5 against 1).
 */
export function ratios(group, { floor, quality = 'defects' }) {
  const top = Math.max(0, ...group.map((s) => s.otd ?? 0));
  const floored = (s) => { const d = defectPercent(s); return d === null ? null : Math.max(d, floor); };
  const best = { quality: lowest(group.map(floored)), price: lowest(group.map((s) => s.price)), lead: lowest(group.map((s) => s.lead)) };
  const good = (s) => { const d = defectPercent(s); return d === null ? null : 100 - d; };
  const bestGood = Math.max(0, ...group.map((s) => good(s) ?? 0));
  const share = (value, most) => (value === null ? null : most ? value / most : 0);
  return group.map((s) => ({
    delivery: share(s.otd, top),
    quality: quality === 'good' ? share(good(s), bestGood) : floored(s) === null ? null : less(best.quality, floored(s)),
    price: less(best.price, s.price),
    lead: s.lead === null ? null : less(best.lead, s.lead),
  }));
}

const SAME = 1e-9;
const byTotal = (a, b) => (Math.abs(b.total - a.total) > SAME ? b.total - a.total : a.supplier.name.localeCompare(b.supplier.name, 'en'));

/**
 * Ranks the suppliers that are in the comparison and have what the weights need. The others take no part, also not as the best.
 * Returns { ranked: [{ supplier, ratios, points, total, rank }], unranked: [{ supplier, missing }], out: [supplier] }.
 */
export function rank(suppliers, { weights, floor, quality }) {
  const inside = suppliers.filter((s) => s.included);
  const group = inside.filter((s) => !missing(s, weights).length);
  const all = ratios(group, { floor, quality });
  const ranked = group.map((supplier, i) => {
    const points = Object.fromEntries(CRITERIA.map((c) => [c, weights[c] ? weights[c] * all[i][c] : 0]));
    return { supplier, ratios: all[i], points, total: CRITERIA.reduce((sum, c) => sum + points[c], 0) };
  }).sort(byTotal);
  ranked.forEach((r, i) => { r.rank = i && ranked[i - 1].total - r.total <= SAME ? ranked[i - 1].rank : i + 1; });
  return {
    ranked,
    unranked: inside.filter((s) => missing(s, weights).length).map((supplier) => ({ supplier, missing: missing(supplier, weights) })),
    out: suppliers.filter((s) => !s.included),
  };
}

/** Everyone who shares first place. */
export const winners = (ranked) => ranked.filter((r) => r.rank === 1).map((r) => r.supplier.name);

// ---------- would another choice change first place? ----------
/** Who comes first when only the floor changes: runs of floors with the same first place. */
export const FLOORS = [0.001, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
export function floorCheck(suppliers, settings) {
  const runs = [];
  for (const floor of [...new Set([...FLOORS, settings.floor])].sort((a, b) => a - b)) {
    const first = winners(rank(suppliers, { ...settings, floor }).ranked);
    const last = runs.at(-1);
    if (last && last.first.join('|') === first.join('|')) last.to = floor;
    else runs.push({ from: floor, to: floor, first });
  }
  return runs;
}

/** The suppliers whose absence would change the order of the others: [{ without, order }]. */
export function removalCheck(suppliers, settings) {
  const { ranked } = rank(suppliers, settings);
  const group = ranked.map((r) => r.supplier);
  const places = (list) => list.map((r) => ({ name: r.supplier.name, total: r.total }));
  // Two that share a place have no order, so only pairs that swap or stop being equal count.
  const flips = (before, after) => {
    const now = new Map(after.map((p) => [p.name, p.total]));
    return before.some((a, i) => before.slice(i + 1).some((b) => side(a.total - b.total) !== side(now.get(a.name) - now.get(b.name))));
  };
  const side = (gap) => (Math.abs(gap) <= SAME ? 0 : Math.sign(gap));
  return group.flatMap((gone) => {
    const before = places(ranked).filter((p) => p.name !== gone.name);
    const after = places(rank(group.filter((s) => s !== gone), settings).ranked);
    return flips(before, after) ? [{ without: gone.name, order: after.map((p) => p.name) }] : [];
  });
}

/**
 * How far one weight can move, with the others keeping their proportions, before someone else comes first.
 * Totals are straight lines in the weight, so the limits are exact. Returns { from, to, below, above } or null when first place is shared.
 */
export function weightRange(suppliers, settings, criterion) {
  const { ranked } = rank(suppliers, settings);
  if (ranked.length < 2 || ranked[1].rank === 1) return null;
  const others = CRITERIA.filter((c) => c !== criterion);
  const rest = others.reduce((sum, c) => sum + settings.weights[c], 0);
  // With all the weight on this one, nobody knows the proportions of the others.
  if (!rest) return null;
  // A lead time that is missing while its weight is 0 leaves nothing to move.
  if (ranked.some((r) => r.ratios[criterion] === null)) return null;
  const line = (r) => ({ name: r.supplier.name, own: r.ratios[criterion] * 100, other: others.reduce((sum, c) => sum + (settings.weights[c] ? (settings.weights[c] / rest) * r.ratios[c] * 100 : 0), 0) });
  const [first, ...followers] = ranked.map(line);
  let [from, to, below, above] = [0, 100, null, null];
  for (const f of followers) {
    // gap(w) = w × (own gap) + (1 − w) × (gap in the others), zero at w = other / (other − own)
    const own = first.own - f.own;
    const other = first.other - f.other;
    if (own < -SAME) { const w = (other / (other - own)) * 100; if (w < to) [to, above] = [w, f.name]; }
    if (other < -SAME) { const w = (other / (other - own)) * 100; if (w > from) [from, below] = [w, f.name]; }
  }
  return { from, to, below, above };
}

// ---------- total landed cost ----------
/** Per unit and in total, lowest first. Defects are paid for like good parts, and each costs `defectCost` on top. */
export function landedCosts(suppliers, { quantity, defectCost }) {
  const inside = suppliers.filter((s) => s.included);
  const list = inside.filter((s) => defectPercent(s) !== null).map((supplier) => {
    const bad = (defectPercent(supplier) / 100) * quantity;
    const parts = { price: supplier.price * quantity, freight: supplier.freight * quantity, other: (supplier.other ?? 0) * quantity, defects: bad * defectCost };
    const total = parts.price + parts.freight + parts.other + parts.defects;
    return { supplier, parts, bad, total, unit: total / quantity };
  }).sort(byCost);
  list.forEach((r) => { r.more = r.total - list[0].total; });
  return { list, unknown: inside.filter((s) => defectPercent(s) === null) };
}
const byCost = (a, b) => (Math.abs(a.total - b.total) > 1e-6 ? a.total - b.total : a.supplier.name.localeCompare(b.supplier.name, 'en'));

/**
 * The cost per defect at which two suppliers cost the same. Above it, the one with fewer defects is cheaper.
 * Null when no such cost above 0 exists.
 */
export function evenDefectCost(a, b) {
  const fixed = (s) => s.price + s.freight + (s.other ?? 0);
  const gap = (defectPercent(b) - defectPercent(a)) / 100;
  const cost = (fixed(a) - fixed(b)) / gap;
  return gap && cost > 0 ? cost : null;
}

/** Rates so far apart that percent and parts per million may have been mixed up. Returns [lowest, highest] or null. */
export function unitsLookMixed(suppliers) {
  const rates = suppliers.filter((s) => s.included && defectPercent(s) > 0).sort((a, b) => defectPercent(a) - defectPercent(b));
  return rates.length > 1 && defectPercent(rates.at(-1)) / defectPercent(rates[0]) >= 1000 ? [rates[0], rates.at(-1)] : null;
}
