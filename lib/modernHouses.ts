import type { FullData, Wall } from "./types";
import { REVIZE } from "./exampleHouses";
import { FACADES, applyFacade } from "./facade";
import { dressRooms, furnishFloor } from "./furnish";
import { GATE_PREFIX, gateName, isGate, isPerimeterFence, perimeterFence } from "./land";

const uid = () => Math.random().toString(36).slice(2, 10);
const same = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.y - q.y) < 1e-3;

/** kattaki bir dış duvarı dışarı it (çıkma): bağlı dik duvarlar uzar, aynı doğrultudaki komşuya ara duvar eklenir */
export function pushWallOut(fl: FullData["floors"][number], wid: string, dist: number) {
  const w = fl.walls.find((q) => q.id === wid);
  if (!w) return;
  const pts = fl.walls.flatMap((q) => [q.a, q.b]);
  const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
  const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
  let n = { x: -u.y, y: u.x };
  if (n.x * ((w.a.x + w.b.x) / 2 - cx) + n.y * ((w.a.y + w.b.y) / 2 - cy) < 0) n = { x: -n.x, y: -n.y };
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const na = { x: r3(w.a.x + n.x * dist), y: r3(w.a.y + n.y * dist) }, nb = { x: r3(w.b.x + n.x * dist), y: r3(w.b.y + n.y * dist) };
  const extra: Wall[] = [];
  fl.walls = fl.walls.map((q) => {
    if (q.id === wid) return { ...q, a: na, b: nb };
    let r = q;
    for (const [old, nw] of [[w.a, na], [w.b, nb]] as const)
      for (const end of ["a", "b"] as const) {
        if (!same(r[end], old)) continue;
        const ql = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y) || 1;
        const par = Math.abs(((r.b.x - r.a.x) / ql) * u.y - ((r.b.y - r.a.y) / ql) * u.x) < 0.05;
        if (par) extra.push({ id: uid(), a: old, b: nw, t: w.t, color: w.color });
        else r = { ...r, [end]: nw };
      }
    return r;
  });
  fl.walls.push(...extra);
}

/** revize evini fotoğraflardaki gibi modernleştir */
export function modernize(full0: FullData, opt: { cantilever: number }): FullData {
  let full = applyFacade(full0, FACADES.find((f) => f.key === "ustahsap")!);
  full = { ...full, roof: { ...full.roof, kind: full.roof.kind === "none" ? "none" : "hip", overhang: 1.0 } };
  const top = full.floors.length - 1;
  full.floors = full.floors.map((fl, i) => ({
    ...fl,
    walls: fl.walls.map((w) => ({ ...w })),
    openings: fl.openings.map((o) => (o.kind === "window" ? { ...o, style: i === top && top > 0 ? ("roller" as const) : ("modern" as const) } : o)),
    balconies: (fl.balconies ?? []).map((b) => ({ ...b, rail: "glass" as const })),
  }));
  if (top > 0 && opt.cantilever > 0) {
    // üst katın güney (plan +y) tarafındaki en uzun dış duvarını dışarı çıkar
    const fl = full.floors[top];
    const ys = fl.walls.flatMap((w) => [w.a.y, w.b.y]);
    const maxY = Math.max(...ys);
    const south = fl.walls
      .filter((w) => Math.abs(w.a.y - maxY) < 0.05 && Math.abs(w.b.y - maxY) < 0.05)
      .sort((a, b) => Math.abs(b.b.x - b.a.x) - Math.abs(a.b.x - a.a.x))[0];
    if (south) pushWallOut(fl, south.id, opt.cantilever);
  }
  // boş odalar hazır eşyalı gelsin
  full.floors = full.floors.map((fl) => { const r = furnishFloor(fl, uid); return { ...fl, rooms: dressRooms(fl.rooms), items: [...fl.items, ...r.items] }; });
  // modern lama çit + elektrikli sürgülü giriş kapısı
  const objs = full.env.objs;
  const gate = objs.find(isGate);
  if (objs.some(isPerimeterFence)) {
    const gp = gate ? { x: gate.x, y: gate.y } : undefined;
    full.env = { ...full.env, objs: [...objs.filter((o) => !isPerimeterFence(o)), ...perimeterFence(full.plot.points, "lama", uid, gp)] };
  }
  full.env = { ...full.env, objs: full.env.objs.map((o) => (o.kind === "fence" && o.name.startsWith(GATE_PREFIX) ? { ...o, name: gateName("surgulu", false), w: 3.8, h: 1.8 } : o)) };
  return full;
}

const PICK: [number, string, number][] = [
  [2, "Dikdörtgen · bitişik garajlı", 0.6],
  [6, "Kare · iç merdivenli · garajlı", 0.6],
  [11, "L planlı · kış bahçeli", 0.9],
];
export const MODERN = PICK.map(([rev, desc, cant], i) => ({
  key: `modern${i + 1}`,
  name: `MODERN ${i + 1}`,
  desc: `${desc} · krem sıva + üst kat ahşap · çıkma üst kat · cam balkon · lama çit · bizim arsa`,
  ask: "triangle" as const,
  make: (o?: { tri?: boolean }) => modernize(REVIZE[rev - 1].make(o) as FullData, { cantilever: cant }),
}));
