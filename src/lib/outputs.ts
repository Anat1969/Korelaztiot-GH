// Four kinds of output, four ways of thinking (anat-outputs): article (investigation), paper (analysis),
// essay (open inquiry), work (grounded imagination). Three chains, each running article -> paper -> essay -> work.
// The stories are written by hand; every number in them is computed from the layers at load time,
// so a monthly data refresh updates the texts, and a story that no longer holds says so.
import { column, type Meta, type Unit, type UnitType } from './data';
import { pearson, partial, ols } from './stats';
import { NON_RESIDENTIAL } from './config';
import { allSources, type Source } from './sources';

export type Kind = 'article' | 'paper' | 'essay' | 'work';
export type Level = 'fact' | 'interp' | 'hypo' | 'imagine';
export type Chain = 'sea' | 'street' | 'plan';
export type Certainty = 'מבוסס' | 'סביר' | 'לא מוכרע';

export interface Block { level: Level; text: string; refs?: string[] }
export interface Section { head: string; blocks: Block[] }
export interface Evidence { label: string; raw: number; held: number; n: number }
export interface Output {
  id: string; kind: Kind; chain: Chain;
  title: string; lead: string; form?: string;
  derivedFrom?: string; next?: string;
  sections: Section[];
  insight: string;        // up to 8 words
  question: string;       // what the output leaves open: the bridge to the next kind
  pair: [string, string]; control?: string; scale: UnitType;
  evidence?: Evidence[];  // papers: the same relation at three unit sizes
  certainty?: { level: Certainty; why: string };
  haiku?: [string, string, string];
  holds: boolean;         // false when the data no longer shows what the story tells
  sources: string[];
  minutes: number;
}

export const KINDS: Record<Kind, { name: string; verb: string; how: string; who: string }> = {
  article: { name: 'כתבה', verb: 'מספרת', how: 'תחקיר', who: 'לכל מי שגר או מתכנן בעיר' },
  paper: { name: 'מאמר', verb: 'מכריע', how: 'ניתוח', who: 'למתכננים ולמקבלי החלטות' },
  essay: { name: 'מסה', verb: 'שואלת', how: 'חקירה רעיונית', who: 'למי שרוצה לחשוב אחרת על עיר' },
  work: { name: 'יצירה', verb: 'ממציאה', how: 'דמיון מבוסס', who: 'לכל מי שמדמיין עיר' },
};
export const KIND_ORDER: Kind[] = ['article', 'paper', 'essay', 'work'];
export const LEVELS: Record<Level, { name: string; about: string }> = {
  fact: { name: 'עובדה', about: 'יש לה מקור, והוא מופיע בסוף' },
  interp: { name: 'פרשנות', about: 'קריאה של העובדות, של התוצר הזה' },
  hypo: { name: 'השערה', about: 'אפשר לבדוק אותה, ועוד לא נבדקה' },
  imagine: { name: 'דמיון', about: 'הומצא במכוון, ולא קרה' },
};
export const CHAINS: Record<Chain, { name: string; line: string }> = {
  sea: { name: 'הים והעצים', line: 'מי מקרר את אשדוד' },
  street: { name: 'הרחוב השקט', line: 'איפה גדל הירוק' },
  plan: { name: 'התוכנית והירוק', line: 'מה העתיד כבר רשם בהווה' },
};

const SCALES: { key: UnitType; label: string }[] = [
  { key: 'quarters', label: 'רובעים' }, { key: 'h3-8', label: 'משושים גדולים' }, { key: 'h3-9', label: 'משושים קטנים' },
];

// ---------- numbers ----------
const f2 = (v: number) => (Object.is(Math.round(v * 100), -0) ? '0.00' : v.toFixed(2));
const f1 = (v: number) => v.toFixed(1);
const il = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
const lived = (u: Unit) => !NON_RESIDENTIAL.includes(u.id);

/** The relation of a and b on one scale: as measured, and among units alike in c. */
export function relation(units: Unit[], a: string, b: string, c?: string): { raw: number; held: number; n: number; slope: number } {
  const A = column(units, a), B = column(units, b), C = c ? column(units, c) : A;
  const rows = units.map((_, i) => [A[i], B[i], C[i]]).filter(r => r.every(v => v != null && isFinite(v as number))) as number[][];
  const xs = rows.map(r => r[0]), ys = rows.map(r => r[1]);
  if (rows.length < 5) return { raw: NaN, held: NaN, n: rows.length, slope: NaN };
  const raw = pearson(xs, ys);
  return { raw, held: c ? partial(xs, ys, rows.map(r => r[2])) : raw, n: rows.length, slope: ols(xs, ys).slope };
}
const evidenceOf = (S: Record<UnitType, Unit[]>, a: string, b: string, c?: string): Evidence[] =>
  SCALES.map(s => { const r = relation(S[s.key], a, b, c); return { label: s.label, raw: r.raw, held: r.held, n: r.n }; });

/** How sure a paper may be: the direction has to repeat across unit sizes, and be more than faint. */
export function certaintyOf(values: number[], minStrong = 0.3): Certainty {
  const v = values.filter(isFinite);
  const sameSign = new Set(v.map(Math.sign)).size === 1;
  const strong = v.filter(x => Math.abs(x) >= minStrong).length;
  return sameSign && strong >= 2 ? 'מבוסס' : sameSign && strong >= 1 ? 'סביר' : 'לא מוכרע';
}

const words = (o: Pick<Output, 'sections' | 'lead'>) => (o.lead + ' ' + o.sections.flatMap(s => s.blocks.map(b => b.text)).join(' ')).split(/\s+/).length;
const F = (text: string, ...refs: string[]): Block => ({ level: 'fact', text, refs });
const I = (text: string): Block => ({ level: 'interp', text });
const H = (text: string): Block => ({ level: 'hypo', text });
const M = (text: string): Block => ({ level: 'imagine', text });

