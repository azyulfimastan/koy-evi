import type { Floor } from "./types";

const eq = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02;

/**
 * Köşe cam: iki dik duvarın birleştiği köşede, iki duvara da köşeye yakın (≤ tol) birer pencere konduysa
 * ve ikisinin denizlik/yüksekliği aynıysa ikisi köşeyi saracak şekilde birleşir (köşe dolgusu kalkar).
 * Dönüş: pencere id → { a?: karşı duvarın kalınlığı (duvarın a ucunda köşe), b?: (b ucunda köşe) }
 */
export function cornerWindows(fl: Floor, tol = 0.4): Map<string, { a?: number; b?: number }> {
  const out = new Map<string, { a?: number; b?: number }>();
  const len = (w: Floor["walls"][number]) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  // pencere kenarının duvar ucuna uzaklığı
  const gap = (o: Floor["openings"][number], w: Floor["walls"][number], end: "a" | "b") => (end === "a" ? o.pos - o.w / 2 : len(w) - (o.pos + o.w / 2));
  const wins = (w: Floor["walls"][number]) => fl.openings.filter((o) => o.wall === w.id && o.kind === "window" && o.shape === "rect");
  for (const w of fl.walls) {
    for (const end of ["a", "b"] as const) {
      const p = w[end];
      const at = fl.walls.filter((x) => eq(x.a, p) || eq(x.b, p));
      if (at.length !== 2) continue; // yalnız iki duvarlı köşe
      const w2 = at.find((x) => x !== w)!;
      const end2: "a" | "b" = eq(w2.a, p) ? "a" : "b";
      // dik mi?
      const d1 = { x: w.b.x - w.a.x, y: w.b.y - w.a.y }, d2 = { x: w2.b.x - w2.a.x, y: w2.b.y - w2.a.y };
      const cr = Math.abs(d1.x * d2.y - d1.y * d2.x) / (len(w) * len(w2) || 1);
      if (cr < 0.9) continue;
      for (const o of wins(w)) {
        if (gap(o, w, end) > tol || gap(o, w, end) < -0.05) continue;
        const mate = wins(w2).find((q) => gap(q, w2, end2) <= tol && gap(q, w2, end2) >= -0.05 && Math.abs(q.sill - o.sill) < 0.06 && Math.abs(q.h - o.h) < 0.06);
        if (!mate) continue;
        const e1 = out.get(o.id) ?? {}; e1[end] = w2.t; out.set(o.id, e1);
        const e2 = out.get(mate.id) ?? {}; e2[end2] = w.t; out.set(mate.id, e2);
      }
    }
  }
  return out;
}

/** İki dik duvarın köşesine (nokta p) köşe cam koyar: her duvara köşeden `size` uzunlukta birer pencere (eskileri çakışanları siler). */
export function addCornerWindow(fl: Floor, p: { x: number; y: number }, size: [number, number], opt: { sill: number; h: number }, uid: () => string): boolean {
  const at = fl.walls.filter((x) => eq(x.a, p) || eq(x.b, p));
  if (at.length !== 2) return false;
  at.forEach((w, k) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const fromA = eq(w.a, p);
    const sz = size[k];
    const pos = fromA ? sz / 2 : L - sz / 2;
    fl.openings = fl.openings.filter((o) => !(o.wall === w.id && Math.abs(o.pos - pos) < (o.w + sz) / 2 + 0.05));
    fl.openings.push({ id: uid(), wall: w.id, pos, w: sz, h: opt.h, sill: opt.sill, kind: "window", shape: "rect", flip: false, hinge: false, style: "modern" });
  });
  return true;
}

type Pt = { x: number; y: number };
const cornerCount = (fl: Floor, p: Pt) => fl.walls.filter((x) => eq(x.a, p) || eq(x.b, p)).length;

/** salonun (adı verilen odanın) ön tarafındaki, tam iki duvarın buluştuğu dış köşe */
export function salonCornerPoint(fl: Floor, roomName = "Salon ve mutfak"): Pt | null {
  const r = fl.rooms.find((q) => q.name === roomName);
  if (!r) return null;
  const pts: Pt[] = [];
  for (const w of fl.walls) for (const p of [w.a, w.b]) if (!pts.some((q) => eq(q, p)) && cornerCount(fl, p) === 2 && p.y > r.seed.y + 0.5) pts.push(p);
  pts.sort((a, b) => Math.hypot(a.x - r.seed.x, a.y - r.seed.y) - Math.hypot(b.x - r.seed.x, b.y - r.seed.y));
  for (const p of pts) {
    const at = fl.walls.filter((x) => eq(x.a, p) || eq(x.b, p));
    const [w1, w2] = at;
    const d1 = { x: w1.b.x - w1.a.x, y: w1.b.y - w1.a.y }, d2 = { x: w2.b.x - w2.a.x, y: w2.b.y - w2.a.y };
    const cr = Math.abs(d1.x * d2.y - d1.y * d2.x) / ((Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) || 1);
    if (cr > 0.9 && Math.min(w1.t, w2.t) > 0.25) return p; // dik ve kalın (dış) duvarlar
  }
  return null;
}

/** salonun ön (güney) duvarında, salonun genişliğince tek parça boydan boya cam */
export function addSalonLongWindow(fl: Floor, opt: { sill: number; h: number }, uid: () => string, roomName = "Salon ve mutfak"): boolean {
  const r = fl.rooms.find((q) => q.name === roomName);
  if (!r) return false;
  // salonun hemen altındaki (güneyindeki) yatay dış duvar
  const cands = fl.walls.filter((w) => Math.abs(w.a.y - w.b.y) < 0.02 && w.a.y > r.seed.y && Math.min(w.a.x, w.b.x) < r.seed.x && Math.max(w.a.x, w.b.x) > r.seed.x && w.t > 0.25).sort((a, b) => a.a.y - b.a.y);
  const w = cands[0];
  if (!w) return false;
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const dir = w.b.x >= w.a.x ? 1 : -1;
  // salonun yan sınırı: seed'den iki yana en yakın dikey duvar (kalın ya da ince) ya da dış duvar ucu
  const verts = fl.walls.filter((q) => Math.abs(q.a.x - q.b.x) < 0.02 && Math.min(q.a.y, q.b.y) < r.seed.y && Math.max(q.a.y, q.b.y) > r.seed.y);
  const left = Math.max(Math.min(w.a.x, w.b.x), ...verts.map((q) => q.a.x).filter((x) => x < r.seed.x));
  const right = Math.min(Math.max(w.a.x, w.b.x), ...verts.map((q) => q.a.x).filter((x) => x > r.seed.x));
  const x0 = left + 0.45, x1 = right - 0.45;
  if (x1 - x0 < 1.5) return false;
  const c = (x0 + x1) / 2, ww = x1 - x0;
  const pos = dir > 0 ? c - w.a.x : w.a.x - c;
  if (pos - ww / 2 < 0 || pos + ww / 2 > L) return false;
  fl.openings = fl.openings.filter((o) => !(o.wall === w.id && Math.abs(o.pos - pos) < (o.w + ww) / 2 + 0.05));
  fl.openings.push({ id: uid(), wall: w.id, pos: Math.round(pos * 1000) / 1000, w: Math.round(ww * 1000) / 1000, h: opt.h, sill: opt.sill, kind: "window", shape: "rect", flip: false, hinge: false, style: "modern" });
  return true;
}
