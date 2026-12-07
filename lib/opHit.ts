import type { Floor, Opening, Wall } from "./types";

/** duvar boyunca konum (a ucundan metre) ve duvara dik uzaklık */
export function alongWall(w: Wall, x: number, y: number) {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
  const dx = x - w.a.x, dy = y - w.a.y;
  return { s: dx * ux + dy * uy, d: Math.abs(-dx * uy + dy * ux), L };
}

/** plandaki (x,y) noktasına denk gelen kapı/pencere */
export function opAt(fl: Floor | undefined, x: number, y: number, h?: number): { op: Opening; wall: Wall } | null {
  if (!fl) return null;
  let best: { op: Opening; wall: Wall; d: number } | null = null;
  for (const op of fl.openings) {
    const w = fl.walls.find((q) => q.id === op.wall);
    if (!w) continue;
    const { s, d } = alongWall(w, x, y);
    if (d > w.t / 2 + 0.25 || Math.abs(s - op.pos) > op.w / 2 + 0.05) continue;
    if (h != null && (h < op.sill - 0.08 || h > op.sill + op.h + 0.08)) continue;
    if (!best || d < best.d) best = { op, wall: w, d };
  }
  return best;
}

/** duvara (x,y) noktasında kapı/pencere sığar mı? sığarsa konumu döndürür */
export function fitOpening(fl: Floor, w: Wall, pos: number, width: number, skipId?: string): number | null {
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  if (L < width + 0.2) return null;
  const p = Math.max(width / 2 + 0.1, Math.min(L - width / 2 - 0.1, pos));
  const clash = fl.openings.some((o) => o.wall === w.id && o.id !== skipId && Math.abs(o.pos - p) < (o.w + width) / 2 + 0.1);
  return clash ? null : p;
}
