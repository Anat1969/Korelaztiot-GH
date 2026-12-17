// Where every fact in the outputs comes from. A fact block must point at one of these.
// Outside sources carry a verbatim quote that scripts/verify_sources.mjs finds, word for word, on the page.
import type { Meta } from './data';

export interface Source { id: string; title: string; url?: string; quotes?: string[]; page?: string; year?: number }

/** Facts from outside the city data: each one holds the sentence it rests on, checked by script. */
export const OUTSIDE: Source[] = [
  {
    id: 'mcharg', year: 1969, title: 'Ian McHarg, Design with Nature, 1969 (ויקיפדיה)',
    url: 'https://en.wikipedia.org/wiki/Ian_McHarg', page: 'Ian_McHarg',
    quotes: ['In 1969, he published Design with Nature, which was essentially a book of step-by-step instructions on how to break down a region into its appropriate uses.'],
  },
  {
    id: 'snow', year: 1854, title: 'מגפת הכולרה ברחוב ברוד, לונדון, 1854 (ויקיפדיה)',
    url: 'https://en.wikipedia.org/wiki/1854_Broad_Street_cholera_outbreak', page: '1854_Broad_Street_cholera_outbreak',
    quotes: ['A severe outbreak of cholera occurred in 1854 near Broad Street', 'Snow later used a dot map to illustrate how cases of cholera occurred around this pump.'],
  },
  {
    id: 'maup', year: 1934, title: 'בעיית יחידת השטח המשתנה, MAUP (ויקיפדיה)',
    url: 'https://en.wikipedia.org/wiki/Modifiable_areal_unit_problem', page: 'Modifiable_areal_unit_problem',
    quotes: ['This issue was first recognized by Gehlke and Biehl in 1934', 'the scale effect causes variation in statistical results between different levels of aggregation'],
  },
];

const il = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

/** The data sources of the app itself, dated from meta.json so the list never goes stale. */
export function dataSources(meta: Meta): Source[] {
  return [
    { id: 'landsat', title: `Landsat 9, ערוץ תרמי, צילום מ-${il(meta.landsat.date)} (${meta.landsat.id})`, url: 'https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2' },
    { id: 'sentinel', title: `Sentinel-2, צילום מ-${il(meta.sentinel2.date)} (${meta.sentinel2.id})`, url: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/' },
    { id: 'overture', title: `Overture Maps, גרסה ${meta.overture}`, url: 'https://overturemaps.org/' },
    { id: 'muni', title: `עיריית אשדוד, מערכת ה-GIS העירונית (ASHDODMAP), נמשך ב-${il(meta.generated)}` },
    { id: 'plan', title: 'עיריית אשדוד, מתחמי תוכנית המתאר: אוכלוסיית יעד לכל מתחם' },
    { id: 'streets', title: `עיריית אשדוד, שכבת הרחובות${meta.streets ? `, התקבלה ב-${il(meta.streets.received)}` : ''}` },
    { id: 'calc', title: 'חישוב של האפליקציה על השכבות, נבדק מול SciPy. אפשר לשחזר בדף "הבנה"', url: '/lab' },
  ];
}

export function allSources(meta: Meta): Record<string, Source> {
  return Object.fromEntries([...dataSources(meta), ...OUTSIDE].map(s => [s.id, s]));
}
