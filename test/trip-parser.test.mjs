import test from 'node:test';
import assert from 'node:assert/strict';
import { locations } from '../catalog.mjs';
import { parseTrip } from '../public/trip-parser.js';

const read = (text, draft = {}) => parseTrip(text, draft, { locations, today: '2026-12-15' });

test('a trip can be completed and corrected across messages', () => {
  const draft = read('From Colombo to Kandy via Sigiriya for three days, sedan with a driver');
  const next = read('tomorrow, two adults and two children', draft);
  assert.deepEqual(next.route, ['Colombo', 'Sigiriya', 'Kandy']);
  assert.equal(next.start, '2026-12-16');
  assert.equal(next.end, '2026-12-18');
  assert.equal(next.passengers, 4);
  assert.equal(next.mode, 'chauffeur');
  assert.equal(read('self-drive SUV for 5 people', next).mode, 'self');
  assert.equal(read('self-drive SUV for 5 people', next).category, 'SUV');
});

test('dates roll into next year and never count as passengers', () => {
  assert.equal(read('for 12 March').passengers, undefined);
  assert.equal(read('12 to 15 March').end, '2027-03-15');
  assert.equal(read('March 12-15').start, '2027-03-12');
  assert.throws(() => read('February 31'));
  assert.throws(() => read('20 people'));
});
