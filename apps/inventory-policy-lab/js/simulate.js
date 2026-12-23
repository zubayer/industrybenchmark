// Day-by-day inventory simulation. Pure functions, no dependencies on the page.
//
// How a day works: demand is spread evenly through the day. That lets the (s, Q) policy order at the
// moment stock crosses the reorder point, which is what "continuous review" and its formula assume.
// (Checking only at closing time would order late, by about half a day of demand on average.)
// Demand that finds an empty shelf is lost, not back-ordered.
import { orderUpTo, reorderPoint } from './inventory.js';
import { normalSampler, seededRandom } from './stats.js';

export const SIM_DAYS = 365;
const EPS = 1e-7;

/** Daily demand, normal and cut off at zero. */
export function demandSeries(item, days, seed) {
  const draw = normalSampler(seededRandom(seed));
  return Array.from({ length: days }, () => Math.max(0, item.demand + item.demandSd * draw()));
}

/** Lead time for each successive order, normal and cut off at zero. */
function leadTimeSource(item, seed) {
  const draw = normalSampler(seededRandom((seed ^ 0x9e3779b9) >>> 0));
  return () => Math.max(0, item.leadTime + item.leadTimeSd * draw());
}

/**
 * Run one policy over a demand series.
 * policy: { type: 'sQ', reorderPoint, quantity } or { type: 'RS', reviewDays, level }
 * The first `warmup` days fill the pipeline and are left out of the results.
 */
export function runPolicy({ policy, demands, nextLeadTime, warmup = 0 }) {
  const continuous = policy.type === 'sQ';
  if (continuous) {
    if (!(policy.quantity > 0)) throw new RangeError('Order quantity must be more than 0.');
    if (!(policy.reorderPoint >= 0)) throw new RangeError('Reorder point must be 0 or more.');
  } else if (!(Number.isInteger(policy.reviewDays) && policy.reviewDays > 0 && policy.level > 0)) {
    throw new RangeError('Review period must be a whole number of days, 1 or more.');
  }

  let onHand = continuous ? policy.reorderPoint + policy.quantity : policy.level;
  let onOrder = 0;
  let shortThisCycle = false;
  const pipeline = []; // { due, quantity }, earliest first
  const log = [];
  const total = { demand: 0, sold: 0, stockTime: 0, orders: 0, stockoutDays: 0, cycles: 0, goodCycles: 0 };

  for (let day = 0; day < demands.length; day++) {
    const demand = demands[day];
    const opening = onHand;
    let clock = day;
    let sold = 0;
    let received = 0;
    let ordered = 0;
    let orders = 0;
    let stockTime = 0;
    let cycles = 0;
    let goodCycles = 0;

    const place = (quantity) => {
      const due = clock + nextLeadTime();
      let i = pipeline.length;
      while (i > 0 && pipeline[i - 1].due > due) i--;
      pipeline.splice(i, 0, { due, quantity });
      onOrder += quantity;
      ordered += quantity;
      orders++;
    };

    if (!continuous && day % policy.reviewDays === 0) {
      const quantity = policy.level - onHand - onOrder;
      if (quantity > EPS) place(quantity);
    }

    const end = day + 1;
    for (;;) {
      while (pipeline.length && pipeline[0].due <= clock + 1e-12) {
        const { quantity } = pipeline.shift();
        onHand += quantity;
        onOrder -= quantity;
        received += quantity;
        cycles++;
        if (!shortThisCycle) goodCycles++;
        shortThisCycle = false;
      }
      if (continuous && onHand + onOrder <= policy.reorderPoint + EPS) {
        place(policy.quantity);
        continue; // a zero lead time order arrives at once
      }
      if (clock >= end) break;

      // Move to whichever comes first: end of day, a delivery, an empty shelf or the reorder point.
      let step = end - clock;
      if (pipeline.length) step = Math.min(step, pipeline[0].due - clock);
      if (demand > 0 && onHand > 0) {
        step = Math.min(step, onHand / demand);
        if (continuous) step = Math.min(step, (onHand + onOrder - policy.reorderPoint) / demand);
      }
      const wanted = demand * step;
      const served = Math.min(onHand, wanted);
      if (wanted - served > EPS) shortThisCycle = true;
      stockTime += (onHand - served / 2) * step;
      onHand = onHand - served < 1e-10 ? 0 : onHand - served;
      sold += served;
      clock += step;
      if (end - clock < 1e-12) clock = end;
    }

    if (day < warmup) continue;
    const lost = demand - sold > EPS ? demand - sold : 0;
    total.demand += demand;
    total.sold += demand - lost;
    total.stockTime += stockTime;
    total.orders += orders;
    total.cycles += cycles;
    total.goodCycles += goodCycles;
    if (lost > 0) total.stockoutDays++;
    log.push({ day: day - warmup + 1, opening, received, demand, sold: demand - lost, lost, closing: onHand, ordered, onOrder });
  }

  const days = demands.length - warmup;
  return {
    policy,
    log,
    days,
    demand: total.demand,
    fillRate: total.demand > 0 ? total.sold / total.demand : 1,
    stockoutDays: total.stockoutDays,
    averageOnHand: total.stockTime / days,
    orders: total.orders,
    cycles: total.cycles,
    goodCycles: total.goodCycles,
  };
}

