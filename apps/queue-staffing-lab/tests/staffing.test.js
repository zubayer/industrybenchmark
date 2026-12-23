import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smallestStable } from '../js/queue.js';
import { EXTRA_ROWS, MAX_SERVERS, recommend, staffingRow, staffingTable } from '../js/staffing.js';

const minutes = (value) => value / 60;

test('known value: 6 arrivals, 4 services an hour, average wait of 5 minutes or less', () => {
  // By hand, load a = 1.5:
  //   2 servers: Wq = 9/28 h = 19.3 minutes, too long.
  //   3 servers: 1/P0 = 1 + 1.5 + 1.125 + 0.5625 / 0.5 = 4.75, P(wait) = 1.125 / 4.75 = 0.23684,
  //              Wq = 0.23684 / (12 − 6) h = 2.37 minutes, good.
  const targets = { wait: minutes(5), within: minutes(5), share: 0.5 };
  assert.equal(recommend(6, 4, targets), 3);
  assert.ok(Math.abs(staffingRow(6, 4, 3, targets).Wq * 60 - 2.3684) < 1e-3);
});

test('published call center example needs 14 agents', () => {
  assert.equal(recommend(200, 20, { wait: 1, within: 20 / 3600, share: 0.8 }), 14);
});

test('the recommended count meets both targets and one fewer does not', () => {
  let checked = 0;
  for (const lambda of [0.5, 3, 10, 47, 180, 900]) {
    for (const mu of [0.7, 4, 15, 60]) {
      for (const wait of [0.5, 5, 60]) {
        for (const share of [0.5, 0.8, 0.99]) {
          const targets = { wait: minutes(wait), within: minutes(2), share };
          const c = recommend(lambda, mu, targets);
          if (c === null) {
            assert.equal(staffingRow(lambda, mu, MAX_SERVERS, targets).meetsBoth, false);
            continue;
          }
          assert.ok(staffingRow(lambda, mu, c, targets).meetsBoth);
          if (c > 1) assert.equal(staffingRow(lambda, mu, c - 1, targets).meetsBoth, false);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 150);
});

test('each target can be the one that decides', () => {
  const easyShare = { wait: minutes(2), within: minutes(60), share: 0.5 };
  const easyWait = { wait: minutes(60), within: minutes(1), share: 0.95 };
  const row = (targets) => staffingRow(60, 10, recommend(60, 10, targets) - 1, targets);
  assert.deepEqual([row(easyShare).meetsWait, row(easyShare).meetsShare], [false, true]);
  assert.deepEqual([row(easyWait).meetsWait, row(easyWait).meetsShare], [true, false]);
});

test('the table starts at the fewest stable count and runs 6 further, or to the recommended one', () => {
  const easy = staffingTable(60, 10, { wait: minutes(2), within: minutes(2), share: 0.8 });
  assert.deepEqual(easy.map((r) => r.c), [7, 8, 9, 10, 11, 12, 13]);
  const strict = { wait: minutes(1), within: 0, share: 0.999 };
  const long = staffingTable(100, 2, strict);
  assert.equal(long[0].c, smallestStable(100, 2));
  assert.equal(long.at(-1).c, recommend(100, 2, strict));
  assert.ok(long.length > EXTRA_ROWS + 1);
  for (let i = 1; i < long.length; i++) assert.ok(long[i].Wq < long[i - 1].Wq);
});

test('more than the limit gives no recommendation instead of a wrong one', () => {
  const targets = { wait: 1, within: 1, share: 0.8 };
  assert.equal(recommend(1000, 1, targets), null);
  assert.deepEqual(staffingTable(1000, 1, targets), []);
  assert.equal(staffingTable(198.5, 1, targets).at(-1).c, MAX_SERVERS);
});
