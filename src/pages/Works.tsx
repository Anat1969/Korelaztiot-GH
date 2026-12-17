import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router';
import VerbHead from '../components/VerbHead';
import Rich from '../components/Rich';
import MiniMap from '../components/MiniMap';
import MiniScatter from '../components/MiniScatter';
import { toast } from '../components/Toast';
import { column, loadMeta, type Meta, type UnitType } from '../lib/data';
import { loadScales, type Scales } from '../lib/engine';
import { buildOutputs, CHAINS, KINDS, KIND_ORDER, LEVELS, type Built, type Chain, type Level, type Output } from '../lib/outputs';
import { quantileColors, topicRamp, topicOf } from '../lib/color';
import { VAR } from '../lib/variables';
import { pairsOf } from '../lib/stats';
import { downloadPdf, fitSheet } from '../lib/sheetPdf';

const CHAIN_ORDER: Chain[] = ['sea', 'street', 'plan'];
const UNIT_NAME: Record<UnitType, string> = { quarters: 'רובע', 'h3-8': 'משושה של 0.7 קמ"ר', 'h3-9': 'משושה של 0.1 קמ"ר' };

/** Works: the page that speaks to the urge to make. Three questions about Ashdod, each thought through four ways. */
export default function Works() {
  const [sp, setSp] = useSearchParams();
  const [S, setS] = useState<Scales | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  useEffect(() => { loadScales().then(setS).catch(() => {}); loadMeta().then(setMeta).catch(() => {}); }, []);
  const built = useMemo<Built | null>(() => (S && meta ? buildOutputs(S, meta) : null), [S, meta]);
  const open = built?.outputs.find(o => o.id === sp.get('o')) ?? null;
  const show = (id: string | null) => setSp(p => { const n = new URLSearchParams(p); if (id) n.set('o', id); else n.delete('o'); return n; });

  const facts = built ? built.outputs.reduce((s, o) => s + o.sections.reduce((t, x) => t + x.blocks.filter(b => b.level === 'fact').length, 0), 0) : 0;
  // the headline is a function of the data: counts come from what was built today
  const line = built
    ? `**${CHAIN_ORDER.length} שאלות** על אשדוד, כל אחת ב-**${KIND_ORDER.length} דרכי חשיבה**. ==${facts} עובדות, לכל אחת מקור==, והמספרים מחושבים מהשכבות של היום.`
    : 'שלוש שאלות על אשדוד, כל אחת בארבע דרכי חשיבה.';

  return (
    <div className="page">
      <VerbHead verb="יצירות" line={line} />
      <div className="works-head" aria-hidden={!built}>
        {KIND_ORDER.map((k, i) => (
          <div key={k} className={`works-col kind-${k}`}>
            <b>{KINDS[k].name}</b><span>{KINDS[k].verb} · {KINDS[k].how}</span>
            {i < KIND_ORDER.length - 1 && <i aria-hidden>←</i>}
          </div>
        ))}
      </div>
      {!built && <div className="muted">טוען את השכבות</div>}
      {built && CHAIN_ORDER.map(c => (
        <section key={c} className="works-chain" data-testid="chain" aria-label={CHAINS[c].name}>
          <h2 className="works-chain-name"><b>{CHAINS[c].name}</b><span>{CHAINS[c].line}</span></h2>
          <div className="cards works-grid" style={{ ['--rows' as string]: 4 }}>
            {KIND_ORDER.map(k => {
              const o = built.outputs.find(x => x.chain === c && x.kind === k)!;
              return (
                <button key={o.id} className={`card pad fade work-card kind-${k}`} onClick={() => show(o.id)} data-testid="work-card" aria-label={`${KINDS[k].name}: ${o.title}`}>
                  <span className="mono small muted">{KINDS[k].name} · {o.minutes} דק' קריאה{o.form ? ` · ${o.form}` : ''}</span>
                  <h3 className="insight-line">{o.title}</h3>
                  <Rich as="p" className="explain">{`==${o.insight}==`}</Rich>
                  <span className="work-levels" aria-label="רמות הידע בתוצר">{levelCounts(o).map(([l, n]) => <span key={l} className={`lv lv-${l}`}>{n} {LEVELS[l].name}</span>)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {built && (
        <aside className="card pad works-next" data-testid="works-forge">
          <div>
            <div className="eyebrow">לכל קשר שהמכונה מצאה אפשר לפתוח גיליון</div>
            <Rich as="p" className="explain">{'בדף **ידיעה** בוחרים קשר, ובדף **הבנה** רואים אותו על המפה, עם ציון אמינות. ==התוצרים כאן נכתבו מתוך שלושה כאלה==.'}</Rich>
          </div>
          <Link className="btn" to="/know">לקשרים שהמכונה מצאה</Link>
        </aside>
      )}
      {open && built && S && <Sheet o={open} built={built} S={S} onClose={() => show(null)} onOpen={show} />}
    </div>
  );
}

function levelCounts(o: Output): [Level, number][] {
  const n: Record<Level, number> = { fact: 0, interp: 0, hypo: 0, imagine: 0 };
  for (const s of o.sections) for (const b of s.blocks) n[b.level]++;
  return (Object.keys(n) as Level[]).filter(l => n[l]).map(l => [l, n[l]]);
}

function Sheet({ o, built, S, onClose, onOpen }: { o: Output; built: Built; S: Scales; onClose: () => void; onOpen: (id: string) => void }) {
  const page = useRef<HTMLDivElement>(null);
  const dlg = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const onePage = o.kind === 'article' || o.kind === 'work';
  const from = built.outputs.find(x => x.id === o.derivedFrom), next = built.outputs.find(x => x.id === o.next);
  const order = o.sources;
  const refNo = (id: string) => order.indexOf(id) + 1;

  useLayoutEffect(() => {
    const n = page.current;
    if (!n) return;
    const fit = () => { if (onePage) fitSheet(n); else n.style.setProperty('--fit', '1'); };
    fit();
    document.fonts?.ready.then(fit);
    dlg.current?.scrollTo({ top: 0 });
  }, [o.id, onePage]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    document.body.classList.add('sheet-open');
    return () => { removeEventListener('keydown', key); document.body.classList.remove('sheet-open'); };
  }, [onClose]);

  async function pdf() {
    if (!page.current) return;
    setBusy(true);
    try { await downloadPdf(page.current, `קורלציות-${KINDS[o.kind].name}-${o.title.replace(/[^\u0590-\u05ff\w]+/g, '-').slice(0, 40)}`); toast('הקובץ ירד'); }
    catch { toast('ההורדה נכשלה. אפשר להדפיס ולשמור כ-PDF'); }
    setBusy(false);
  }
  async function share() {
    try { await navigator.clipboard.writeText(location.href); toast('הקישור לתוצר הועתק'); } catch { toast(location.href); }
  }

  // the sheet is mounted on <body>: the page fades in with an animation, and an animated parent would trap a fixed layer inside it
  return createPortal(
    <div className="sheet-wrap" ref={dlg} role="dialog" aria-modal="true" aria-label={`${KINDS[o.kind].name}: ${o.title}`} data-testid="sheet" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-bar">
        <button className="btn" onClick={pdf} disabled={busy} data-testid="sheet-pdf">{busy ? 'מכין קובץ' : 'הורדה כ-PDF'}</button>
        <button className="btn ghost" onClick={() => window.print()}>הדפסה</button>
        <button className="btn ghost" onClick={share}>שיתוף</button>
        {next && <button className="btn ghost" onClick={() => onOpen(next.id)} data-testid="sheet-next">להפוך ל{KINDS[next.kind].name}</button>}
        <button className="btn quiet" onClick={onClose} title="חזרה לכל היצירות">סגירה</button>
      </div>
      <article className={`sheet kind-${o.kind}${onePage ? ' one-page' : ''}`} ref={page} dir="rtl">
        <header className="sheet-strip">
          <b>{KINDS[o.kind].name}</b>
          <span>{KINDS[o.kind].how}</span>
          <span>{KINDS[o.kind].who}</span>
          <span>{o.minutes} דק' קריאה</span>
          {from ? <button className="sheet-from" onClick={() => onOpen(from.id)}>התפתח מה{KINDS[from.kind].name}: {from.title}</button> : <span>נקודת המוצא של השרשרת</span>}
        </header>
        {!o.holds && <p className="tone tone-mid sheet-stale">הנתונים התעדכנו מאז שהסיפור נכתב, והקשר נחלש. המספרים למטה הם של היום.</p>}
        <h1>{o.title}</h1>
        <Rich as="p" className="sheet-lead">{o.lead}</Rich>
        <Figure o={o} S={S} />
        <div className="sheet-body">
          {o.sections.map(s => (
            <section key={s.head}>
              <h2>{s.head}</h2>
              {s.blocks.map((b, i) => (
                <p key={i} className={`blk blk-${b.level}`}>
                  <span className={`lv lv-${b.level}`} title={LEVELS[b.level].about}>{LEVELS[b.level].name}</span>
                  <Rich>{b.text}</Rich>
                  {b.refs?.length ? <sup className="refs" aria-label="מקורות">{b.refs.map(r => refNo(r)).sort((a, z) => a - z).join(',')}</sup> : null}
                </p>
              ))}
            </section>
          ))}
        </div>
        <p className="sheet-insight"><mark className="insight">{o.insight}</mark></p>
        <p className="sheet-question"><span className="mono small muted">השאלה שנשארת פתוחה</span>{o.question}</p>
        <footer className="sheet-sources">
          <span className="mono">מקורות</span>
          <ol>
            {order.map(id => { const s = built.sources[id]; return (
              <li key={id}>{s.url && !s.url.startsWith('/') ? <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title}
                {s.quotes && <span className="quote" dir="ltr"> “{s.quotes[s.quotes.length - 1]}” (אומת מילה במילה)</span>}</li>
            ); })}
          </ol>
          <span className="sheet-sign">קורלציות · עיריית אשדוד · korelaztiot.vercel.app</span>
        </footer>
      </article>
    </div>,
    document.body,
  );
}

/** The graphic follows the kind of thinking: two layers for a story, three unit sizes for a verdict, a cloud of points for a question, a haiku for a work. */
function Figure({ o, S }: { o: Output; S: Scales }) {
  const [x, y] = o.pair;
  const units = S[o.scale];
  const X = VAR[x], Y = VAR[y];
  if (o.kind === 'work' && o.haiku) {
    return <figure className="fig fig-haiku" data-testid="fig"><blockquote>{o.haiku.map(l => <span key={l}>{l}</span>)}</blockquote><figcaption><span className="lv lv-imagine">דמיון</span> הייקו של היצירה</figcaption></figure>;
  }
  if (o.kind === 'paper' && o.evidence && o.certainty) {
    const lv = o.certainty.level === 'מבוסס' ? 'good' : o.certainty.level === 'סביר' ? 'mid' : 'bad';
    const bar = (v: number, cls: string) => (
      <span className="ev-track"><i className={cls} style={{ insetInlineStart: v < 0 ? `${50 + v * 50}%` : '50%', width: `${Math.abs(v) * 50}%` }} /><em style={{ insetInlineStart: '50%' }} /></span>
    );
    return (
      <figure className="fig fig-evidence" data-testid="fig" dir="ltr">
        <div className="ev" dir="rtl">
          <div className="ev-head"><span /><span>כפי שנמדד</span><span>{o.control ? `באותו ${VAR[o.control].short}` : 'כפי שנמדד'}</span></div>
          {o.evidence.map(e => (
            <div className="ev-row" key={e.label}>
              <span className="ev-name">{e.label}<small>{e.n} יחידות</small></span>
              <span className="ev-cell" dir="ltr">{bar(e.raw, 'raw')}<bdi className="num">{e.raw.toFixed(2)}</bdi></span>
              <span className="ev-cell" dir="ltr">{bar(e.held, Math.abs(e.held) >= 0.3 ? 'held strong' : 'held')}<bdi className="num">{e.held.toFixed(2)}</bdi></span>
            </div>
          ))}
        </div>
        <div className="certainty" dir="rtl" data-testid="certainty">
          <span className="mono small muted">מד ודאות</span>
          <div className="cert-steps">{(['לא מוכרע', 'סביר', 'מבוסס'] as const).map(l => <span key={l} className={l === o.certainty!.level ? `on tl tl-${lv}` : ''}>{l}</span>)}</div>
          <Rich as="p" className="hint">{o.certainty.why}</Rich>
        </div>
        <figcaption dir="rtl"><b>איך לקרוא:</b> כל פס הוא עוצמת הקשר בין {X.short} ל{/^[A-Za-z0-9]/.test(Y.short) ? '-' : ''}{Y.short}, מ-<bdi>-1</bdi> עד <bdi>1</bdi>. שמאלה מהקו: כשאחד עולה, השני יורד. פס כהה: חזק מספיק כדי להישען עליו.</figcaption>
      </figure>
    );
  }
  if (o.kind === 'essay') {
    const p = pairsOf(column(units, x), column(units, y));
    return (
      <figure className="fig fig-scatter" data-testid="fig">
        <MiniScatter xs={p.xs} ys={p.ys} color={topicOf(y).hue} title={`${X.name} מול ${Y.name}`} />
        <figcaption><b>איך לקרוא:</b> כל נקודה היא {UNIT_NAME[o.scale]}. ימינה: יותר {X.short}. למעלה: יותר {Y.short}. הקו הוא הכיוון הכללי, כפי שנמדד, בלי להתחשב בשום דבר אחר.</figcaption>
      </figure>
    );
  }
  return (
    <figure className="fig fig-maps" data-testid="fig">
      <div className="fig-pair">
        {[x, y].map(k => (
          <div key={k}>
            <MiniMap units={units} colors={quantileColors(column(units, k), topicRamp(k))} title={VAR[k].name} />
            <span className="mini-legend"><i style={{ background: `linear-gradient(90deg, ${topicRamp(k).join(',')})` }} />{VAR[k].name}: מבהיר (מעט) לכהה (הרבה)</span>
          </div>
        ))}
      </div>
      <figcaption><b>איך לקרוא:</b> אותה עיר, שתי שכבות. כל צורה היא {UNIT_NAME[o.scale]}. איפה ששתי המפות כהות באותו מקום, השכבות הולכות יחד.</figcaption>
    </figure>
  );
}
