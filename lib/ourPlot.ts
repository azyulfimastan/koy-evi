/** Bizim köy arsası: Google Haritalar uydu görüntüsünden ölçekle (20 m çubuğu) çıkarıldı; ölçüler yaklaşık (±1–2 m), kuzey üstte. */
export const OUR_PLOT: { x: number; y: number }[] = [
  { x: 26.4, y: 0.0 }, { x: 47.4, y: 33.9 }, { x: 15.6, y: 54.1 }, { x: 0.0, y: 35.5 }, { x: 11.0, y: 6.1 },
];
export const OUR_PLOT_AREA = 1466;
/** 2. arsa: Arsa Ölçer ekran görüntüsünden (kenar uzunlukları 15,5 / 40,9 / 36,1 / 29,1 / 47,7 m; 1734,7 m²), kuzey üstte */
export const OUR_PLOT2: { x: number; y: number }[] = [
  { x: 17.0, y: 0.0 }, { x: 28.9, y: 9.9 }, { x: 48.5, y: 45.9 }, { x: 18.8, y: 66.7 }, { x: 0.0, y: 44.7 },
];
export const OUR_PLOT2_AREA = 1735;
/** 3. arsa: Arsa Ölçer ekran görüntüsünden (18,4 / 44,1 / 37,1 / 32,4 / 44,4 m; 1847,9 m²), kuzey üstte */
export const OUR_PLOT3: { x: number; y: number }[] = [
  { x: 12.1, y: 0.0 }, { x: 26.7, y: 11.3 }, { x: 50.2, y: 48.6 }, { x: 19.1, y: 68.9 }, { x: 0.0, y: 42.9 },
];

export function inside(p: { x: number; y: number }, poly: { x: number; y: number }[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function edgeDist(p: { x: number; y: number }, poly: { x: number; y: number }[]) {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
    m = Math.min(m, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return m;
}
/** w×d boyutlu bir ev, arsanın içinde en ferah nereye oturur? (merkez, sığıyor mu) */
export function placeInOurPlot(w: number, d: number, margin = 1.5, poly: { x: number; y: number }[] = OUR_PLOT): { cx: number; cy: number; fits: boolean } {
  const maxX = Math.max(...poly.map((q) => q.x)), maxY = Math.max(...poly.map((q) => q.y));
  let best = { cx: maxX / 2, cy: maxY / 2, fits: false, score: -Infinity };
  const hw = w / 2 + margin, hd = d / 2 + margin;
  for (let cy = 0; cy <= maxY; cy += 0.5)
    for (let cx = 0; cx <= maxX; cx += 0.5) {
      const corners = [{ x: cx - hw, y: cy - hd }, { x: cx + hw, y: cy - hd }, { x: cx + hw, y: cy + hd }, { x: cx - hw, y: cy + hd }];
      const fits = corners.every((q) => inside(q, poly)) && !poly.some((v) => Math.abs(v.x - cx) < hw && Math.abs(v.y - cy) < hd);
      const score = (fits ? 1000 : 0) + (inside({ x: cx, y: cy }, poly) ? edgeDist({ x: cx, y: cy }, poly) : -1);
      if (score > best.score) best = { cx, cy, fits, score };
    }
  return { cx: best.cx, cy: best.cy, fits: best.fits };
}
