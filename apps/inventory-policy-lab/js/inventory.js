// Inventory formulas. Pure functions, no dependencies on the page.
import { inverseNormal } from './stats.js';

export const SERVICE_LEVELS = [90, 95, 97.5, 99, 99.9];

/** Every input: label, unit, limits. The page and the validation both use this list. */
export const FIELDS = {
  demand: { label: 'Average daily demand', unit: 'units per day', min: 0, exclusive: true, max: 1e7 },
  demandSd: { label: 'Daily demand standard deviation', unit: 'units', min: 0, max: 1e7 },
  leadTime: { label: 'Lead time', unit: 'days', min: 0, max: 365 },
  leadTimeSd: { label: 'Lead time standard deviation', unit: 'days', min: 0, max: 100, optional: 0 },
  orderCost: { label: 'Ordering cost', unit: '$ per order', min: 0, exclusive: true, max: 1e7 },
  unitCost: { label: 'Unit cost', unit: '$ per unit', min: 0, exclusive: true, max: 1e7 },
  holdingRate: { label: 'Annual holding cost rate', unit: '% of unit cost', min: 0, exclusive: true, max: 200 },
  serviceLevel: { label: 'Target cycle service level', unit: '%', min: 50, max: 99.99 },
  workingDays: { label: 'Working days per year', unit: 'days', min: 1, max: 366, optional: 365 },
};

/** Check one typed value. Returns { value } or { error }. */
export function checkField(field, raw) {
  const text = String(raw ?? '').trim();
  if (text === '') {
    return 'optional' in field ? { value: field.optional } : { error: `Enter ${field.label.toLowerCase()}.` };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) return { error: `${field.label} must be a number.` };
  if (field.exclusive && value <= field.min) return { error: `${field.label} must be more than ${field.min}.` };
  if (value < field.min) return { error: `${field.label} must be ${field.min} or more.` };
  if (value > field.max) return { error: `${field.label} must be ${field.max.toLocaleString('en-US')} or less.` };
  if (field.integer && !Number.isInteger(value)) return { error: `${field.label} must be a whole number.` };
  return { value };
}

/** Check a whole form. Returns { values, errors }; errors is empty when all is well. */
export function checkFields(fields, raw) {
  const values = {};
  const errors = {};
  for (const [key, field] of Object.entries(fields)) {
    const result = checkField(field, raw[key]);
    if (result.error) errors[key] = result.error;
    else values[key] = result.value;
  }
  return { values, errors };
}

function requirePositive(value, name) {
  if (!(Number.isFinite(value) && value > 0)) throw new RangeError(`${name} must be a number above 0.`);
}
function requireNotNegative(value, name) {
  if (!(Number.isFinite(value) && value >= 0)) throw new RangeError(`${name} must be 0 or more.`);
}

/** Yearly ordering cost + cycle stock holding cost at order quantity Q. */
export function annualCost(annualDemand, orderCost, holdingCost, quantity) {
  requirePositive(annualDemand, 'Annual demand');
  requirePositive(orderCost, 'Ordering cost');
  requirePositive(holdingCost, 'Holding cost');
  requirePositive(quantity, 'Order quantity');
  const ordering = (annualDemand / quantity) * orderCost;
  const holding = (quantity / 2) * holdingCost;
  return { ordering, holding, total: ordering + holding };
}

/** Economic order quantity: sqrt(2 D S / H). */
export function eoq(annualDemand, orderCost, holdingCost) {
  requirePositive(annualDemand, 'Annual demand');
  requirePositive(orderCost, 'Ordering cost');
  requirePositive(holdingCost, 'Holding cost');
  return Math.sqrt((2 * annualDemand * orderCost) / holdingCost);
}

/** Standard deviation of demand over `days` days when the lead time itself also varies. */
export function demandSdOver(days, { demand, demandSd, leadTimeSd = 0 }) {
  requireNotNegative(days, 'Days');
  requirePositive(demand, 'Average daily demand');
  requireNotNegative(demandSd, 'Demand standard deviation');
  requireNotNegative(leadTimeSd, 'Lead time standard deviation');
  return Math.sqrt(days * demandSd ** 2 + demand ** 2 * leadTimeSd ** 2);
}

/** Safety stock and reorder point for continuous review. serviceLevel is in percent. */
export function reorderPoint(item, serviceLevel = item.serviceLevel) {
  const z = inverseNormal(serviceLevel / 100);
  const sigma = demandSdOver(item.leadTime, item);
  const safetyStock = z * sigma;
  const leadTimeDemand = item.demand * item.leadTime;
  return { z, sigma, safetyStock, leadTimeDemand, reorderPoint: leadTimeDemand + safetyStock };
}

/** Order-up-to level for periodic review: stock must cover review period + lead time. */
export function orderUpTo(item, reviewDays, serviceLevel = item.serviceLevel) {
  requirePositive(reviewDays, 'Review period');
  const z = inverseNormal(serviceLevel / 100);
  const sigma = demandSdOver(reviewDays + item.leadTime, item);
  const safetyStock = z * sigma;
  return { z, sigma, safetyStock, level: item.demand * (reviewDays + item.leadTime) + safetyStock };
}

/** All headline results for one item. */
export function analyseItem(item) {
  const annualDemand = item.demand * item.workingDays;
  const holdingCost = item.unitCost * (item.holdingRate / 100);
  const quantity = eoq(annualDemand, item.orderCost, holdingCost);
  const reorder = reorderPoint(item);
  return {
    annualDemand,
    holdingCost,
    eoq: quantity,
    ordersPerYear: annualDemand / quantity,
    cycleDays: quantity / item.demand,
    cost: annualCost(annualDemand, item.orderCost, holdingCost, quantity),
    ...reorder,
    safetyStockCost: reorder.safetyStock * holdingCost,
  };
}

export function serviceLevelTable(item, levels = SERVICE_LEVELS) {
  const holdingCost = item.unitCost * (item.holdingRate / 100);
  return levels.map((level) => {
    const r = reorderPoint(item, level);
    return {
      serviceLevel: level,
      z: r.z,
      safetyStock: r.safetyStock,
      reorderPoint: r.reorderPoint,
      holdingCost: r.safetyStock * holdingCost,
    };
  });
}

/** Points for the cost curve, from 0.25 to 3 times the best quantity. */
export function costCurve(result, orderCost, steps = 56) {
  return Array.from({ length: steps }, (_, i) => {
    const ratio = 0.25 + (i * 2.75) / (steps - 1);
    const quantity = result.eoq * ratio;
    return { ratio, quantity, ...annualCost(result.annualDemand, orderCost, result.holdingCost, quantity) };
  });
}
