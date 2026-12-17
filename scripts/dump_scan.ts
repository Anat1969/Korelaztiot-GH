// Writes what the discovery engine finds on each unit size, for scripts/audit_engine.py to recompute independently.
// Run: npx tsx scripts/dump_scan.ts <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { scan } from '../src/lib/discover';
import { MATRIX_KEYS } from '../src/lib/variables';
import { CONFOUNDERS, DRIVER_ORDER, FAMILY_OF, KNOWN, TRIVIAL, URBAN_ALIAS, URBAN_KEYS, ZONE_LEVEL } from '../src/lib/config';
import type { Unit, UnitType } from '../src/lib/data';

const ALL: UnitType[] = ['quarters', 'h3-8', 'h3-9'];
const S = Object.fromEntries(ALL.map(k => [k, JSON.parse(readFileSync(`public/data/units-${k}.json`, 'utf8')) as Unit[]])) as Record<UnitType, Unit[]>;
const out: Record<string, unknown> = { keys: MATRIX_KEYS, urban: URBAN_KEYS };
for (const primary of ALL) {
  const order = [primary, ...ALL.filter(k => k !== primary)];
  out[primary] = scan({ keys: MATRIX_KEYS, families: FAMILY_OF, known: KNOWN, trivial: TRIVIAL, confounders: CONFOUNDERS, urbanKeys: URBAN_KEYS, urbanAlias: URBAN_ALIAS, zoneLevel: ZONE_LEVEL, driverOrder: DRIVER_ORDER,
    scales: order.map(k => ({ key: k, cols: MATRIX_KEYS.map(v => S[k].map(u => u.v[v] ?? null)), coords: S[k].map(u => u.c) })) });
}
writeFileSync(process.argv[2] ?? '/tmp/scan.json', JSON.stringify(out));
