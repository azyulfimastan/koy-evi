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

/** Bizim köy arsasının çevresi (Google Haritalar uydu görüntülerinden izlendi): batı yolu, kavşak yolu, doğu yolu, güney yolu, komşu evler. 1. arsa koordinatlarına göre. */
export const OUR_SURROUND: { kind: "tree" | "road" | "building"; name: string; x: number; y: number; rot: number; w: number; d: number; h: number; color: string }[] = [
  {kind: "road", name: "Batı yolu", x: 6.9, y: -1.7, rot: 96.5, w: 16.0, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: 4.9, y: 12.9, rot: 99.1, w: 15.1, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: 2.0, y: 24.0, rot: 113.6, w: 9.7, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -2.1, y: 31.2, rot: 126.8, w: 8.6, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -7.7, y: 39.0, rot: 124.9, w: 12.2, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -13.7, y: 48.4, rot: 120.7, w: 11.6, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -18.3, y: 57.6, rot: 111.0, w: 10.6, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -20.6, y: 66.2, rot: 97.6, w: 8.9, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Batı yolu", x: -20.5, y: 77.0, rot: 84.9, w: 14.4, d: 3.6, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Kavşak yolu", x: -41.9, y: 25.6, rot: -3.9, w: 30.8, d: 3.4, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Kavşak yolu", x: -17.9, y: 25.6, rot: 6.5, w: 19.0, d: 3.4, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Kavşak yolu", x: -4.3, y: 27.9, rot: 15.5, w: 10.3, d: 3.4, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 19.7, y: -2.4, rot: 44.8, w: 15.7, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 29.7, y: 7.6, rot: 45.0, w: 14.2, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 38.7, y: 18.1, rot: 53.3, w: 15.2, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 46.3, y: 29.7, rot: 60.5, w: 14.2, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 51.2, y: 42.0, rot: 76.1, w: 14.0, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 53.5, y: 56.4, rot: 85.2, w: 16.8, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Doğu yolu", x: 54.7, y: 70.3, rot: 84.6, w: 12.8, d: 3.2, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: -45.7, y: 88.3, rot: 15.5, w: 21.3, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: -25.8, y: 95.7, rot: 25.1, w: 22.9, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: -7.7, y: 106.5, rot: 36.8, w: 21.1, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 9.5, y: 112.1, rot: -3.0, w: 19.0, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 27.5, y: 107.9, rot: -22.6, w: 20.1, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 42.6, y: 98.7, rot: -41.6, w: 17.4, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 54.9, y: 84.4, rot: -55.4, w: 22.1, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 67.1, y: 69.4, rot: -45.0, w: 18.3, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "road", name: "Güney yolu", x: 80.1, y: 61.7, rot: -12.8, w: 14.8, d: 4.0, h: 0.05, color: "#9a948a"},
  {kind: "building", name: "Komşu ev (turuncu çatı)", x: -32.2, y: 30.8, rot: -3.0, w: 14.0, d: 7.0, h: 5.5, color: "#d9c7a8"},
  {kind: "building", name: "Komşu ev (uzun)", x: -15.5, y: 32.7, rot: -3.0, w: 12.0, d: 4.5, h: 5, color: "#d8cdb8"},
  {kind: "building", name: "Komşu küçük ev (kırmızı)", x: -23.8, y: 37.4, rot: -3.0, w: 6.0, d: 4.5, h: 4, color: "#c9a99a"},
  {kind: "building", name: "Komşu ev", x: -26.8, y: 46.5, rot: -3.0, w: 9.0, d: 8.0, h: 5.5, color: "#d6c2a4"},
  {kind: "building", name: "Komşu ev (beyaz-kiremit)", x: -35.5, y: 73.0, rot: -3.0, w: 13.0, d: 13.0, h: 6.5, color: "#e6dfd0"},
  {kind: "building", name: "Komşu ev (kırmızı çatı)", x: -7.9, y: 73.6, rot: -3.0, w: 16.5, d: 10.0, h: 6, color: "#d8cdb8"},
  {kind: "building", name: "Komşu ek bina (gri çatı)", x: 10.9, y: 69.1, rot: -3.0, w: 9.0, d: 6.0, h: 3.5, color: "#c9c9c9"},
  {kind: "tree", name: "Büyük ağaç", x: 14.4, y: 51.4, rot: 0, w: 8.5, d: 8.5, h: 6.5, color: "#5b8f3c"},
  {kind: "tree", name: "Çalı/ağaç", x: 30.7, y: 37.3, rot: 0, w: 2.6, d: 2.6, h: 4, color: "#5b8f3c"},
  {kind: "tree", name: "Ağaç", x: -51.5, y: 52.8, rot: 0, w: 5, d: 5, h: 6.5, color: "#5b8f3c"},
  {kind: "tree", name: "Ağaç", x: -50.8, y: 75.8, rot: 0, w: 5, d: 5, h: 6.5, color: "#5b8f3c"},
  {kind: "tree", name: "Ağaç", x: -30.2, y: 19.7, rot: 0, w: 3.5, d: 3.5, h: 6.5, color: "#5b8f3c"},
];
