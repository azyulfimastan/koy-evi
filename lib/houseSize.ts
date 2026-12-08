import type { Floor, FullData, Pt } from "./types";
import { frameAngle, mainWalls } from "./roomOps";

const rot = (p: Pt, a: number): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export type HouseBox = { th: number; x0: number; x1: number; y0: number; y1: number; t: number; W: number; D: number };

/** Evin ana çerçevesi (dış ölçü, duvar kalınlığı dahil), evin kendi ekseninde */
export function houseBox(fl: Pick<Floor, "walls">): HouseBox | null {
  const mw = mainWalls(fl);
  if (mw.length < 3) return null;
  const th = frameAngle({ walls: mw });
  const ps = mw.flatMap((w) => [w.a, w.b]).map((p) => rot(p, -th));
  const x0 = Math.min(...ps.map((p) => p.x)), x1 = Math.max(...ps.map((p) => p.x));
  const y0 = Math.min(...ps.map((p) => p.y)), y1 = Math.max(...ps.map((p) => p.y));
  const t = Math.max(...mw.map((w) => w.t));
  return { th, x0, x1, y0, y1, t, W: x1 - x0 + t, D: y1 - y0 + t };
}

/** Bütün evi (tüm katlar) yeni dış ölçüye orantılı büyüt/küçült; kapı-pencere genişlikleri aynı kalır */
export function scaleHouse(f: FullData, b: HouseBox, W: number, D: number): FullData {
  const sx = (W - b.t) / Math.max(0.01, b.x1 - b.x0), sy = (D - b.t) / Math.max(0.01, b.y1 - b.y0);
  const P = (p: Pt): Pt => { const l = rot(p, -b.th); const q = rot({ x: b.x0 + (l.x - b.x0) * sx, y: b.y0 + (l.y - b.y0) * sy }, b.th); return { x: r3(q.x), y: r3(q.y) }; };
  const len = (a: Pt, c: Pt) => Math.hypot(c.x - a.x, c.y - a.y);
  const floors = f.floors.map((fl) => {
    const walls = fl.walls.map((w) => ({ ...w, a: P(w.a), b: P(w.b) }));
    const k = new Map(fl.walls.map((w, i) => [w.id, { L0: len(w.a, w.b), L1: len(walls[i].a, walls[i].b) }]));
    const sc = (wid: string, pos: number, wd: number) => { const q = k.get(wid); if (!q || !q.L0) return pos; const L = q.L1; return r3(Math.min(Math.max(pos * (L / q.L0), wd / 2), Math.max(wd / 2, L - wd / 2))); };
    return {
      ...fl,
      walls,
      openings: fl.openings.map((o) => ({ ...o, pos: sc(o.wall, o.pos, o.w) })),
      balconies: (fl.balconies ?? []).map((q) => ({ ...q, pos: sc(q.wall, q.pos, q.w) })),
      rooms: fl.rooms.map((r) => ({ ...r, seed: P(r.seed) })),
      items: fl.items.map((it) => ({ ...it, ...P({ x: it.x, y: it.y }) })),
      stairs: fl.stairs.map((st) => ({ ...st, ...P({ x: st.x, y: st.y }) })),
      cols: fl.cols?.map((c) => ({ ...c, ...P({ x: c.x, y: c.y }) })),
    };
  });
  return { ...f, floors };
}
