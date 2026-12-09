/* Kalıcı bağlar (SolidWorks tarzı): paralel, eşit uzunluk, dik, yatay, dikey, sabit ölçü, köşe hizası.
   Duvar uçları birleşik köşelere (vertex) bölünür; bağlar tekrarlı izdüşümle çözülür.
   Kullanıcının o anda değiştirdiği köşeler "sabit" (pin) tutulur, bağlı diğer parçalar ona uyar. */
import type { Floor, Pt, Wall } from "./types";

export type ConKind = "h" | "v" | "len" | "par" | "eq" | "perp" | "alignH" | "alignV" | "dist";
/** w: duvar kimliği; e: köşe (a/b) — köşe bağlarında kullanılır */
export type ConRef = { w: string; e?: "a" | "b" };
export type Con = { id: string; k: ConKind; r: ConRef[]; v?: number };

export const CON_LABEL: Record<ConKind, string> = { h: "Yatay", v: "Dikey", len: "Sabit ölçü", par: "Paralel", eq: "Eşit uzunluk", perp: "Dik", alignH: "Aynı hizada (yatay)", alignV: "Aynı hizada (dikey)", dist: "Sabit mesafe" };
export const CON_SYM: Record<ConKind, string> = { h: "─", v: "│", len: "📏", par: "∥", eq: "＝", perp: "⟂", alignH: "↔", alignV: "↕", dist: "⟷" };

const TOL = 0.011;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

type V = { x: number; y: number; w: number };

/** duvar uçlarını birleşik köşelere ayır */
function vertices(walls: Wall[], pinned: Pt[]) {
  const vs: V[] = [];
  const idx = new Map<string, [number, number]>();
  const find = (p: Pt) => {
    for (let i = 0; i < vs.length; i++) if (Math.abs(vs[i].x - p.x) < TOL && Math.abs(vs[i].y - p.y) < TOL) return i;
    vs.push({ x: p.x, y: p.y, w: 1 });
    return vs.length - 1;
  };
  for (const w of walls) idx.set(w.id, [find(w.a), find(w.b)]);
  for (const p of pinned) for (const v of vs) if (Math.abs(v.x - p.x) < TOL && Math.abs(v.y - p.y) < TOL) v.w = 0;
  return { vs, idx };
}

const ang = (a: V, b: V) => Math.atan2(b.y - a.y, b.x - a.x);
/** (-π/2, π/2] aralığına indir (doğrular yönsüz) */
const norm = (t: number) => {
  let x = t % Math.PI;
  if (x > Math.PI / 2) x -= Math.PI;
  if (x <= -Math.PI / 2) x += Math.PI;
  return x;
};

/** a→b farkını δ kadar değiştir: ağırlıklara göre iki köşe paylaşır */
function shift(a: V, b: V, dx: number, dy: number) {
  const W = a.w + b.w;
  if (W <= 0) return;
  a.x -= (dx * a.w) / W; a.y -= (dy * a.w) / W;
  b.x += (dx * b.w) / W; b.y += (dy * b.w) / W;
}
/** duvarı açıyla döndür: tek ucu sabitse onun etrafında, değilse ortasında */
function rotate(a: V, b: V, t: number) {
  if (a.w <= 0 && b.w <= 0) return;
  const pa = a.w <= 0, pb = b.w <= 0;
  const cx = pa ? a.x : pb ? b.x : (a.x + b.x) / 2, cy = pa ? a.y : pb ? b.y : (a.y + b.y) / 2;
  const c = Math.cos(t), s = Math.sin(t);
  const rot = (v: V) => { const dx = v.x - cx, dy = v.y - cy; v.x = cx + dx * c - dy * s; v.y = cy + dx * s + dy * c; };
  if (!pa) rot(a);
  if (!pb) rot(b);
}
const setLen = (a: V, b: V, L: number) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < 1e-6) return;
  const k = L / d - 1;
  shift(a, b, (b.x - a.x) * k, (b.y - a.y) * k);
};

export type SolveOut = { walls: Wall[]; err: number };

