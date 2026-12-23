// The rating guide. These words were written for this tool. They are not the scales of a published handbook.
const scale = (name, question, lines) => ({ name, question, words: Object.fromEntries(lines.map((words, i) => [10 - i, words])) });

export const SCALES = {
  s: scale('Severity', 'How bad is the effect if it happens?', [
    'Someone could be badly hurt',
    'Someone could be hurt, or a law or safety rule is broken',
    'The product does not work, or the whole run is scrapped',
    'The product works badly, or much of the run is scrapped',
    'It works, but slower or less comfortably, or the run is reworked off the line',
    'An annoyance that brings complaints, or parts are reworked at the station',
    'A flaw that people see or hear, but use is normal',
    'A small flaw that takes a second look to find',
    'Only measuring shows it; nobody using it can tell',
    'No effect on anyone, here or later',
  ]),
  o: scale('Occurrence', 'How often does this cause make it happen?', [
    'On nearly every part',
    'Many times a shift',
    'About once a shift',
    'Most weeks, on several days',
    'About once a week',
    'About once a month',
    'A few times a year',
    'About once a year',
    'Once in several years',
    'Never seen, and the process rules it out',
  ]),
  d: scale('Detection', 'How sure are today’s controls to catch it? A high number means it is likely to slip through.', [
    'Nothing looks for it',
    'Found only by luck or an occasional spot check',
    'Someone looks for it by eye, later in the process',
    'The operator looks for it by eye at this step',
    'A few parts are measured by hand',
    'Every part is measured by hand before it moves on',
    'A tester checks every part, later in the process',
    'A machine checks every part at this step and stops a bad one',
    'A sensor catches the cause before a bad part is made',
    'The part or tool won’t let it happen',
  ]),
};
