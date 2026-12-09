/* Duvar işlemleri (saf fonksiyonlar): en yakın köşeye kadar kes, duvarı dik yönde kaydır */
import type { Opening, Pt, Wall } from "./types";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** duvar üzerindeki "köşe" noktalarının (kesişme, T bağlantısı, uç) parametreleri 0..1 */
export function junctions(walls: Wall[], w: Wall): number[] {
  const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L = Math.hypot(vx, vy) || 1;
  const ts: number[] = [0, 1];
  for (const o of walls) {
    if (o.id === w.id) continue;
    // 1) başka duvarın ucu bu duvarın üstüne/yakınına geliyorsa
    for (const q of [o.a, o.b]) {
      const t = ((q.x - w.a.x) * vx + (q.y - w.a.y) * vy) / (L * L);
      if (t <= 0 || t >= 1) continue;
      const d = Math.hypot(q.x - (w.a.x + vx * t), q.y - (w.a.y + vy * t));
      if (d <= (w.t + o.t) / 2 + 0.03) ts.push(t);
    }
    // 2) iki duvar birbirini tam kesiyorsa
    const ox = o.b.x - o.a.x, oy = o.b.y - o.a.y;
    const den = vx * oy - vy * ox;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((o.a.x - w.a.x) * oy - (o.a.y - w.a.y) * ox) / den;
    const u = ((o.a.x - w.a.x) * vy - (o.a.y - w.a.y) * vx) / den;
    if (t > 0 && t < 1 && u > -0.001 && u < 1.001) ts.push(t);
  }
  return ts.sort((a, b) => a - b).filter((t, i, arr) => i === 0 || (t - arr[i - 1]) * L > 0.03);
}

/** Kes'te silinecek parçanın uç noktaları (önizleme için) */
export function trimRange(walls: Wall[], id: string, p: Pt): { a: Pt; b: Pt } | null {
  const w = walls.find((q) => q.id === id);
  if (!w) return null;
  const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L = Math.hypot(vx, vy);
  if (L < 0.05) return null;
  const tc = Math.max(0, Math.min(1, ((p.x - w.a.x) * vx + (p.y - w.a.y) * vy) / (L * L)));
  const ts = junctions(walls, w);
  let lo = 0, hi = 1;
  for (const t of ts) if (t <= tc + 1e-6) lo = Math.max(lo, t);
  for (const t of ts) if (t >= tc - 1e-6) { hi = t; break; }
  if (hi - lo < 1e-6) { lo = 0; hi = 1; }
  return { a: { x: w.a.x + vx * lo, y: w.a.y + vy * lo }, b: { x: w.a.x + vx * hi, y: w.a.y + vy * hi } };
}

/** Kes: tıklanan noktanın iki yanındaki en yakın köşelere kadar olan parçayı sil; kalan uçlar ayrı duvar olarak kalır */
export function trimAt(walls: Wall[], openings: Opening[], id: string, p: Pt, uid: () => string): { walls: Wall[]; openings: Opening[]; gone: string[]; removed: number } | null {
  const w = walls.find((q) => q.id === id);
  if (!w) return null;
  const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L = Math.hypot(vx, vy);
  if (L < 0.05) return null;
  const tc = Math.max(0, Math.min(1, ((p.x - w.a.x) * vx + (p.y - w.a.y) * vy) / (L * L)));
  const ts = junctions(walls, w);
  let lo = 0, hi = 1;
  for (const t of ts) { if (t <= tc + 1e-6) lo = Math.max(lo, t); }
  for (const t of [...ts].reverse()) { if (t >= tc - 1e-6) hi = Math.min(hi, t); }
  if (hi - lo < 1e-6) { lo = 0; hi = 1; }
  const at = (t: number): Pt => ({ x: r3(w.a.x + vx * t), y: r3(w.a.y + vy * t) });
  const pieces: { t0: number; t1: number }[] = [];
  if (lo * L > 0.05) pieces.push({ t0: 0, t1: lo });
  if ((1 - hi) * L > 0.05) pieces.push({ t0: hi, t1: 1 });
  const out: Wall[] = [];
  const idOf = new Map<number, string>();
  pieces.forEach((pc, i) => {
    const nid = i === 0 ? w.id : uid();
    idOf.set(i, nid);
    out.push({ ...w, id: nid, a: pc.t0 === 0 ? w.a : at(pc.t0), b: pc.t1 === 1 ? w.b : at(pc.t1) });
  });
  const ops: Opening[] = [];
  for (const o of openings) {
    if (o.wall !== w.id) { ops.push(o); continue; }
    const k = pieces.findIndex((pc) => o.pos >= pc.t0 * L && o.pos <= pc.t1 * L);
    if (k >= 0) ops.push({ ...o, wall: idOf.get(k)!, pos: r3(o.pos - pieces[k].t0 * L) });
  }
  const gone = pieces.length ? [] : [w.id];
  return { walls: [...walls.filter((q) => q.id !== w.id), ...out], openings: ops, gone, removed: r3((hi - lo) * L) as number };
}

/** Duvarı kendi dik yönünde kaydır; uçlarına ya da üstüne bağlı duvar uçları onunla gelir */
export function slideWall(walls: Wall[], id: string, dist: number): Wall[] {
  const w = walls.find((q) => q.id === id);
  if (!w || !dist) return walls;
  const vx = w.b.x - w.a.x, vy = w.b.y - w.a.y, L = Math.hypot(vx, vy) || 1;
  const nx = -vy / L, ny = vx / L;
  const dx = nx * dist, dy = ny * dist;
  const onWall = (q: Pt) => {
    const t = ((q.x - w.a.x) * vx + (q.y - w.a.y) * vy) / (L * L);
    if (t < -0.001 || t > 1.001) return false;
    return Math.hypot(q.x - (w.a.x + vx * t), q.y - (w.a.y + vy * t)) <= w.t / 2 + 0.03;
  };
  const mv = (q: Pt): Pt => ({ x: r3(q.x + dx), y: r3(q.y + dy) });
  return walls.map((o) => {
    if (o.id === w.id) return { ...o, a: mv(o.a), b: mv(o.b) };
    return { ...o, a: onWall(o.a) ? mv(o.a) : o.a, b: onWall(o.b) ? mv(o.b) : o.b };
  });
}
