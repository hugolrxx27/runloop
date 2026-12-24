import { expect, it } from 'vitest';
import { monthOf } from '../src/lib/stats';
import { first } from '../src/lib/format';
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
it('range chaque course à son vrai jour, sans rien inventer', () => {
  const runs = [{ at: at(2026, 12, 1, 0), distance: 5000 }, { at: at(2026, 12, 31, 23), distance: 3000 }, { at: at(2026, 12, 31, 7), distance: 1000 }, { at: at(2026, 11, 30, 23), distance: 9000 }];
  const m = monthOf(runs, at(2026, 12, 24), 0, 1);
  expect([m.days.length, m.lead, m.count, m.metres]).toEqual([31, 1, 3, 9000]);
  expect([m.days[0].metres, m.days[30].metres, m.days[14].runs.length]).toEqual([5000, 4000, 0]);
  expect(monthOf(runs, at(2026, 12, 24), 1, 7)).toMatchObject({ count: 1, metres: 9000, lead: 0 });
  expect(monthOf(runs, at(2026, 1, 31), 11, 1).days.length).toBe(28);
  expect(monthOf([], at(2028, 2, 5)).days.length).toBe(29);
});
it('écrit le premier du mois comme en français', () => {
  expect(first('1 avril')).toBe('1er avril'); expect(first('dim. 1 avr.')).toBe('dim. 1er avr.');
  expect(first('11 avril')).toBe('11 avril'); expect(first('21 déc.')).toBe('21 déc.');
});
