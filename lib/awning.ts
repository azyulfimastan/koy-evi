import type { Awning, FullData } from "./types";
import { inRegion, regionAt, rasterize } from "./rooms";

const segHit = (p1: { x: number; y: number }, p2: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
  const d = (p2.x - p1.x) * (b.y - a.y) - (p2.y - p1.y) * (b.x - a.x);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((a.x - p1.x) * (b.y - a.y) - (a.y - p1.y) * (b.x - a.x)) / d;
  const u = ((a.x - p1.x) * (p2.y - p1.y) - (a.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 0.01 && t <= 1 && u >= 0 && u <= 1;
};

/** kahve alanı (tente + sofra): salona/mutfağa bakan, verandası olmayan bir dış duvara ekler. Yerinde değiştirir. */
export function addAwning(full: FullData, open = true, color = "#5d6166"): Awning | null {
  const fl = full.floors[0];
  if (!fl || !fl.walls.length) return null;
  const pts = fl.walls.flatMap((w) => [w.a, w.b]);
  const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
  const ras = rasterize(fl.walls);
  const salons = fl.rooms.filter((r) => /salon|mutfak/i.test(r.name)).map((r) => regionAt(ras, r.seed)).filter((g) => g && !g.open);
  let best: { w: (typeof fl.walls)[number]; score: number; n: { x: number; y: number }; ts: number[] } | null = null;
  for (const w of fl.walls) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (L < 3) continue;
    if ((fl.porches ?? []).some((p) => p.wall === w.id)) continue;
    const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
    let n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L };
    if (n.x * (m.x - cx) + n.y * (m.y - cy) < 0) n = { x: -n.x, y: -n.y };
    if (fl.walls.some((q) => q !== w && segHit(m, { x: m.x + n.x * 30, y: m.y + n.y * 30 }, q.a, q.b))) continue; // dış duvar değil
    // duvarın hangi kısmının iç tarafında salon/mutfak var (0,5 m içeriden örnekle)
    const ts: number[] = [];
    for (let k = 0; k <= 24; k++) {
      const t = (L * k) / 24, q = { x: w.a.x + ((w.b.x - w.a.x) * k) / 24 - n.x * 0.5, y: w.a.y + ((w.b.y - w.a.y) * k) / 24 - n.y * 0.5 };
      if (salons.some((g) => g && inRegion(g, q))) ts.push(t);
    }
    const near = ts.length ? 4 + (ts.length / 25) * 4 : 0;
    const wins = fl.openings.filter((q) => q.wall === w.id).length;
    const score = near + Math.min(L, 8) * 0.3 + Math.min(wins, 3) * 0.3;
    if (!best || score > best.score) best = { w, score, n, ts };
  }
  if (!best) return null;
  const w = best.w, L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
  const side = (best.n.x * -uy + best.n.y * ux >= 0 ? 1 : -1) as 1 | -1;
  const ts = best.ts;
  const a0 = ts.length ? Math.min(...ts) : 0, a1 = ts.length ? Math.max(...ts) : L;
  const aw0 = Math.min(L - 0.6, 4.8, Math.max(3, a1 - a0 - 0.4));
  const pos0 = Math.max(aw0 / 2 + 0.2, Math.min(L - aw0 / 2 - 0.2, ts.length ? (a0 + a1) / 2 : L / 2));
  const aw: Awning = { id: "awn" + Math.random().toString(36).slice(2, 8), wall: w.id, pos: pos0, w: aw0, d: 2.8, side, open, color, table: true };
  fl.awnings = [aw];
  return aw;
}