/** Ordering + holding cost, scaled from the simulated days to one working year. */
export function simulatedCost(result, item) {
  const perYear = item.workingDays / result.days;
  const ordering = result.orders * perYear * item.orderCost;
  const holding = result.averageOnHand * item.unitCost * (item.holdingRate / 100);
  return { ordering, holding, total: ordering + holding };
}

/** Policies to compare, with whole-unit settings unless the user typed their own. */
export function buildPolicies(item, { quantity, reorder, reviewDays }) {
  return {
    sQ: { type: 'sQ', quantity, reorderPoint: reorder ?? Math.ceil(reorderPoint(item).reorderPoint - 1e-9) },
    RS: { type: 'RS', reviewDays, level: Math.ceil(orderUpTo(item, reviewDays).level - 1e-9) },
  };
}

/** Run both policies on the same demand. */
export function comparePolicies(item, policies, seed, days = SIM_DAYS) {
  const cycle = Math.max(policies.sQ.quantity / item.demand, policies.RS.reviewDays);
  const warmup = Math.min(3650, Math.ceil(cycle + item.leadTime + 3 * item.leadTimeSd));
  const demands = demandSeries(item, warmup + days, seed);
  const run = (policy) => {
    const result = runPolicy({ policy, demands, warmup, nextLeadTime: leadTimeSource(item, seed) });
    return { ...result, cost: simulatedCost(result, item) };
  };
  return { sQ: run(policies.sQ), RS: run(policies.RS), warmup };
}

/** Average many simulated years, because one year holds only a handful of order cycles. */
export function longRun(item, policies, seed, years = 200) {
  const sums = {};
  for (let i = 0; i < years; i++) {
    const both = comparePolicies(item, policies, (seed + i * 7919) >>> 0);
    for (const key of ['sQ', 'RS']) {
      const r = both[key];
      const s = (sums[key] ??= { fillRate: 0, averageOnHand: 0, orders: 0, stockoutDays: 0, cost: 0, cycles: 0, goodCycles: 0 });
      s.fillRate += r.fillRate / years;
      s.averageOnHand += r.averageOnHand / years;
      s.orders += r.orders / years;
      s.stockoutDays += r.stockoutDays / years;
      s.cost += r.cost.total / years;
      s.cycles += r.cycles;
      s.goodCycles += r.goodCycles;
    }
  }
  for (const s of Object.values(sums)) s.cycleService = s.cycles ? s.goodCycles / s.cycles : null;
  return { ...sums, years };
}
