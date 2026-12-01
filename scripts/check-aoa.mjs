// בדיקה אוטומטית: האפליקציה מחוברת לאפליקציית האפליקציות (AppOfApp) בשני הכיוונים.
// 1. רישום: יש רשומה ב-aoa_apps עם שם, ריפו נכון וכתובת חיה שעונה.
// 2. חזרה: האתר החי טוען את כפתור הלוגו A&I (ai-menu.js) ומציב אותו בדף.
// בלי תלויות. רץ ב-Node 22: node scripts/check-aoa.mjs
// המפתח למטה הוא מפתח ציבורי לקריאה בלבד (publishable), והטבלה פתוחה לקריאה לכולם.
const REGISTRY = "https://ktqmwpbzcnzkhjskqisy.supabase.co/rest/v1/aoa_apps";
const KEY = "sb_publishable_IkreG7naPa1h-d4kGp1gpA_sLU4tg5q";
const AI_MENU = "https://appofapp-gh.vercel.app/ai-menu.js";
const APPS = [
  { id: "app-1776256582262", github: "https://github.com/Anat1969/Korelaztiot-GH" },
  { id: "app-1776435062213", github: "https://github.com/Anat1969/Korelaztiot-GH" },
];

let failed = 0;
const check = (name, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
  if (!pass) failed++;
};
const get = async (url, opts) => {
  for (let i = 0; i < 3; i++) {
    try {
      return await fetch(url, { redirect: "follow", ...opts });
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
};

const menu = await get(AI_MENU);
check("קובץ כפתור הלוגו זמין באפליקציית האפליקציות", menu.ok, `${menu.status}`);

for (const app of APPS) {
  const res = await get(`${REGISTRY}?id=eq.${app.id}&select=id,data`, { headers: { apikey: KEY } });
  const rows = res.ok ? await res.json() : [];
  const row = rows[0]?.data;
  check(`${app.id}: רשומה ב-aoa_apps`, !!row, `${res.status}`);
  if (!row) continue;
  const label = row.name || app.id;
  check(`${label}: יש שם`, !!row.name);
  check(`${label}: הריפו ברישום`, (row.githubUrl ?? "").toLowerCase() === app.github.toLowerCase(), row.githubUrl);
  check(`${label}: כתובת חיה ברישום`, !!row.websiteUrl, row.websiteUrl || "ריקה");
  if (!row.websiteUrl) continue;
  const site = await get(row.websiteUrl);
  check(`${label}: הכתובת עונה`, site.ok, `${site.status} ${row.websiteUrl}`);
  const html = site.ok ? await site.text() : "";
  check(`${label}: האתר טוען את כפתור הלוגו`, html.includes(AI_MENU));
  // הרכיב עצמו נמצא בקוד שנבנה: מחפשים את התגית בקבצי ה-JS של האתר החי.
  const origin = new URL(row.websiteUrl).origin;
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => new URL(m[1], origin).href).filter((u) => u.startsWith(origin));
  let placed = false;
  for (const s of scripts) {
    const js = await (await get(s)).text();
    // התגית יכולה להופיע בגרשיים, בגרש או בגרש הפוך, לפי המכווץ.
    if (/["'`]ai-menu["'`]|<ai-menu/.test(js)) placed = true;
  }
  check(`${label}: כפתור הלוגו מוצב בדף`, placed, `${scripts.length} קבצי קוד`);
}

console.log(failed ? `\n${failed} בדיקות חיבור נכשלו` : "\nהאפליקציה מחוברת לאפליקציית האפליקציות");
process.exit(failed ? 1 : 0);
