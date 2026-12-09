import type { Opening, Pt, Wall } from "./types";
import { newId } from "./wizard";

const eq = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 0.003;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Bir duvar köşesini yuvarlar (radius): iki duvarın ucunu kısaltır, aralarına teğet yay (kısa duvar parçaları) ekler.
    Köşede tam iki duvar buluşmalı. Hata olursa { error } döner. */
export function filletCorner(walls: Wall[], openings: Opening[], P: Pt, r: number): { walls: Wall[]; openings: Opening[] } | { error: string } {
  if (!(r >= 0.05 && r <= 20)) return { error: "Radius 0,05 ile 20 m arasında olmalı." };
  const at = walls.filter((w) => eq(w.a, P) || eq(w.b, P));
  if (at.length !== 2) return { error: "Bu köşede tam iki duvar buluşmalı." };
  const [w1, w2] = at;
  const far1 = eq(w1.a, P) ? w1.b : w1.a;
  const far2 = eq(w2.a, P) ? w2.b : w2.a;
  const len1 = Math.hypot(far1.x - P.x, far1.y - P.y), len2 = Math.hypot(far2.x - P.x, far2.y - P.y);
  if (len1 < 0.1 || len2 < 0.1) return { error: "Duvar çok kısa." };
  const u1 = { x: (far1.x - P.x) / len1, y: (far1.y - P.y) / len1 };
  const u2 = { x: (far2.x - P.x) / len2, y: (far2.y - P.y) / len2 };
  const cos = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const th = Math.acos(cos); // iki duvar arasındaki açı
  if (th < 0.17 || th > Math.PI - 0.05) return { error: "Bu köşe düze çok yakın ya da çok dar; yuvarlanamaz." };
  const d = r / Math.tan(th / 2);
  if (d > len1 - 0.05 || d > len2 - 0.05) {
    const maxR = Math.min(len1, len2) * Math.tan(th / 2);
    return { error: `Radius bu duvarlar için çok büyük (en çok ${(Math.floor(maxR * 20) / 20).toFixed(2).replace(".", ",")} m).` };
  }
  const T1: Pt = { x: r3(P.x + u1.x * d), y: r3(P.y + u1.y * d) };
  const T2: Pt = { x: r3(P.x + u2.x * d), y: r3(P.y + u2.y * d) };
  const bis = { x: u1.x + u2.x, y: u1.y + u2.y };
  const bl = Math.hypot(bis.x, bis.y) || 1;
  const k = r / Math.sin(th / 2);
  const C = { x: P.x + (bis.x / bl) * k, y: P.y + (bis.y / bl) * k };
  const a1 = Math.atan2(T1.y - C.y, T1.x - C.x);
  let sweep = Math.atan2(T2.y - C.y, T2.x - C.x) - a1;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const N = Math.max(3, Math.ceil((Math.abs(sweep) * 180) / Math.PI / 15));
  const pts: Pt[] = [T1];
  for (let i = 1; i < N; i++) pts.push({ x: r3(C.x + r * Math.cos(a1 + (sweep * i) / N)), y: r3(C.y + r * Math.sin(a1 + (sweep * i) / N)) });
  pts.push(T2);

  const shift = new Map<string, number>(); // a ucu kısalan duvarda açıklık konumu kayar
  const newLen = new Map<string, number>();
  const nw = walls.map((w) => {
    if (w.id !== w1.id && w.id !== w2.id) return w;
    const T = w.id === w1.id ? T1 : T2;
    const out = { ...w };
    const full = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (eq(w.a, P)) { out.a = { ...T }; shift.set(w.id, d); } else out.b = { ...T };
    newLen.set(w.id, full - d);
    return out;
  });
  const grp = w1.grp ?? w2.grp;
  for (let i = 0; i < pts.length - 1; i++) {
    const nwWall: Wall = { id: newId(), a: pts[i], b: pts[i + 1], t: w1.t, color: w1.color };
    if (w1.ext) nwWall.ext = w1.ext;
    if (w1.extTex) nwWall.extTex = w1.extTex;
    if (w1.int) nwWall.int = w1.int;
    if (w1.h !== undefined) nwWall.h = w1.h;
    if (grp) nwWall.grp = grp;
    nw.push(nwWall);
  }
  const no: Opening[] = [];
  for (const o of openings) {
    const L = newLen.get(o.wall);
    if (L === undefined) { no.push(o); continue; }
    const pos = o.pos - (shift.get(o.wall) ?? 0);
    if (pos - o.w / 2 < 0.05 || pos + o.w / 2 > L - 0.05) continue; // kesilen kısma düşen açıklık kalkar
    no.push({ ...o, pos });
  }
  return { walls: nw, openings: no };
}
