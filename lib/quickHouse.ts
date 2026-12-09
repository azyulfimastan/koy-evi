import { makeRevize, type Shape, type Struct } from "./exampleHouses";
import { styleHouse, type StyleOpts } from "./modernHouses";
import { defaultBuild, type FullData } from "./types";
import { entranceDoor } from "./solar";
import { isGate } from "./land";
import { defaultPorch } from "./balcony";

/** Hızlı ev: birkaç seçimle bizim arsaya yerleşik, eşyalı, hazır ev */
export type QuickOpts = StyleOpts & {
  shape: Shape;
  stairs: "in" | "out";
  struct: Struct | "ayrigaraj";
  tri: boolean;
  plan: "tekev" | "daire";
  /** ev yerden yüksekliği (m) */
  plinth: number;
  /** girişte sütunlu veranda */
  porch: boolean;
  beds: number;
};

export const QUICK_DEFAULT: QuickOpts = {
  shape: "rect", stairs: "in", struct: "sundurma", tri: false, plan: "tekev", beds: 3, plinth: 0, porch: false,
  look: "ustahsap", cantilever: 0.6, roof: "hip", rail: "glass", fence: "lama", gate: "surgulu", windows: "modern", furnish: false,
};

export function quickHouse(o: QuickOpts): FullData {
  const detached = o.struct === "ayrigaraj";
  const struct: Struct = o.struct === "ayrigaraj" ? "sundurma" : o.struct;
  // L planda yan yapı kanatta; ayrı garajda gövdeye sundurma eklenir
  const full = makeRevize({ shape: o.shape, stairs: o.plan === "daire" ? o.stairs : "in", struct, detached, plan: o.plan, beds: o.beds } as Parameters<typeof makeRevize>[0], o.tri) as FullData;
  if (o.plinth > 0) full.build = { ...(full.build ?? defaultBuild()), plinth: o.plinth, plinthTex: "stone" };
  if (o.porch) addPorch(full);
  return styleHouse(full, { ...o, cantilever: o.look === "ustahsap" || o.look === "koyu" || o.look === "modern" ? o.cantilever : 0 });
}

/** seçimlerden kısa ad önerisi */
export function quickName(o: QuickOpts) {
  const sh = { rect: "Dikdörtgen", square: "Kare", L: "L" }[o.shape];
  const st = { sundurma: "sundurmalı", garaj: "garajlı", kisbahcesi: "kış bahçeli", caybahcesi: "çay bahçeli", ayrigaraj: "ayrı garajlı" }[o.struct];
  return o.plan === "daire" ? `${sh} ${st} · 2 daire` : `${sh} ${st} · ${o.beds}+1`;
}

function segHit(p1: { x: number; y: number }, p2: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const d = (p2.x - p1.x) * (b.y - a.y) - (p2.y - p1.y) * (b.x - a.x);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((a.x - p1.x) * (b.y - a.y) - (a.y - p1.y) * (b.x - a.x)) / d;
  const u = ((a.x - p1.x) * (p2.y - p1.y) - (a.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 0.01 && t <= 1 && u >= 0 && u <= 1;
}

/** Giriş tarafındaki dış duvara sütunlu veranda ekler (yerinde değiştirir) */
export function addPorch(full: FullData) {
    const fl = full.floors[0];
    const pts = fl.walls.flatMap((w) => [w.a, w.b]);
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    // giriş yönü: arsa kapısı (yoksa giriş kapısı) tarafındaki en uzun dış duvar
    const gate = full.env.objs.find(isGate);
    const d = entranceDoor(full);
    const tgt = gate ? { x: gate.x, y: gate.y } : d ? { x: d.x + d.nx * 5, y: d.y + d.ny * 5 } : { x: cx - 10, y: cy };
    const tx = tgt.x - cx, ty = tgt.y - cy, tn = Math.hypot(tx, ty) || 1;
    let best: { w: (typeof fl.walls)[number]; score: number; n: { x: number; y: number } } | null = null;
    for (const w of fl.walls) {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L < 3.5) continue;
      const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
      let n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L };
      if (n.x * (m.x - cx) + n.y * (m.y - cy) < 0) n = { x: -n.x, y: -n.y };
      // dış duvar mı: normal yönünde başka duvar yok
      const out = !fl.walls.some((q) => q !== w && segHit(m, { x: m.x + n.x * 30, y: m.y + n.y * 30 }, q.a, q.b));
      if (!out) continue;
      const hasDoor = fl.openings.some((q) => q.wall === w.id && q.kind === "door");
      const score = ((n.x * tx + n.y * ty) / tn) * 10 + L * 0.3 + (hasDoor ? 6 : 0); // kapılı dış duvar tercih edilir
      if (!best || score > best.score) best = { w, score, n };
    }
    if (best) {
      const w = best.w, L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
      const side = best.n.x * -uy + best.n.y * ux >= 0 ? 1 : -1;
      const df = defaultPorch();
      const pw = Math.min(df.w, L - 0.2);
      // verandanın altında tek giriş kapısı olsun: fazlası kaldırılır, hiç yoksa ortaya eklenir
      const doors = fl.openings.filter((q) => q.wall === w.id && q.kind === "door");
      let door = doors.sort((p, q) => Math.abs(p.pos - L / 2) - Math.abs(q.pos - L / 2))[0];
      if (doors.length > 1) fl.openings = fl.openings.filter((q) => !(q.wall === w.id && q.kind === "door" && q !== door));
      if (!door) {
        door = { id: "op" + Math.random().toString(36).slice(2, 8), wall: w.id, pos: L / 2, w: 1, h: 2.2, sill: 0, kind: "door", shape: "rect", flip: false, hinge: false, style: "steel" };
        fl.openings = [...fl.openings.filter((q) => !(q.wall === w.id && Math.abs(q.pos - L / 2) < 1.2)), door]; // ortadaki pencere varsa yerini kapıya bırakır
      }
      const at = door.pos;
      fl.porches = [{ id: "porch" + Math.random().toString(36).slice(2, 8), wall: w.id, pos: Math.max(pw / 2, Math.min(L - pw / 2, at)), side: side as 1 | -1, ...df, w: pw }];
    }
  }