type Draft = Omit<Output, 'minutes' | 'sources' | 'next'>;

export interface Built { outputs: Output[]; sources: Record<string, Source> }

/** All twelve outputs, computed from today's layers. */
export function buildOutputs(S: Record<UnitType, Unit[]>, meta: Meta): Built {
  const sources = allSources(meta);
  const Q = S.quarters, HX = S['h3-8'];
  const day = il(meta.landsat.date), greenDay = il(meta.sentinel2.date);

  // ----- chain 1: the sea and the trees -----
  const qLived = Q.filter(u => lived(u) && u.v.lst != null && u.v.dist_water != null);
  const hot = qLived.reduce((a, b) => (b.v.lst! > a.v.lst! ? b : a)), cool = qLived.reduce((a, b) => (b.v.lst! < a.v.lst! ? b : a));
  const gap = hot.v.lst! - cool.v.lst!;
  const sea = evidenceOf(S, 'dist_water', 'lst');
  const trees = evidenceOf(S, 'ndvi', 'lst', 'dist_water');
  const perKm = relation(HX, 'dist_water', 'lst').slope, perKmQ = relation(Q, 'dist_water', 'lst').slope;
  const treesCert = certaintyOf(trees.map(e => e.held));
  const seaHolds = sea[1].raw > 0.3 && trees[0].held < -0.2 && trees[0].held < trees[0].raw;
  const canal = perKmQ * Math.max(0, hot.v.dist_water! - 0.5);

  // ----- chain 2: the quiet street -----
  const st = evidenceOf(S, 'local_street_share', 'ndvi', 'dist_water');
  const qStreet = Q.filter(u => lived(u) && u.v.local_street_share != null && u.v.ndvi != null);
  const quiet = [...qStreet].sort((a, b) => b.v.local_street_share! - a.v.local_street_share!).slice(0, 2);
  const streetCert = certaintyOf(st.map(e => e.held));
  const streetHolds = st[1].raw > 0.3 && st[0].raw > 0.25;
  const ms = meta.streets;

  // ----- chain 3: the plan and the green -----
  const pl = evidenceOf(S, 'plan_density', 'ndvi', 'dist_water');
  const zones = new Set(Q.map(u => u.v.plan_density).filter(v => v != null)).size;
  const qPlan = Q.filter(u => u.v.plan_density != null && u.v.ndvi != null);
  const topPlan = Math.max(...qPlan.map(u => u.v.plan_density!));
  const dense = qPlan.filter(u => u.v.plan_density === topPlan);
  const greenest = qPlan.reduce((a, b) => (b.v.ndvi! > a.v.ndvi! ? b : a));
  const denseGreen = dense.reduce((a, b) => (b.v.ndvi! > a.v.ndvi! ? b : a));
  const planCert = certaintyOf(pl.map(e => e.raw));
  const planHolds = pl[1].raw > 0.25 && pl[0].raw > 0.2;

  const drafts: Draft[] = [
    // ======================= 1. הים והעצים =======================
    {
      id: 'sea-article', kind: 'article', chain: 'sea', pair: ['dist_water', 'lst'], scale: 'quarters', holds: seaHolds,
      title: `${f1(gap)} מעלות בין ${cool.name} ל${hot.name}`,
      lead: `ביום קיץ אחד, לוויין אחד מדד את חום הקרקע בכל אשדוד. ההפרש בין הרובע הקריר לחם הוא **${f1(gap)} מעלות**, והעצים הם לא ההסבר הראשון.`,
      sections: [
        { head: 'הרגע', blocks: [
          F(`**${day}**, בוקר בהיר בלי ענן. הלוויין Landsat 9 חולף מעל אשדוד ומודד את חום פני הקרקע.`, 'landsat'),
          F(`ב**${cool.name}**, על קו המים, הוא רושם **${f1(cool.v.lst!)}** מעלות. ב**${hot.name}**, **${f1(hot.v.dist_water!)}** ק"מ מהים, **${f1(hot.v.lst!)}**.`, 'landsat', 'calc'),
        ] },
        { head: 'השאלה', blocks: [I('מי מקרר את העיר: ==העצים או הים==? התשובה קובעת איפה שותלים קודם.')] },
        { head: 'המבט הראשון מטעה', blocks: [
          F(`כשמחלקים את העיר למשושים, מקומות ירוקים יותר יוצאים דווקא **חמים** יותר: עוצמת הקשר **${f2(trees[1].raw)}** (סולם מ-0 עד 1).`, 'sentinel', 'landsat', 'calc'),
          I('העצים לא מחממים. הירוק של אשדוד פשוט נמצא רחוק מהים, והמרחק מסתיר את מה שהם עושים.'),
        ] },
        { head: 'הים', blocks: [
          F(`המרחק מהמים הולך יחד עם החום בעוצמה **${f2(sea[1].raw)}**, וכמעט אותו מספר חוזר בשלושה גדלים של יחידה: **${f2(sea[0].raw)}**, **${f2(sea[1].raw)}** ו-**${f2(sea[2].raw)}**.`, 'landsat', 'sentinel', 'calc'),
          F(`כל קילומטר מהים מוסיף בממוצע **${f1(perKm)}** מעלות לקרקע.`, 'calc'),
        ] },
        { head: 'ורק אז העצים', blocks: [
          F(`כשמשווים רק רובעים שרחוקים מהים באותה מידה, התמונה מתהפכת: רובע ירוק יותר הוא רובע **קריר** יותר, בעוצמה **${f2(trees[0].held)}**.`, 'calc'),
          F(`במשושים הקטנים האפקט כמעט נעלם: **${f2(trees[1].held)}** ו-**${f2(trees[2].held)}**.`, 'calc'),
        ] },
        { head: 'ההקשר', blocks: [
          F('השיטה ישנה: ב-1969 פרסם איאן מקהרג (Ian McHarg) את Design with Nature, מדריך צעד אחר צעד לחלוקת אזור לשימושים המתאימים לו.', 'mcharg'),
          I('האפליקציה קוראת את הספר כהזמנה להניח שכבות זו על זו. כאן השכבות הן חום, צמחייה ומרחק מהים, ורק יחד רואים מה כל אחת עושה.'),
        ] },
      ],
      insight: 'הים קובע את החום, העצים את ההפרש',
      question: `אם עץ מקרר רק ברמת הרובע, כמה אפשר לסמוך על "לשתול כדי לקרר" כהנחיה לרחוב אחד?`,
    },
    {
      id: 'sea-paper', kind: 'paper', chain: 'sea', derivedFrom: 'sea-article', pair: ['ndvi', 'lst'], control: 'dist_water', scale: 'quarters', holds: seaHolds,
      title: 'האם צמחייה מקררת את אשדוד?',
      lead: `השאלה: האם מקום ירוק יותר באשדוד הוא מקום קריר יותר, אחרי שמביאים בחשבון את המרחק מהים. התשובה: **${treesCert}**, ורק בקנה מידה אחד.`,
      evidence: trees,
      certainty: { level: treesCert, why: `הכיוון ${new Set(trees.map(e => Math.sign(e.held))).size === 1 ? 'זהה בשלושת הגדלים' : 'מתהפך בין הגדלים'}, אבל רק ב-**${trees.filter(e => Math.abs(e.held) >= 0.3).length}** מתוך **3** הוא חזק מספיק כדי להישען עליו.` },
      sections: [
        { head: 'למה זה חשוב', blocks: [I('נטיעות הן הכלי הראשון שעירייה שולפת מול חום. אם הן לא עובדות בקנה המידה שבו מתכננים, הכסף הולך למקום הלא נכון.')] },
        { head: 'השיטה', blocks: [
          F(`שתי שכבות לוויין מאותו שבוע: חום פני הקרקע מ-**${day}** וצמחייה מ-**${greenDay}**, על יבשה בלבד.`, 'landsat', 'sentinel'),
          F(`אותה בדיקה נעשתה שלוש פעמים: על **${trees[0].n}** רובעים, **${trees[1].n}** משושים גדולים ו-**${trees[2].n}** משושים קטנים.`, 'calc'),
        ] },
        { head: 'הראיות', blocks: [
          F(`בלי להתחשב בים, הקשר בין צמחייה לחום חלש ומבולבל: **${f2(trees[0].raw)}** ברובעים, **${f2(trees[1].raw)}** במשושים הגדולים.`, 'calc'),
          F(`בין רובעים באותו מרחק מהים, הקשר **${f2(trees[0].held)}**: יותר ירוק, פחות חום.`, 'calc'),
        ] },
        { head: 'הסתירה', blocks: [
          F(`באותה בדיקה על משושים, הקשר יורד ל-**${f2(trees[1].held)}** ול-**${f2(trees[2].held)}**. זו ראיה שמסייגת, והיא מהנתונים עצמם.`, 'calc'),
          I('שתי התוצאות יכולות להיות נכונות יחד: ==הקירור פועל על שכונה שלמה, לא על המשבצת שמתחת לעץ==, לפחות כפי שלוויין רואה אותו.'),
        ] },
        { head: 'גבולות המסקנה', blocks: [
          F(`הכול נשען על צילום חום אחד, מיום אחד. הלוויין מודד את הקרקע בבוקר, לא את האוויר שאנשים מרגישים בצהריים.`, 'landsat'),
          I(`**${trees[0].n}** רובעים הם מעט. רובע אחד חריג יכול להזיז את המספר.`),
          H('ההשערה שנשארת: עץ מקרר את הרחוב שלו בצל, ואת זה הלוויין לא רואה. בודקים במדידת אוויר בגובה אדם, בשני רחובות דומים, אחד מוצל ואחד חשוף.'),
        ] },
      ],
      insight: 'צמחייה מקררת רובע, לא משבצת',
      question: 'אם אותה שאלה מקבלת תשובה אחרת בכל גודל של משבצת, איזו מהתשובות היא האמת?',
    },
    {
      id: 'sea-essay', kind: 'essay', chain: 'sea', derivedFrom: 'sea-paper', pair: ['ndvi', 'lst'], control: 'dist_water', scale: 'h3-8', holds: seaHolds,
      title: 'מה גודלה של אמת',
      lead: 'אנחנו מניחים שמה שנכון, נכון בכל גודל. העצים של אשדוד לא מסכימים.',
      sections: [
        { head: 'ההנחה', blocks: [I('אם צמחייה מקררת, היא מקררת: ברחוב, ברובע ובעיר. כך נכתבות הנחיות תכנון, בלי לציין גודל.')] },
        { head: 'הסדק', blocks: [
          F(`באשדוד, אותו קשר נמדד **${f2(trees[0].held)}** ברובעים ו-**${f2(trees[2].held)}** במשושים הקטנים. אותה עיר, אותו יום, אותם לוויינים.`, 'calc'),
        ] },
        { head: 'המסע', blocks: [
          F('גיאוגרפים מכירים את התופעה: כבר ב-1934 זיהו גלקה וביל (Gehlke and Biehl) שתוצאה סטטיסטית משתנה כשמשנים את גודל יחידת השטח.', 'maup'),
          F('ב-1854, בלונדון, ג׳ון סנואו (John Snow) סימן כל מקרה כולרה כנקודה על מפה, סביב משאבת מים אחת ברחוב ברוד.', 'snow'),
          I('סנואו לא מצא את המשאבה כי היו לו יותר נתונים. הוא מצא אותה כי בחר את הגודל שבו המנגנון פועל: מרחק הליכה עם דלי.'),
          I('גם במוזיקה אותם צלילים הם מנגינה במהירות אחת, ורעש במהירות אחרת. הקצב הוא חלק מהתוכן.'),
        ] },
        { head: 'הערעור', blocks: [
          I('אולי קנה המידה אינו רעש שצריך לנקות, אלא ==הכתובת של המנגנון==. צל פועל במטרים. בריזה פועלת בקילומטרים.'),
          H('אם זה נכון, לכל כלל תכנון יש גודל שבו הוא אמת, ומחוצה לו הוא סיסמה. אפשר לבדוק: לחשב כל כלל באפליקציה בשלושת הגדלים, ולראות אילו שורדים רק באחד.'),
        ] },
        { head: 'מה כאן עובדה ומה מחשבה', blocks: [I('המספרים, הזיהוי מ-1934 ומפת הנקודות של סנואו הם עובדות עם מקור. הקריאה שלהם כסיפור על קנה מידה, וההשוואה למוזיקה, הן מחשבה של המסה הזו.')] },
      ],
      insight: 'לכל כלל יש גודל שבו הוא נכון',
      question: 'באיזה גודל מתקבלת ההחלטה בעירייה, והאם זה הגודל שבו המנגנון פועל?',
    },
    {
      id: 'sea-work', kind: 'work', chain: 'sea', derivedFrom: 'sea-essay', form: 'ניסוי מחשבתי והייקו', pair: ['dist_water', 'lst'], scale: 'quarters', holds: seaHolds,
      title: 'עיר שלכל רובע בה יש חוף',
      lead: 'מה אם הים לא היה קצה של העיר, אלא רשת שעוברת בתוכה?',
      haiku: ['הים לא זז', 'העיר היא שהתרחקה', 'מעלה אחר מעלה'],
      sections: [
        { head: 'הבסיס', blocks: [F(`בין רובעי אשדוד, כל קילומטר מהמים מוסיף בממוצע **${f1(perKmQ)}** מעלות לחום הקרקע, ביום הקיץ שנמדד.`, 'landsat', 'calc')] },
        { head: 'המהלך', blocks: [M('מה אם שום בית באשדוד לא היה רחוק יותר מחצי קילומטר ממים?')] },
        { head: 'היצירה', blocks: [
          M(`אצבעות של מים נכנסות מהחוף מזרחה, כל קילומטר אחת, כמו שיניים של מסרק. לאורכן שדרות, ובקצה כל אחת בריכה ציבורית רדודה.`),
          M(`${hot.name}, היום **${f1(hot.v.dist_water!)}** ק"מ מהים, מתעוררים חצי קילומטר ממנו. לפי הקו של היום, הקרקע שם קרירה ב-**${f1(canal)}** מעלות.`),
          M('אין יותר "רובע קרוב לים" במודעות הדירות. המחיר של הבריזה מתחלק שווה.'),
        ] },
        { head: 'מה היא מאירה', blocks: [I('החום באשדוד מחולק לפי גיאוגרפיה, לא לפי תכנון. מי שגר רחוק מהים משלם עליה בכל קיץ.')] },
        { head: 'לאן זה יכול להוביל', blocks: [H('מים קטנים, כמו תעלת ניקוז פתוחה או בריכת השהיה, מקררים את סביבתם במידה שאפשר למדוד. בודקים בצילום חום סביב נחל לכיש ופארק לכיש, מול רחובות באותו מרחק מהים.')] },
      ],
      insight: 'בריזה היא משאב שאפשר לחלק',
      question: 'האם גוף מים קטן מקרר את הרחובות שסביבו?',
    },

    // ======================= 2. הרחוב השקט =======================
    {
      id: 'street-article', kind: 'article', chain: 'street', pair: ['local_street_share', 'ndvi'], scale: 'h3-8', holds: streetHolds,
      title: 'הירוק גדל איפה שהרחוב שקט',
      lead: `שכבה אחת חדשה של רחובות, שהונחה על שכבת הצמחייה, גילתה קשר שאף אחד לא חיפש: ==ככל שיותר מהרחובות מקומיים, המקום ירוק יותר==.`,
      sections: [
        { head: 'הרגע', blocks: [
          F(ms ? `**${il(ms.received)}**. לעירייה מגיעה שכבת הרחובות המלאה של אשדוד: **${ms.segments.toLocaleString('he-IL')}** קטעי רחוב, **${f1(ms.km)}** ק"מ, מהם **${f1(ms.km_main)}** ק"מ שדרות ורחובות ראשיים.` : 'שכבת הרחובות של העירייה נכנסת לשולחן האור.', 'streets'),
          I('כל קטע מסווג לפי מידרג: שדרה, רחוב ראשי או רחוב מקומי. משמעות המידרג נקראה לפי שמות הרחובות, וזו הערכה.'),
        ] },
        { head: 'השאלה', blocks: [I('שכבת רחובות נועדה לתכנן תנועה. מה היא יכולה לספר על עצים?')] },
        { head: 'מניחים שכבה על שכבה', blocks: [
          F(`במשושים הגדולים, שיעור הרחובות המקומיים הולך יחד עם הצמחייה בעוצמה **${f2(st[1].raw)}** (סולם מ-0 עד 1). ברובעים: **${f2(st[0].raw)}**.`, 'streets', 'sentinel', 'calc'),
          F(`הקשר נשאר גם כשמשווים רק מקומות באותו מרחק מהים: **${f2(st[1].held)}** במשושים ו-**${f2(st[0].held)}** ברובעים.`, 'calc'),
        ] },
        { head: 'איפה רואים את זה', blocks: [
          F(`בין רובעי המגורים, הכי הרבה רחובות מקומיים יש ב**${quiet[0].name}** (**${Math.round(quiet[0].v.local_street_share!)}%**) וב**${quiet[1].name}** (**${Math.round(quiet[1].v.local_street_share!)}%**).`, 'streets', 'calc'),
        ] },
        { head: 'ואיפה זה נעלם', blocks: [
          F(`במשושים הקטנים, בגודל של בלוק, הקשר כמעט אפס: **${f2(st[2].raw)}**.`, 'calc'),
          I('הרחוב השקט לא מצמיח עץ ליד כל בית. הוא סימן של שכונה שלמה שנבנתה אחרת.'),
        ] },
        { head: 'ההקשר', blocks: [I('רחוב מקומי באשדוד הוא בדרך כלל רחוב של בתים נמוכים, חצרות ומדרכה צרה. שדרה היא רחוב של אספלט רחב. הלוויין רואה את ההבדל בירוק.')] },
      ],
      insight: 'מידרג הרחוב מנבא את הירוק',
      question: 'מה בא קודם: הרחוב השקט שמשאיר מקום לעץ, או השכונה הוותיקה שיש בה גם וגם?',
    },
    {
      id: 'street-paper', kind: 'paper', chain: 'street', derivedFrom: 'street-article', pair: ['local_street_share', 'ndvi'], control: 'dist_water', scale: 'h3-8', holds: streetHolds,
      title: 'רחוב מקומי מביא ירוק, או שניהם סימן של אותה שכונה?',
      lead: `הטענה לבדיקה: במקום שבו חלק גדול יותר מהרחובות מקומי, יש יותר צמחייה. הקשר עצמו **${streetCert}**. הסיבה שלו **לא מוכרעת**.`,
      evidence: st,
      certainty: { level: streetCert, why: `הקשר חוזר ב-**${st.filter(e => Math.abs(e.held) >= 0.3).length}** מתוך **3** גדלים של יחידה, גם אחרי שמשווים מקומות באותו מרחק מהים. הוא לא מוכיח מה גורם למה.` },
      sections: [
        { head: 'למה זה חשוב', blocks: [I('אם הרחוב המקומי עצמו מאפשר ירוק, כל הרחבת כביש היא גם החלטה על עצים. אם לא, הקשר הוא רק תיאור של שכונות ישנות.')] },
        { head: 'השיטה', blocks: [
          F(`שכבת הרחובות של העירייה${ms ? ` (**${ms.segments.toLocaleString('he-IL')}** קטעים)` : ''} מול מדד הצמחייה מצילום Sentinel-2 מ-**${greenDay}**.`, 'streets', 'sentinel'),
          F(`הבדיקה נעשתה על **${st[0].n}** רובעים, **${st[1].n}** משושים גדולים ו-**${st[2].n}** משושים קטנים שיש בהם רחובות מסווגים.`, 'calc'),
        ] },
        { head: 'הראיות', blocks: [
          F(`עוצמת הקשר: **${f2(st[0].raw)}** ברובעים ו-**${f2(st[1].raw)}** במשושים הגדולים.`, 'calc'),
          F(`בין מקומות באותו מרחק מהים: **${f2(st[0].held)}** ו-**${f2(st[1].held)}**. הים לא מסביר את הקשר.`, 'calc'),
        ] },
        { head: 'הסתירה', blocks: [
          F(`במשושים הקטנים הקשר יורד ל-**${f2(st[2].raw)}**. בגודל של בלוק, רחוב מקומי לא מנבא ירוק.`, 'calc'),
          I('מנגנון שפועל דרך הרחוב עצמו היה צריך להופיע דווקא בגודל הקטן. ההיעלמות שלו מחזקת את ההסבר השני: ==שכונה, לא רחוב==.'),
        ] },
        { head: 'הסבר חלופי', blocks: [
          H('שכונות ותיקות של בנייה נמוכה נבנו עם רחובות מקומיים רבים, ויש בהן גינות פרטיות ועצים בוגרים. שני הדברים נובעים מגיל השכונה. בודקים בהוספת שכבה של שנת בנייה.'),
          I('המידרג עצמו הוא הערכה, לפי שמות הרחובות. סיווג רשמי עשוי לשנות את המספרים.'),
        ] },
        { head: 'מה המאמר לא הוכיח', blocks: [I('הוא לא הוכיח שהפיכת רחוב לרחוב מקומי תוסיף צמחייה, ולא שהרחבת רחוב תגרע אותה.')] },
      ],
      insight: 'הקשר אמיתי, הסיבה עדיין פתוחה',
      question: 'אם הרחוב הוא רק סימן, של מה הוא סימן? ומה עוד אנחנו מודדים בלי לדעת מה מדדנו?',
    },
    {
      id: 'street-essay', kind: 'essay', chain: 'street', derivedFrom: 'street-paper', pair: ['local_street_share', 'ndvi'], scale: 'h3-8', holds: streetHolds,
      title: 'רחוב הוא לא צינור',
      lead: 'מהנדסי תנועה מודדים רחוב לפי מה שעובר בו. הצמחייה של אשדוד מודדת אותו לפי מה שנשאר בו.',
      sections: [
        { head: 'ההנחה', blocks: [I('רחוב הוא תשתית תנועה. המדדים שלו הם רוחב, קיבולת ומהירות, וכך הוא גם מסווג: שדרה, ראשי, מקומי.')] },
        { head: 'הסדק', blocks: [
          F(`הסיווג הזה, שנועד לתנועה, הולך יחד עם צמחייה בעוצמה **${f2(st[1].raw)}** במשושים של אשדוד. הוא מנבא משהו שאיש לא ביקש ממנו לנבא.`, 'streets', 'sentinel', 'calc'),
        ] },
        { head: 'המסע', blocks: [
          I('בגוף, הדם זורם מהר בעורקים, אבל החילוף עם הרקמה קורה בנימים, איפה שהזרימה איטית. המהירות היא לתובלה. האיטיות היא לחיים.'),
          I('בנהר, הערוץ הראשי מוביל את המים. החיים מתרכזים בגדות, בשלוחות ובמים הרדודים.'),
          F('Design with Nature של איאן מקהרג (Ian McHarg), מ-1969, הוא מדריך לחלוקת אזור לשימושים המתאימים לו.', 'mcharg'),
          I('השאלה של הספר היא למה המקום מתאים, לא כמה מהר עוברים בו.'),
        ] },
        { head: 'הערעור', blocks: [
          I('אולי "מקומי" אינו הדרגה הנמוכה במידרג, אלא ==סוג אחר של מרחב==: מקום שבו העיר מחליפה חומרים עם תושביה. צל, שיחה, משחק, עץ.'),
          H('אם זה נכון, שיעור הרחובות המקומיים ינבא גם דברים אחרים שנשארים במקום: ספסלים, גני ילדים בהליכה, עסקים קטנים. אפשר לבדוק באותן שכבות.'),
        ] },
        { head: 'מה כאן עובדה ומה מחשבה', blocks: [I('הקשר בין המידרג לצמחייה והספר של מקהרג הם עובדות עם מקור. הגוף והנהר הם דימויים, והרעיון שרחוב מקומי הוא "נים" הוא מחשבה.')] },
      ],
      insight: 'האיטיות היא התשתית של החיים',
      question: 'אם נמדוד רחוב לפי מה שנשאר בו ולא לפי מה שעובר בו, איזה רחוב ייחשב ראשי?',
    },
    {
      id: 'street-work', kind: 'work', chain: 'street', derivedFrom: 'street-essay', form: 'הצעה לעיר', pair: ['local_street_share', 'ndvi'], scale: 'h3-8', holds: streetHolds,
      title: 'תקן חדש: רחוב נמדד בדקות של צל',
      lead: 'מה אם מידרג הרחובות היה נקבע לפי מה שנשאר ברחוב, ולא לפי מה שעובר בו?',
      haiku: ['רחוב בלי שם', 'עץ אחד זוכר', 'מי עבר לאט'],
      sections: [
        { head: 'הבסיס', blocks: [F(`באשדוד, שיעור הרחובות המקומיים הולך יחד עם הצמחייה בעוצמה **${f2(st[1].raw)}**, במשושים של 0.7 קמ"ר.`, 'streets', 'sentinel', 'calc')] },
        { head: 'המהלך', blocks: [M('מה אם העירייה הייתה הופכת את המידרג: רחוב ראשי הוא רחוב שאנשים נשארים בו הכי הרבה זמן?')] },
        { head: 'היצירה', blocks: [
          M('**תקן אשדוד לרחוב, 2031.** סעיף 1: רחוב מסווג לפי דקות של צל רצוף להולך רגל, בין 11:00 ל-16:00 בחודש אוגוסט.'),
          M('סעיף 2: רחוב עם פחות מ-4 דקות צל רצוף אינו רשאי לשאת את התואר "שדרה". הוא נקרא "מעבר".'),
          M('סעיף 3: הרחבת מסעה מחויבת בתסקיר צל, כמו שבניין מחויב בתסקיר תנועה.'),
        ] },
        { head: 'מה היא מאירה', blocks: [I('לכל רחוב כבר יש היום מדד רשמי אחד, והוא של המכונית. ההולך ברגל אינו מופיע בסיווג.')] },
        { head: 'לאן זה יכול להוביל', blocks: [H('דקות של צל רצוף אפשר לחשב כבר עכשיו, משכבת העצים ומגובה המבנים. ההשערה: המדד הזה ינבא חום קרקע טוב יותר מרוחב הרחוב.')] },
      ],
      insight: 'מה שמודדים, אותו מתכננים',
      question: 'האם דקות של צל רצוף מנבאות חום טוב יותר מרוחב הרחוב?',
    },

    // ======================= 3. התוכנית והירוק =======================
    {
      id: 'plan-article', kind: 'article', chain: 'plan', pair: ['plan_density', 'ndvi'], scale: 'quarters', holds: planHolds,
      title: 'התוכנית מכוונת אל הירוק',
      lead: 'שתי שכבות שלא נפגשות בדרך כלל: מה שתוכנית המתאר מתכננת, ומה שהלוויין רואה היום. ==איפה שמתוכננים הכי הרבה תושבים, יש היום יותר צמחייה==.',
      sections: [
        { head: 'הרגע', blocks: [
          F(`**${greenDay}**. הלוויין Sentinel-2 מצלם את אשדוד, ומהצילום מחושב מדד צמחייה לכל רובע.`, 'sentinel'),
          F(`על אותה מפה מונחת שכבה אחרת לגמרי: תוכנית המתאר, שמחלקת את העיר ל-**${zones}** מתחמים, ולכל אחד אוכלוסיית יעד.`, 'plan'),
        ] },
        { head: 'השאלה', blocks: [I('האם יש קשר בין מה שהעיר מתכננת להיות, לבין מה שצומח בה עכשיו?')] },
        { head: 'מה יוצא', blocks: [
          F(`יש קשר, והוא חיובי: עוצמה **${f2(pl[0].raw)}** ברובעים, **${f2(pl[1].raw)}** במשושים הגדולים ו-**${f2(pl[2].raw)}** בקטנים (סולם מ-0 עד 1).`, 'plan', 'sentinel', 'calc'),
          F(`יעד הצפיפות הגבוה בעיר, **${Math.round(topPlan).toLocaleString('he-IL')}** נפש לקמ"ר, חל על ${dense.map(u => u.name).join(', ')}.`, 'plan'),
          F(`מביניהם, ${denseGreen.name} הוא הירוק ביותר: מדד צמחייה **${f2(denseGreen.v.ndvi!)}**, מול **${f2(greenest.v.ndvi!)}** ברובע הירוק בעיר, ${greenest.name}.`, 'sentinel', 'calc'),
        ] },
        { head: 'זהירות', blocks: [
          F(`יעד הצפיפות ניתן לכל מתחם, לא לכל רובע. מאחורי המספרים עומדים רק **${zones}** ערכים שונים.`, 'plan', 'calc'),
          I('זה מעט. הקשר הוא כיוון ששווה בדיקה, לא כלל.'),
        ] },
        { head: 'ההקשר', blocks: [I('תוכניות ציפוף פונות לשכונות ותיקות, מרכזיות ונמוכות. אלה גם השכונות שהספיקו לגדל עצים.')] },
      ],
      insight: 'הצפיפות מתוכננת על הירוק הקיים',
      question: 'מה יקרה לירוק הזה כשהתוכנית תתממש?',
    },
    {
      id: 'plan-paper', kind: 'paper', chain: 'plan', derivedFrom: 'plan-article', pair: ['plan_density', 'ndvi'], control: 'dist_water', scale: 'quarters', holds: planHolds,
      title: 'האם מימוש תוכנית המתאר מסכן את הצמחייה הקיימת?',
      lead: `שתי טענות, שתי תשובות. שהצפיפות מתוכננת במקומות ירוקים: **${planCert}**. שהמימוש יפגע בירוק: **לא מוכרע**, כי אין עדיין צילום של אחרי.`,
      evidence: pl,
      certainty: { level: 'לא מוכרע', why: `הימצאות יחד היום חוזרת בשלושת הגדלים. הסיכון עצמו הוא שאלה על העתיד, ויש רק צילום אחד, ורק **${zones}** מתחמים.` },
      sections: [
        { head: 'למה זה חשוב', blocks: [I('אם הציפוף בא על חשבון עצים בוגרים, העיר מחליפה קירור שכבר קיים בקירור שיצמח רק בעוד עשרים שנה.')] },
        { head: 'השיטה', blocks: [
          F(`אוכלוסיית היעד של כל מתחם חלקי שטחו, מול מדד הצמחייה מ-**${greenDay}**.`, 'plan', 'sentinel'),
          F(`נבדקו **${pl[0].n}** רובעים, **${pl[1].n}** משושים גדולים ו-**${pl[2].n}** משושים קטנים שיש להם יעד.`, 'calc'),
        ] },
        { head: 'הראיות', blocks: [
          F(`הקשר חיובי בכל גודל: **${f2(pl[0].raw)}**, **${f2(pl[1].raw)}** ו-**${f2(pl[2].raw)}**.`, 'calc'),
          F(`גם בין מקומות באותו מרחק מהים הוא נשאר: **${f2(pl[0].held)}**, **${f2(pl[1].held)}** ו-**${f2(pl[2].held)}**.`, 'calc'),
        ] },
        { head: 'ביקורת', blocks: [
          F(`כל היחידות בתוך מתחם מקבלות אותו יעד. מספר התצפיות האמיתי הוא **${zones}**, לא ${pl[1].n}.`, 'plan', 'calc'),
          I('לכן מנוע הגילוי של האפליקציה מסמן את הקשר הזה כ"נשען על מעט מקומות", ומוריד את ציון האמינות שלו.'),
        ] },
        { head: 'הסתירה', blocks: [
          I('הקשר מתאר הווה: איפה יש היום ירוק. הטענה מדברת על עתיד: מה יקרה לו. מפה של יום אחד לא יכולה לענות על שאלה של זמן.'),
          I('אפשר גם שהתוכנית תוסיף ירוק: ציפוף לגובה מפנה קרקע, ותוכנית טובה מקצה אותה לגן.'),
        ] },
        { head: 'מה עוד לא ידוע, ואיך יודעים', blocks: [
          F(`בנתוני העירייה יש **${meta.counts.plans}** פרויקטים של התחדשות ובינוי עם מיקום על המפה.`, 'muni'),
          H('סביב כל פרויקט שהסתיים, מדד הצמחייה ירד בשנים שאחרי הבנייה. בודקים בצילומי Sentinel-2 מאותו שבוע בכל קיץ, לפני ואחרי.'),
        ] },
      ],
      insight: 'מפה של יום אחד לא חוזה עתיד',
      question: 'אם תוכנית היא עתיד, למה היא נראית כל כך דומה למפה של ההווה?',
    },
    {
      id: 'plan-essay', kind: 'essay', chain: 'plan', derivedFrom: 'plan-paper', pair: ['plan_density', 'ndvi'], scale: 'quarters', holds: planHolds,
      title: 'העתיד כבר רשום במפה',
      lead: 'מפה מתארת את מה שיש, תוכנית את מה שיהיה. כך לימדו אותנו. באשדוד, השתיים מסתכלות על אותם מקומות.',
      sections: [
        { head: 'ההנחה', blocks: [I('מפה היא הווה. תוכנית היא עתיד. הראשונה נמדדת, השנייה מוחלטת, ולכן הן נשמרות במגירות נפרדות.')] },
        { head: 'הסדק', blocks: [
          F(`יעד הצפיפות של תוכנית המתאר הולך יחד עם הצמחייה של היום בעוצמה **${f2(pl[1].raw)}**. התוכנית לא נוחתת על דף ריק: היא כבר קשורה למה שגדל.`, 'plan', 'sentinel', 'calc'),
        ] },
        { head: 'המסע', blocks: [
          F('ב-1969 פרסם איאן מקהרג (Ian McHarg) את Design with Nature: הוראות, צעד אחר צעד, לחלוקת אזור לשימושים המתאימים לו.', 'mcharg'),
          I('הסדר אצלו ברור: קודם קוראים מה יש במקום, ורק אז מחליטים מה יהיה בו.'),
          I('ברפואה, פרוגנוזה אינה ניחוש על העתיד. היא קריאה של סימנים שכבר נמצאים בגוף היום.'),
          I('במשפט, תקדים הוא עבר שמחייב את העתיד. מי שרוצה לדעת מה ייפסק מחר, קורא מה נפסק אתמול.'),
        ] },
        { head: 'הערעור', blocks: [
          I('אולי תוכנית אינה ההפך של מפה, אלא ==עוד שכבה בה==: שכבה של כוונות. וכמו כל שכבה, אפשר להניח אותה על שולחן האור ולראות על מה היא נופלת.'),
          H('אם זה נכון, לכל תוכנית יש "צל" שאפשר למדוד לפני האישור: אילו שכבות קיימות היא מכסה. בודקים בהנחת תוכניות מאושרות על שכבות של עשר שנים אחורה.'),
        ] },
        { head: 'מה כאן עובדה ומה מחשבה', blocks: [I('הקשר בין היעד לצמחייה והספר של מקהרג הם עובדות עם מקור. הרפואה והמשפט הם דימויים. "תוכנית היא שכבה" היא מחשבה, והיא גם הדרך שבה האפליקציה הזו בנויה.')] },
      ],
      insight: 'תוכנית היא שכבה של כוונות',
      question: 'אילו שכבות של העתיד כבר מונחות על המפה, ואנחנו פשוט לא מסתכלים עליהן יחד?',
    },
    {
      id: 'plan-work', kind: 'work', chain: 'plan', derivedFrom: 'plan-essay', form: 'מכתב מהעתיד', pair: ['plan_density', 'ndvi'], scale: 'quarters', holds: planHolds,
      title: `מכתב מ${denseGreen.name}, אוגוסט 2046`,
      lead: 'מה אם מישהי הייתה כותבת לנו מהיום שאחרי מימוש התוכנית?',
      haiku: ['מגדל חדש', 'בצל שלו עומד', 'עץ שהיה כאן קודם'],
      sections: [
        { head: 'הבסיס', blocks: [F(`${denseGreen.name} הוא היום בין הרובעים עם יעד הצפיפות הגבוה בעיר, **${Math.round(topPlan).toLocaleString('he-IL')}** נפש לקמ"ר, ומדד הצמחייה שלו **${f2(denseGreen.v.ndvi!)}**.`, 'plan', 'sentinel', 'calc')] },
        { head: 'המהלך', blocks: [M('מה אם לפני עשרים שנה מישהו היה מניח את התוכנית על מפת העצים, לפני שאישר אותה?')] },
        { head: 'היצירה', blocks: [
          M('לאדריכלית העיר של 2026, שלום.'),
          M('אני כותבת לך מהמרפסת בקומה 14. מתחתיי הפיקוס שאבא שלי נשען עליו כשחיכה לאוטובוס. הוא עדיין כאן, כי מישהי אצלכם סימנה אותו במפה לפני שסימנה את המגדל.'),
          M('שלושה בניינים הוזזו בגללו ובגלל אחיו. קראו לזה אז "תסקיר שכבות". אצלנו קוראים לזה פשוט הרחוב.'),
          M('בקיץ הילדים יודעים איזה צד של הרחוב הוא שלו. תודה שהסתכלתם על שתי המפות יחד.'),
        ] },
        { head: 'מה היא מאירה', blocks: [I('ההחלטה אילו עצים יעמדו ב-2046 מתקבלת עכשיו, בשלב שבו התוכנית עוד שכבה שאפשר להזיז.')] },
        { head: 'לאן זה יכול להוביל', blocks: [H('הנחת כל תוכנית התחדשות על שכבת העצים הבוגרים, לפני האישור, תשנה את העמדת הבניינים בלי להפחית יחידות דיור. בודקים בפרויקט אחד, בשתי חלופות.')] },
      ],
      insight: 'את העצים של 2046 בוחרים היום',
      question: 'האם אפשר לשמור עצים בוגרים בלי לוותר על יחידות דיור?',
    },
  ];

  const outputs: Output[] = drafts.map(d => ({
    ...d,
    next: drafts.find(o => o.derivedFrom === d.id)?.id,
    sources: [...new Set(d.sections.flatMap(s => s.blocks.flatMap(b => b.refs ?? [])))],
    minutes: Math.max(1, Math.round(words(d) / 160)),
  }));
  return { outputs, sources };
}

