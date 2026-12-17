// "הורדה כ-PDF": the browser paints the sheet itself (html-to-image), so Hebrew and the fonts stay exactly as on screen.
// Both libraries load only on the click. An article or a work is one A4 page; a paper or an essay runs over as many pages as it needs.
export async function downloadPdf(node: HTMLElement, name: string): Promise<void> {
  const [{ toPng }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  const png = await toPng(node, { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: true });
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image')); img.src = png; });
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const W = 210, H = 297, h = (img.height * W) / img.width;
  if (h <= H + 1) pdf.addImage(png, 'PNG', 0, 0, W, Math.min(h, H));
  else for (let y = 0, i = 0; y < h - 1; y += H, i++) { if (i) pdf.addPage(); pdf.addImage(png, 'PNG', 0, -y, W, h); }
  pdf.save(`${name}.pdf`);
}

/** One A4 page, never cut: the text shrinks in steps of 3% (down to 70%) until everything sits inside the frame. */
export function fitSheet(node: HTMLElement): number {
  let k = 1;
  node.style.setProperty('--fit', '1');
  while (node.scrollHeight > node.clientHeight + 1 && k > 0.7) { k = Math.round((k - 0.03) * 100) / 100; node.style.setProperty('--fit', String(k)); }
  return k;
}
