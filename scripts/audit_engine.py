"""Independent audit of the discovery engine: every pair the app reports is recomputed here with SciPy
(Pearson, Spearman, partial correlation beyond urban intensity, effective sample size, p-value, Benjamini-Hochberg q).
Writes public/data/audit.json, which the page "כמה לסמוך" reads. Exits 1 when the engine and SciPy disagree.
Run: npx tsx scripts/dump_scan.ts /tmp/scan.json && python3 scripts/audit_engine.py /tmp/scan.json"""
import json, math, sys
import numpy as np
from scipy import stats

scan = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/scan.json'))
keys, URB = scan['keys'], scan['urban']
meta = json.load(open('public/data/meta.json'))
TOL = dict(r=1e-9, rho=1e-9, beyond=1e-9, q=1e-9, nEff=1.0, p=5e-3)  # nEff and p: ties between equally near neighbours


def moran(a, coords, k=6):
    lat0 = coords[:, 1].mean()
    P = np.c_[coords[:, 0] * 111320 * math.cos(math.radians(lat0)), coords[:, 1] * 110540]
    z = (a - a.mean()) / (a.std() or 1)
    num = 0.0
    for i in range(len(a)):
        d = np.hypot(*(P - P[i]).T)
        d[i] = np.inf
        num += z[i] * z[np.argsort(d, kind='stable')[:k]].mean()
    return num / (z * z).sum()


def partial(x, y, z):
    rx = x - np.polyval(np.polyfit(z, x, 1), z)
    ry = y - np.polyval(np.polyfit(z, y, 1), z)
    return stats.pearsonr(rx, ry)[0]


scales, worst_all, pairs = {}, {k: 0.0 for k in TOL}, 0
for name in ['quarters', 'h3-8', 'h3-9']:
    units = json.load(open(f'public/data/units-{name}.json'))
    coords = np.array([u['c'] for u in units])
    C = {k: np.array([np.nan if u['v'].get(k) is None else u['v'][k] for u in units], float) for k in keys}
    mor = {}
    for k in keys:
        m = ~np.isnan(C[k])
        mor[k] = moran(C[k][m], coords[m]) if m.sum() > 5 else 0
    Z = {k: (C[k] - np.nanmean(C[k])) / (np.nanstd(C[k], ddof=1) or 1) for k in URB}
    worst, pv = {k: 0.0 for k in TOL}, []
    for d in scan[name]:
        x, y = C[d['x']], C[d['y']]
        m = ~np.isnan(x) & ~np.isnan(y)
        xs, ys = x[m], y[m]
        r, rho = stats.pearsonr(xs, ys)[0], stats.spearmanr(xs, ys)[0]
        pp = max(0, mor[d['x']]) * max(0, mor[d['y']])
        ne = max(3, min(len(xs), len(xs) * (1 - pp) / (1 + pp)))
        ps = 2 * stats.t.sf(abs(r) * math.sqrt((ne - 2) / (1 - r * r)), ne - 2)
        with np.errstate(all='ignore'):
            urb = np.nanmean(np.array([Z[k] for k in URB if k not in (d['x'], d['y'])]), axis=0)
        mm = m & ~np.isnan(urb)
        by = partial(x[mm], y[mm], urb[mm]) if mm.sum() >= 12 else r
        for k, v in dict(r=r - d['r'], rho=rho - d['rho'], beyond=by - d['beyond'], nEff=ne - d['nEff'], p=ps - d['pSpatial']).items():
            worst[k] = max(worst[k], abs(v))
        pv.append(d['hidden']['p'] if d['kind'] == 'hidden' else d['pBeyond'])
    q = stats.false_discovery_control(np.array(pv), method='bh')
    worst['q'] = float(np.max(np.abs(q - np.array([d['q'] for d in scan[name]]))))
    found = [d for d in scan[name] if d['q'] < 0.1 and d['crossFamily']]
    scales[name] = dict(units=len(units), pairs=len(scan[name]), found=len(found), consistent=sum(1 for d in found if d['consistent']), thin=sum(1 for d in found if d['thin']))
    pairs += len(scan[name])
    for k in TOL:
        worst_all[k] = max(worst_all[k], worst[k])

ok = all(worst_all[k] <= TOL[k] for k in TOL)
audit = dict(date=str(meta['generated'])[:10], scipy=__import__('scipy').__version__, pairs=pairs, ok=ok,
             max_diff=float(f"{max(worst_all[k] for k in ['r', 'rho', 'beyond', 'q']):.1e}"), scales=scales)
json.dump(audit, open('public/data/audit.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps(audit, ensure_ascii=False))
sys.exit(0 if ok else 1)