/** What a careful reader would check: every rule of the four-outputs standard, as a list of failures. */
export function checkOutputs({ outputs, sources }: Built): string[] {
  const bad: string[] = [];
  const ids = new Set(outputs.map(o => o.id));
  for (const k of KIND_ORDER) if (outputs.filter(o => o.kind === k).length < 3) bad.push(`פחות מ-3 תוצרים מסוג ${KINDS[k].name}`);
  for (const o of outputs) {
    if (o.derivedFrom && !ids.has(o.derivedFrom)) bad.push(`${o.id}: התפתח מתוצר שלא קיים`);
    if (o.insight.split(/\s+/).length > 8) bad.push(`${o.id}: שורת התובנה ארוכה מ-8 מילים`);
    for (const s of o.sections) for (const b of s.blocks) {
      if (b.level === 'fact' && !(b.refs ?? []).length) bad.push(`${o.id}: עובדה בלי מקור: ${b.text.slice(0, 40)}`);
      for (const r of b.refs ?? []) if (!sources[r]) bad.push(`${o.id}: מקור לא קיים: ${r}`);
      if (/NaN|undefined|Infinity/.test(b.text)) bad.push(`${o.id}: מספר חסר: ${b.text.slice(0, 40)}`);
    }
    if (o.kind === 'work' && !o.sections.some(s => s.blocks.some(b => b.level === 'imagine'))) bad.push(`${o.id}: יצירה בלי דמיון מסומן`);
    if (o.kind !== 'work' && o.sections.some(s => s.blocks.some(b => b.level === 'imagine'))) bad.push(`${o.id}: דמיון מחוץ ליצירה`);
    if (o.kind === 'paper' && !o.certainty) bad.push(`${o.id}: מאמר בלי מד ודאות`);
  }
  if (!outputs.some(o => o.kind === 'work' && o.derivedFrom && outputs.find(e => e.id === o.derivedFrom)?.derivedFrom)) bad.push('אין שרשרת מלאה מכתבה עד יצירה');
  return bad;
}