/** bağları çöz. pinned: bu noktadaki köşeler yerinden oynamaz */
export function solveWalls(walls: Wall[], cons: Con[], pinned: Pt[] = []): SolveOut {
  if (!cons.length) return { walls, err: 0 };
  const { vs, idx } = vertices(walls, pinned);
  const ref = (r: ConRef): [V, V] | null => {
    const q = idx.get(r.w);
    return q ? [vs[q[0]], vs[q[1]]] : null;
  };
  const pt = (r: ConRef): V | null => { const q = idx.get(r.w); return q ? vs[r.e === "b" ? q[1] : q[0]] : null; };
  const ww = (a: V, b: V) => (a.w + b.w) / 2;
  const step = (c: Con): number => {
    let e = 0;
    if (c.k === "h" || c.k === "v" || c.k === "len") {
      const q = ref(c.r[0]);
      if (!q) return 0;
      const [a, b] = q;
      if (c.k === "h") { e = Math.abs(b.y - a.y); shift(a, b, 0, -(b.y - a.y)); }
      else if (c.k === "v") { e = Math.abs(b.x - a.x); shift(a, b, -(b.x - a.x), 0); }
      else { const L = Math.hypot(b.x - a.x, b.y - a.y); e = Math.abs(L - (c.v ?? L)); setLen(a, b, c.v ?? L); }
    } else if (c.k === "par" || c.k === "perp") {
      const q1 = ref(c.r[0]), q2 = ref(c.r[1]);
      if (!q1 || !q2) return 0;
      const d = norm(ang(q2[0], q2[1]) - ang(q1[0], q1[1]) - (c.k === "perp" ? Math.PI / 2 : 0));
      const w1 = ww(q1[0], q1[1]), w2 = ww(q2[0], q2[1]);
      if (w1 + w2 <= 0) return Math.abs(d);
      const L = Math.min(Math.hypot(q1[1].x - q1[0].x, q1[1].y - q1[0].y), Math.hypot(q2[1].x - q2[0].x, q2[1].y - q2[0].y));
      e = Math.abs(Math.sin(d)) * L;
      rotate(q1[0], q1[1], (d * w1) / (w1 + w2));
      rotate(q2[0], q2[1], (-d * w2) / (w1 + w2));
    } else if (c.k === "eq") {
      const q1 = ref(c.r[0]), q2 = ref(c.r[1]);
      if (!q1 || !q2) return 0;
      const L1 = Math.hypot(q1[1].x - q1[0].x, q1[1].y - q1[0].y), L2 = Math.hypot(q2[1].x - q2[0].x, q2[1].y - q2[0].y);
      const w1 = ww(q1[0], q1[1]), w2 = ww(q2[0], q2[1]);
      e = Math.abs(L1 - L2);
      if (w1 + w2 <= 0) return e;
      const T = w1 <= 0 ? L1 : w2 <= 0 ? L2 : (L1 + L2) / 2;
      setLen(q1[0], q1[1], T);
      setLen(q2[0], q2[1], T);
    } else if (c.k === "alignH" || c.k === "alignV" || c.k === "dist") {
      const a = pt(c.r[0]), b = pt(c.r[1]);
      if (!a || !b) return 0;
      if (c.k === "alignH") { e = Math.abs(b.y - a.y); shift(a, b, 0, -(b.y - a.y)); }
      else if (c.k === "alignV") { e = Math.abs(b.x - a.x); shift(a, b, -(b.x - a.x), 0); }
      else { const L = Math.hypot(b.x - a.x, b.y - a.y); e = Math.abs(L - (c.v ?? L)); setLen(a, b, c.v ?? L); }
    }
    return e;
  };
  let err = 0;
  for (let it = 0; it < 120; it++) {
    err = 0;
    for (const c of cons) err = Math.max(err, step(c));
    if (err < 1e-6) break;
  }
  // son hata: bir tur daha ölç (bozmadan)
  const snap = vs.map((v) => ({ x: v.x, y: v.y }));
  err = 0;
  for (const c of cons) err = Math.max(err, step(c));
  vs.forEach((v, i) => { v.x = snap[i].x; v.y = snap[i].y; });
  const out = walls.map((w) => {
    const q = idx.get(w.id)!;
    return { ...w, a: { x: r3(vs[q[0]].x), y: r3(vs[q[0]].y) }, b: { x: r3(vs[q[1]].x), y: r3(vs[q[1]].y) } };
  });
  return { walls: out, err };
}

const moved = (p: Pt, q: Pt) => Math.abs(p.x - q.x) > 0.004 || Math.abs(p.y - q.y) > 0.004;

/** bir düzenleme sonrası: silinen duvarların bağlarını at, değişen köşeleri sabit tutup bağları çöz.
    ok=false: bağlarla çelişiyor (düzenleme uygulanmamalı) */
export function applyCons(prev: Floor, next: Floor, extraPins: Pt[] = []): { floor: Floor; ok: boolean; err: number } {
  const ids = new Set(next.walls.map((w) => w.id));
  const cons = (next.cons ?? []).filter((c) => c.r.every((r) => ids.has(r.w)));
  if (!cons.length) return { floor: cons.length === (next.cons ?? []).length ? next : { ...next, cons }, ok: true, err: 0 };
  const before = new Map(prev.walls.map((w) => [w.id, w]));
  const pins: Pt[] = [...extraPins];
  for (const w of next.walls) {
    const o = before.get(w.id);
    if (!o) { pins.push(w.a, w.b); continue; }
    if (moved(o.a, w.a)) pins.push(w.a);
    if (moved(o.b, w.b)) pins.push(w.b);
  }
  const r = solveWalls(next.walls, cons, pins);
  // kısalan duvarlarda kapı/pencere duvardan taşmasın
  const len = new Map(r.walls.map((w) => [w.id, Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)]));
  const openings = next.openings.map((o) => {
    const L = len.get(o.wall);
    if (L === undefined) return o;
    const hi = Math.max(o.w / 2 + 0.02, L - o.w / 2 - 0.02);
    return o.pos > hi ? { ...o, pos: r3(hi) } : o;
  });
  return { floor: { ...next, walls: r.walls, openings, cons }, ok: r.err <= 0.03, err: r.err };
}
