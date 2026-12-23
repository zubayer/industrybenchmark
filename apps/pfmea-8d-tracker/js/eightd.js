// 8D records: the steps, their order, and what each needs before it can be signed off. Pure functions.
// The order and content of the steps follow https://asq.org/quality-resources/eight-disciplines-8d
import { daysBetween } from './dates.js';

export const STEPS = [
  { code: 'D0', name: 'Plan', ask: 'What happened, how urgent is it, and what do you need to solve it?' },
  { code: 'D1', name: 'Build the team', ask: 'Who knows the product and the process? Name the people and their part.' },
  { code: 'D2', name: 'Describe the problem', ask: 'Who, what, where, when, why, how, and how many? Use numbers.' },
  { code: 'D3', name: 'Contain it', ask: 'What keeps bad parts away from the customer until the real fix is in?' },
  { code: 'D4', name: 'Find the root cause', ask: 'How did you show that this is the cause, and not a guess?' },
  { code: 'D5', name: 'Choose the fix and test it', ask: 'Which fix did you choose, and which test shows that it works?' },
  { code: 'D6', name: 'Put the fix in place and check it', ask: 'What changed, since when, and what do the numbers say now?' },
  { code: 'D7', name: 'Prevent it elsewhere', ask: 'Which other lines, procedures and PFMEA lines need the same change?' },
  { code: 'D8', name: 'Thank the team', ask: 'What did the team learn, and how was it recognized?' },
];
export const ROOT = 4;
export const CAUSE_KINDS = ['People', 'Machine', 'Material', 'Method', 'Measurement', 'Environment'];

const blankStep = () => ({ notes: '', owner: '', due: '', done: '' });
export const emptyRecord = () => ({ number: '', title: '', lead: '', opened: '', rows: [], steps: STEPS.map(blankStep), whys: ['', '', '', '', ''], kind: '', root: '', escape: '' });

/** The step to work on, or -1 when all are signed off. */
export const nextStep = (record) => record.steps.findIndex((s) => !s.done);
export const isClosed = (record) => nextStep(record) < 0;
export const signedOff = (record) => record.steps.filter((s) => s.done).length;
export const percent = (record) => Math.round((signedOff(record) / STEPS.length) * 100);
export const stepLate = (step, today) => (!step.done && step.due && step.due < today ? daysBetween(step.due, today) : 0);
export const lateSteps = (record, today) => record.steps.map((step, i) => ({ step, i, late: stepLate(step, today) })).filter((s) => s.late);

/** What stands in the way of the sign-off dates in this record, as { step, field, text }, or null. */
export function problem(record) {
  let before = record.opened;
  let open = null;
  for (const [i, step] of record.steps.entries()) {
    const { code } = STEPS[i];
    if (!step.done) { open ??= code; continue; }
    if (open) return { step: i, field: 'done', text: `Sign off ${open} first. The steps go in order.` };
    if (i === ROOT && !record.root) return { step: i, field: 'root', text: `Write the root cause before you sign off ${code}.` };
    if (!step.notes) return { step: i, field: 'notes', text: `Write what was done before you sign off ${code}.` };
    if (step.done < before) return { step: i, field: 'done', text: i ? `This is before ${STEPS[i - 1].code} was signed off.` : 'This is before the 8D was opened.' };
    before = step.done;
  }
  return null;
}

/**
 * Changes one step. Clearing a sign-off date also clears the later ones, because they rest on it.
 * Returns { record, reopened } or { errors }.
 */
export function changeStep(record, index, { whys, kind, root, escape, ...step }, today) {
  if (step.done && step.done > today) return { errors: { done: 'This date is in the future.' } };
  const reopening = !!record.steps[index].done && !step.done;
  const reopened = reopening ? record.steps.slice(index + 1).filter((s) => s.done).length : 0;
  const steps = record.steps.map((s, i) => (i === index ? { ...s, ...step } : reopening && i > index ? { ...s, done: '' } : s));
  const next = { ...record, steps, ...(index === ROOT && { whys: whys ?? record.whys, kind: kind ?? record.kind, root: root ?? record.root, escape: escape ?? record.escape }) };
  const wrong = problem(next);
  if (!wrong) return { record: next, reopened };
  // A later step can be the one that no longer fits, but the date being typed is what to correct.
  return { errors: wrong.step === index ? { [wrong.field]: wrong.text } : { done: `${STEPS[wrong.step].code} was signed off earlier than this. Check both dates.` } };
}
