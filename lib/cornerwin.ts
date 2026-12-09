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
