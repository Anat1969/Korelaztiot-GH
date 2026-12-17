import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { asset, loadUnits, type Unit } from '../lib/data';
import { discoveries } from '../lib/engine';
import LightTable from '../components/LightTable';
import { MATRIX_KEYS } from '../lib/variables';

type CoverEl = HTMLElement & { config?: unknown };

/** The cover speaks to feeling: the light table in motion, a haiku, the vision and the goal, the film, and one way in.
 *  The frame is the shared <app-cover>; only the content and the art are this app's own. */
export default function Cover() {
  const el = useRef<CoverEl>(null);
  const navigate = useNavigate();
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [found, setFound] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    loadUnits('h3-8').then(setUnits).catch(() => {});
    discoveries('h3-8').then(d => setFound(d.filter(x => x.q < 0.1 && x.crossFamily).length)).catch(() => {});
  }, []);

  useEffect(() => {
    const c = el.current;
    if (!c) return;
    const layers = MATRIX_KEYS.length;
    const config = {
      name: 'קורלציות',
      subtitle: 'שולחן האור של אשדוד',
      kicker: ['עיריית אשדוד · מעבדה עירונית לנתונים'],
      haiku: ['שכבה על שכבה', 'העיר מניחה את עצמה', 'ומתגלה קו'],
      vision: 'לראות **תלות תכנונית** בין שכבות שנראות לא קשורות, ולגזור ממנה כללי תכנון חדשים.',
      // the goal is computed from the layers of today, so it never goes stale
      goal: found != null
        ? `היום על השולחן: **${found} קשרים** שעמדו בבדיקות, מתוך ${layers} שכבות של העיר. כל אחד עם ציון אמינות.`
        : 'כל קשר שהמכונה מוצאת מקבל ציון אמינות, לפני שהוא הופך לכלל.',
      open: { label: 'פתיחה', href: '/open' },
      video: { src: asset('/demo.mp4'), poster: asset('/demo-poster.jpg'), label: 'הסרטון', caption: 'דקה על שולחן האור. קריינות: Aoede. מוזיקה: הולחנה לסרטון.' },
      share: { title: 'קורלציות: שולחן האור של אשדוד', text: 'מה הולך יחד עם מה בעיר, וכמה אפשר לסמוך על זה.' },
      credit: 'השראה: איאן מקהרג (Ian McHarg), Design with Nature, 1969.',
      palette: { ink: '#15191c', paper: '#ffffff', accent: '#2b6f9e', marker: '#ffe45c' },
    };
    const apply = () => { c.config = config; };
    if (customElements.get('app-cover')) apply(); else customElements.whenDefined('app-cover').then(apply);
    const open = (e: Event) => { e.preventDefault(); navigate('/open'); };
    c.addEventListener('cover-open', open);
    return () => c.removeEventListener('cover-open', open);
  }, [found, navigate]);

  return (
    <div className="page cover-page">
      <app-cover ref={el} data-testid="cover">
        <div slot="art" className="cover-art"><LightTable units={units} active={active} onActive={setActive} /></div>
      </app-cover>
    </div>
  );
}
