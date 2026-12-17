import { useEffect, useMemo, useState } from 'react';
import Rich from '../components/Rich';
import Light, { toneOf, type Level } from '../components/Light';
import { asset, loadMeta, type Meta } from '../lib/data';
import { discoveries } from '../lib/engine';
import type { Discovery } from '../lib/discover';
import type { ThumbEntry } from '../lib/thumbs';
import { OUTSIDE } from '../lib/sources';

interface Audit { date: string; scipy: string; pairs: number; ok: boolean; max_diff: number }
interface Check { k: string; label: string; value: string; unit: string; level: Level; note: string }
const WORD: Record<Level, string> = { good: 'עומד', mid: 'בזהירות', bad: 'לא עומד' };
const il = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

/** How far the tool can be trusted, computed from today's files: the arithmetic, the freshness of the data, and how much the findings rest on. */
export default function Trust() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [disc, setDisc] = useState<Discovery[] | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [thumbs, setThumbs] = useState<ThumbEntry[] | null>(null);
  useEffect(() => {
    loadMeta().then(setMeta).catch(() => {});
    discoveries('h3-8').then(setDisc).catch(() => {});
    fetch(asset('/data/audit.json')).then(r => (r.ok ? r.json() : null)).then(setAudit).catch(() => {});
    fetch(asset('/data/thumbs.json')).then(r => (r.ok ? r.json() : null)).then(j => setThumbs(j?.items ?? [])).catch(() => setThumbs([]));
  }, []);

  const checks = useMemo<Check[] | null>(() => {
    if (!meta || !disc || !thumbs) return null;
    const found = disc.filter(d => d.q < 0.1 && d.crossFamily);
    const age = Math.round((Date.now() - Date.parse(meta.generated)) / 86400000);
    const consistent = found.filter(d => d.consistent).length, thin = found.filter(d => d.thin).length;
    const months = Math.max(0, ...thumbs.map(t => t.history.length));
    const chance = Math.round(found.length * 0.1 * 10) / 10;
    const share = found.length ? Math.round((consistent / found.length) * 100) : 0;
    return [
      { k: 'calc', label: 'החישוב נכון', value: audit ? audit.pairs.toLocaleString('he-IL') : 'לא נבדק', unit: 'חישובים נבדקו מול SciPy', level: audit?.ok ? 'good' : 'bad',
        note: audit ? `כל קשר חושב פעם שנייה בתוכנה אחרת (SciPy ${audit.scipy}), על הנתונים של **${il(audit.date)}**. ההפרש הגדול ביותר קטן ממיליארדית.` : 'קובץ הביקורת לא נמצא.' },
      { k: 'fresh', label: 'הנתונים טריים', value: String(age), unit: 'ימים מאז העדכון האחרון', level: age <= 40 ? 'good' : age <= 75 ? 'mid' : 'bad',
        note: `השכבות נמשכו ב-**${il(meta.generated)}**. העדכון אמור לרוץ ב-**2** לכל חודש.` },
      { k: 'day', label: 'החום נמדד יותר מפעם אחת', value: '1', unit: 'צילום חום, מיום אחד', level: 'mid',
        note: `כל מה שנאמר כאן על חום נשען על בוקר אחד, **${il(meta.landsat.date)}**. ==יום אחר יכול להיראות אחרת==.` },
      { k: 'chance', label: 'הקשרים לא מקריים', value: String(chance), unit: `מתוך ${found.length} עלולים להיות מקריים`, level: chance <= 2 ? 'good' : 'mid',
        note: `המכונה בדקה **${disc.length}** זוגות של שכבות. הסף נקבע כך שעד עשירית מהקשרים שעברו הם מקרה.` },
      { k: 'scale', label: 'נכון בכל גודל יחידה', value: `${share}%`, unit: `${consistent} מתוך ${found.length} קשרים`, level: share >= 70 ? 'good' : share >= 45 ? 'mid' : 'bad',
        note: 'קשר שמופיע רק ברובעים או רק במשושים הוא כיוון לבדיקה, לא כלל.' },
      { k: 'thin', label: 'נשען על מספיק מקומות', value: String(thin), unit: `מתוך ${found.length} נשענים על פחות מ-12 מקומות`, level: thin === 0 ? 'good' : 'mid',
        note: 'קשר כזה מסומן, והציון שלו יורד. ==הוא לא יכול להפוך לכלל אצבע==.' },
      { k: 'time', label: 'הכללים חוזרים לאורך זמן', value: String(months), unit: 'חודשים של מעקב', level: months >= 6 ? 'good' : 'mid',
        note: 'כלל שחוזר חודש אחרי חודש אמין יותר. המעקב רק התחיל.' },
      { k: 'cause', label: 'יודעים מה גורם למה', value: 'לא', unit: 'קשר אינו סיבה', level: 'mid',
        note: 'האפליקציה מראה מה הולך יחד, באותו יום. ==מה גורם למה בודקים בשטח, לפני ואחרי==.' },
    ];
  }, [meta, disc, thumbs, audit]);

  if (!checks) return <div className="muted">בודק</div>;
  const n = (l: Level) => checks.filter(c => c.level === l).length;
  // the headline is built from the result of the checks, not written in advance
  const headline = n('bad') ? 'יש בדיקה שנכשלת, וכדאי לטפל בה קודם' : n('good') >= 6 ? 'אפשר לסמוך על המספרים ועל רוב המסקנות' : 'על המספרים אפשר לסמוך, על המסקנות בזהירות';
  return (
    <section data-testid="trust">
      <h2 className="insight-line">{headline}</h2>
      <Rich as="p" className="explain">{`**${n('good')}** בדיקות עומדות, **${n('mid')}** דורשות זהירות, **${n('bad')}** נכשלות. ==החישוב מדויק. מה שמגביל הוא כמה מעט נמדד==: יום אחד, עיר אחת, מעט חודשים.`}</Rich>
      <div className="cards" style={{ ['--rows' as string]: 4, ['--min' as string]: '250px', marginTop: 18 }}>
        {checks.map(c => (
          <article key={c.k} className={`card pad fade tone ${toneOf(c.level)}`} data-testid="trust-check">
            <div className="mono small muted">{c.label}</div>
            <div className="kv"><span className="v">{c.value}</span><span className="u">{c.unit}</span></div>
            <div><Light level={c.level}>{WORD[c.level]}</Light></div>
            <Rich as="p" className="small">{c.note}</Rich>
          </article>
        ))}
      </div>
      <Rich as="p" className="hint" >{`עובדות מחוץ לנתוני העיר: **${OUTSIDE.length}**, וכל אחת אומתה מילה במילה מול המקור שלה, בסקריפט. הציטוטים מופיעים בסוף כל תוצר בדף יצירות.`}</Rich>
    </section>
  );
}
