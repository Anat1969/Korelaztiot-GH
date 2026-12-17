// The four outputs (article, paper, essay, work) are built from the real layers: every rule of the standard is a test.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildOutputs, checkOutputs, certaintyOf, KIND_ORDER } from '../src/lib/outputs';
import { scan, supportOf, THIN_SUPPORT } from '../src/lib/discover';
import { MATRIX_KEYS } from '../src/lib/variables';
import { CONFOUNDERS, DRIVER_ORDER, FAMILY_OF, KNOWN, TRIVIAL, URBAN_ALIAS, URBAN_KEYS, ZONE_LEVEL } from '../src/lib/config';
import type { Unit, UnitType } from '../src/lib/data';

const load = (k: UnitType): Unit[] => JSON.parse(readFileSync(`public/data/units-${k}.json`, 'utf8'));
const S = { quarters: load('quarters'), 'h3-8': load('h3-8'), 'h3-9': load('h3-9') } as Record<UnitType, Unit[]>;
const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));
const built = buildOutputs(S, meta);

describe('four outputs', () => {
  it('three of each kind, twelve in all', () => {
    for (const k of KIND_ORDER) expect(built.outputs.filter(o => o.kind === k).length).toBe(3);
    expect(built.outputs.length).toBe(12);
  });
  it('no fact without a source, no imagination outside a work, every chain complete', () => {
    expect(checkOutputs(built)).toEqual([]);
  });
  it('every chain runs article, paper, essay, work', () => {
    for (const a of built.outputs.filter(o => o.kind === 'article')) {
      const kinds = [a.kind];
      for (let o = a; o.next;) { o = built.outputs.find(x => x.id === o.next)!; kinds.push(o.kind); }
      expect(kinds).toEqual(KIND_ORDER);
    }
  });
  it('the stories still hold on the current data', () => {
    expect(built.outputs.filter(o => !o.holds).map(o => o.id)).toEqual([]);
  });
  it('a paper is never surer than its evidence', () => {
    expect(certaintyOf([-0.5, -0.08, -0.12])).toBe('סביר');
    expect(certaintyOf([0.5, 0.4, 0.1])).toBe('מבוסס');
    expect(certaintyOf([0.5, -0.4, 0.1])).toBe('לא מוכרע');
    expect(certaintyOf([0.1, 0.05, 0.2])).toBe('לא מוכרע');
  });
});

describe('thin evidence', () => {
  const order: UnitType[] = ['h3-8', 'quarters', 'h3-9'];
  const res = scan({ keys: MATRIX_KEYS, families: FAMILY_OF, known: KNOWN, trivial: TRIVIAL, confounders: CONFOUNDERS, urbanKeys: URBAN_KEYS, urbanAlias: URBAN_ALIAS, zoneLevel: ZONE_LEVEL, driverOrder: DRIVER_ORDER,
    scales: order.map(k => ({ key: k, cols: MATRIX_KEYS.map(v => S[k].map(u => u.v[v] ?? null)), coords: S[k].map(u => u.c) })) });
  it('counts the units that carry a relation', () => {
    expect(supportOf([0, 0, 0, 0, 2, 5])).toBe(2);
    expect(supportOf([1, 2, 3, 4])).toBe(3);
  });
  it('a relation that rests on a handful of places is flagged and ranked down', () => {
    const thin = res.filter(d => d.thin);
    expect(thin.length).toBeGreaterThan(0);
    for (const d of thin) expect(d.support).toBeLessThan(THIN_SUPPORT);
  });
  it('a layer given per planning zone counts zones, not units', () => {
    const d = res.find(x => x.x === 'plan_density' && x.y === 'ndvi')!;
    expect(d.support).toBeLessThan(THIN_SUPPORT);
    expect(d.thin).toBe(true);
  });
  it('"more buildings, more streets" is not a discovery', () => {
    expect(res.some(d => d.x === 'bld_density' && d.y === 'street_density')).toBe(false);
  });
});
