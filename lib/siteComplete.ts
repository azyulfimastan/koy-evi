/* "Bitmiş ev" arsası: çit, yaya kapısı, garaj + dıştan elektrikli sürgülü araç kapısı, hobi yeri,
   araç yolu, yürüme yolu, ağaç sırası, bahçe alanları ve ışıklar. Hazır tasarım 121 kullanır. */
import type { EnvObj, FullData, Pt } from "./types";
import { GATE_PREFIX, YAYA, gateName, perimeterFence, type FenceKey, type GateKey, type GatePt } from "./land";
import { HOBI, carsInGarage, customGarageObj, garageObjs, garageSize, hobiObj, isCustomGarage, isGarage, isHobi, type GarageKind, type GarageRoof } from "./outb";
import { inside } from "./ourPlot";
import { siteEntrance, siteLandscape } from "./solar";

type R = { x0: number; y0: number; x1: number; y1: number };
const hit = (a: R, b: R) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const grow = (r: R, m: number): R => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });

export function completeSite(full: FullData, newId: () => string, rupca: boolean): { warnings: string[] } {
  const warnings: string[] = [];
  const pl = full.plot.points;
  const pts = full.floors.flatMap((f) => f.walls.flatMap((w) => [w.a, w.b]));
  const hb: R = { x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) };
  // eski basit çit gider, yerine arsa çiti gelir
  full.env.objs = full.env.objs.filter((o) => !(o.kind === "fence" && o.name === "Çit"));

  const gs = garageSize("g1");
  const minX = Math.min(...pl.map((q) => q.x)), maxX = Math.max(...pl.map((q) => q.x)), maxY = Math.max(...pl.map((q) => q.y));
  let rot = 0, veh: Pt, ped: Pt, gx: number, gy: number;
  if (rupca) {
    // yol batı/güneybatı kenarında (E→D kenarı); kapı ve garaj ona yakın
    rot = 52.6;
    veh = { x: 3.0, y: 38.5 };
    gx = 6; gy = 33.5;
    const a = pl[3], r = (rot * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
    const t0 = (veh.x - a.x) * ux + (veh.y - a.y) * uy;
    ped = { x: a.x + ux * (t0 + 7.5), y: a.y + uy * (t0 + 7.5) };
  } else {
    // yol güneyde; garaj evin daha geniş boşluklu yanında, kapısı yola bakar
    const west = hb.x0 - minX >= maxX - hb.x1;
    gx = west ? minX + 1.8 + gs.w / 2 : maxX - 1.8 - gs.w / 2;
    gy = maxY - 3.5 - gs.d / 2;
    veh = { x: gx, y: maxY };
    const door = entranceDoorX(full) ?? (hb.x0 + hb.x1) / 2;
    let px = door;
    if (Math.abs(px - gx) < 3.4) px = gx + (west ? 1 : -1) * 3.4;
    ped = { x: px, y: maxY };
    if (west ? hb.x0 - minX < gs.w + 3.3 : maxX - hb.x1 < gs.w + 3.3) warnings.push("Garaj ev ile arsa sınırı arasına dar sığdı.");
  }

  // araç kapısı (dıştan elektrikli sürgülü) en başta: düzenleyicide "arsa kapısı" bunu bulur
  full.env.objs.push({ id: newId(), kind: "fence", name: gateName("surgulu", false), x: veh.x, y: veh.y, rot, w: 3.8, d: 0.25, h: 1.8, color: "#6b4a2b" });
  // garaj + araba + kapıdan garaj önüne araç yolu
  full.env.objs.push(...garageObjs("g1", gx, gy, true, newId));
  const p1 = { x: gx, y: gy + gs.d / 2 + 0.3 };
  const L = Math.hypot(p1.x - veh.x, p1.y - veh.y);
  full.env.objs.push({ id: newId(), kind: "ground", name: "Asfalt · Araç girişi", x: (veh.x + p1.x) / 2, y: (veh.y + p1.y) / 2, rot: (Math.atan2(p1.y - veh.y, p1.x - veh.x) * 180) / Math.PI, w: L + 1.6, d: 3.4, h: 0.04, color: "#4f5054" });

  const garR: R = { x0: gx - gs.w / 2, x1: gx + gs.w / 2, y0: gy - gs.d / 2, y1: gy + gs.d / 2 };
  // garajın ve araç yolunun üstüne düşen bahçe ağaç/çalıları kalksın
  const clear = grow(garR, 2.2);
  const nearDrive = (o: EnvObj) => {
    const dx = p1.x - veh.x, dy = p1.y - veh.y, t = Math.max(0, Math.min(1, ((o.x - veh.x) * dx + (o.y - veh.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(o.x - (veh.x + dx * t), o.y - (veh.y + dy * t)) < 3;
  };
  full.env.objs = full.env.objs.filter((o) => !((o.kind === "tree" || o.kind === "pine" || o.kind === "bush") && ((o.x > clear.x0 && o.x < clear.x1 && o.y > clear.y0 && o.y < clear.y1) || nearDrive(o))));

  // hobi yeri: evden, garajdan ve ağaçlardan uzakta, kapıdan en uzak boş yer
  const busy: R[] = [grow(hb, 3), grow(garR, 2.2)];
  const others: EnvObj[] = full.env.objs.filter((o) => o.kind === "tree" || o.kind === "pine" || o.kind === "bush" || o.kind === "building" || o.kind === "ground");
  const xs = pl.map((q) => q.x), ys = pl.map((q) => q.y);
  let best: { x: number; y: number; s: number } | null = null;
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) for (let x = minX; x <= maxX; x += 1) {
    const r: R = { x0: x - HOBI.w / 2, x1: x + HOBI.w / 2, y0: y - HOBI.d / 2, y1: y + HOBI.d / 2 };
    if (![[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].every(([cx, cy]) => inside({ x: cx + (cx < x ? -1.5 : 1.5), y: cy + (cy < y ? -1.5 : 1.5) }, pl))) continue;
    if (busy.some((b) => hit(r, b))) continue;
    if (others.some((o) => Math.abs(o.x - x) < (o.w + HOBI.w) / 2 + 0.8 && Math.abs(o.y - y) < (o.d + HOBI.d) / 2 + 0.8)) continue;
    const sc = Math.hypot(x - veh.x, y - veh.y);
    if (!best || sc > best.s) best = { x, y, s: sc };
  }
  if (best) full.env.objs.push(hobiObj(best.x, best.y, newId()));
  else warnings.push("Hobi yeri için boş yer bulunamadı.");

  // yaya kapısı + ev kapısına yürüme yolu
  full.env.objs.push(...siteEntrance(full, newId, { gate: ped, rot, w: 1.4, name: `${GATE_PREFIX} · ${YAYA}` }));
  // çit (iki kapı boşluklu), ağaç sırası, bahçe alanları, ışıklar
  const gates: GatePt[] = [{ ...veh, w: 3.8 }, { ...ped, w: 1.4 }];
  siteLandscape(full, newId, gates, { fence: "lama", trees: rupca ? "mese" : "meyve", keepLat: !rupca });
  return { warnings };
}

function entranceDoorX(full: FullData): number | null {
  const fl = full.floors[0];
  const door = fl.openings.find((o) => o.kind === "door" && Math.abs(o.w - 1.0) < 0.01 && Math.abs(o.h - 2.2) < 0.01);
  const wl = door && fl.walls.find((q) => q.id === door.wall);
  if (!door || !wl) return null;
  const L = Math.hypot(wl.b.x - wl.a.x, wl.b.y - wl.a.y);
  return wl.a.x + ((wl.b.x - wl.a.x) / L) * door.pos;
}


/* ---------- Sihirbaz 6. adım: çit, garaj, hobi yeri (seçilebilir model, çatı, renk, yer) ---------- */
export type SiteSpec = {
  /** kullanıcı 6. adıma dokundu mu? Hayırsa plan olduğu gibi kalır (hazır tasarımlar bozulmaz) */
  touched: boolean;
  fence: FenceKey | "yok";
  gate: GateKey | "yok";
  garage: { on: boolean; kind: GarageKind | "ozel"; roof: GarageRoof; color: string; cars: boolean; w: number; d: number; h: number; x?: number; y?: number; rot?: number };
  hobi: { on: boolean; roof: GarageRoof; color: string; w: number; d: number; x?: number; y?: number; rot?: number };
};
export const SITE0: SiteSpec = {
  touched: false, fence: "lama", gate: "surgulu",
  garage: { on: false, kind: "g1", roof: "besik", color: "same", cars: true, w: 4, d: 7, h: 2.8 },
  hobi: { on: false, roof: "besik", color: "same", w: 6, d: 8 },
};
/** "same" = evin dış sıva rengi; yoksa seçilen renk */
export const SITE_COLORS: [string, string][] = [["same", "Ev ile aynı"], ["#efe6d2", "Krem"], ["#d4d0c8", "Açık gri"], ["#b9c7a8", "Fıstık yeşili"], ["#d3b896", "Toprak"], ["#a9bccb", "Gri mavi"], ["#6e6a64", "Antrasit"]];

export type Placed = { garage?: { x: number; y: number }; hobi?: { x: number; y: number } };
export function applySite(full: FullData, site: SiteSpec, newId: () => string, rupca: boolean): { warnings: string[]; placed?: Placed } {
  const warnings: string[] = [];
  const pl = full.plot.points;
  const pts = full.floors.flatMap((f) => f.walls.flatMap((w) => [w.a, w.b]));
  if (!pl.length || !pts.length) return { warnings };
  const hb: R = { x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) };
  const col = (c: string) => (c === "same" ? full.fin.extColor || "#e4ded2" : c);
  // eskileri temizle: çit, kapılar, garaj + arabalar, hobi yeri, araç yolu, yürüme yolu
  const old = full.env.objs;
  const gone = new Set<string>();
  for (const o of old) {
    if (o.kind === "fence" || isGarage(o) || isCustomGarage(o) || isHobi(o)) gone.add(o.id);
    if (isGarage(o) || isCustomGarage(o)) carsInGarage(o, old).forEach((c) => gone.add(c.id));
    if (o.kind === "ground" && /Asfalt · Araç girişi|Yürüme yolu/.test(o.name)) gone.add(o.id);
  }
  full.env.objs = old.filter((o) => !gone.has(o.id));

  const minX = Math.min(...pl.map((q) => q.x)), maxX = Math.max(...pl.map((q) => q.x)), maxY = Math.max(...pl.map((q) => q.y));
  const g = site.garage;
  const gs = g.on ? (g.kind === "ozel" ? { w: g.w, d: g.d } : garageSize(g.kind)) : { w: 3.6, d: 6.5 };
  let rot = 0, veh: Pt, ped: Pt, gx: number, gy: number;
  if (rupca) {
    rot = 52.6; veh = { x: 3.0, y: 38.5 }; gx = 6; gy = 33.5;
    const a = pl[3], r = (rot * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
    const t0 = (veh.x - a.x) * ux + (veh.y - a.y) * uy;
    ped = { x: a.x + ux * (t0 + 7.5), y: a.y + uy * (t0 + 7.5) };
  } else {
    const west = hb.x0 - minX >= maxX - hb.x1;
    gx = west ? minX + 1.8 + gs.w / 2 : maxX - 1.8 - gs.w / 2;
    gy = maxY - 3.5 - gs.d / 2;
    veh = { x: gx, y: maxY };
    const door = entranceDoorX(full) ?? (hb.x0 + hb.x1) / 2;
    let px = door;
    if (Math.abs(px - gx) < 3.4) px = gx + (west ? 1 : -1) * 3.4;
    ped = { x: px, y: maxY };
  }
  if (g.on && g.x !== undefined && g.y !== undefined) { gx = g.x; gy = g.y; if (!rupca) veh = { x: gx, y: maxY }; }
  const quarter = Math.abs((g.rot ?? 0) % 180) === 90;
  const gW = quarter ? gs.d : gs.w, gD = quarter ? gs.w : gs.d;
  const garR: R = { x0: gx - gW / 2, x1: gx + gW / 2, y0: gy - gD / 2, y1: gy + gD / 2 };

  const gates: GatePt[] = [];
  if (site.gate !== "yok" && site.fence !== "yok") {
    full.env.objs.push({ id: newId(), kind: "fence", name: gateName(site.gate, false), x: veh.x, y: veh.y, rot, w: site.gate === "normal" ? 3.6 : 3.8, d: 0.25, h: site.gate === "normal" ? 1.6 : 1.8, color: "#6b4a2b" });
    gates.push({ ...veh, w: site.gate === "normal" ? 3.6 : 3.8 });
  }
  if (g.on) {
    const color = col(g.color);
    if (g.kind === "ozel") full.env.objs.push({ ...customGarageObj(gx, gy, g.rot ?? 0, g.w, g.d, g.h, g.roof, newId()), color });
    else full.env.objs.push(...garageObjs(g.kind, gx, gy, g.cars, newId, { roof: g.roof, color, rot: g.rot }));
    const gr = ((g.rot ?? 0) * Math.PI) / 180, door = gs.d / 2 + 0.3; // garaj kapısı döndükçe yol da döner
    const p1 = { x: gx - Math.sin(gr) * door, y: gy + Math.cos(gr) * door };
    const L = Math.hypot(p1.x - veh.x, p1.y - veh.y);
    if (L > 1) full.env.objs.push({ id: newId(), kind: "ground", name: "Asfalt · Araç girişi", x: (veh.x + p1.x) / 2, y: (veh.y + p1.y) / 2, rot: (Math.atan2(p1.y - veh.y, p1.x - veh.x) * 180) / Math.PI, w: L + 1.6, d: 3.4, h: 0.03, color: "#4a4d52" });
    const clear = grow(garR, 2.2);
    full.env.objs = full.env.objs.filter((o) => !((o.kind === "tree" || o.kind === "pine" || o.kind === "bush") && o.x > clear.x0 && o.x < clear.x1 && o.y > clear.y0 && o.y < clear.y1));
  }
  const h = site.hobi;
  let placedH: { x: number; y: number } | undefined;
  if (h.on) {
    let at: { x: number; y: number } | null = h.x !== undefined && h.y !== undefined ? { x: h.x, y: h.y } : null;
    if (!at) {
      const busy: R[] = [grow(hb, 3), ...(g.on ? [grow(garR, 2.2)] : [])];
      const others = full.env.objs.filter((o) => o.kind === "tree" || o.kind === "pine" || o.kind === "bush" || o.kind === "building" || o.kind === "ground");
      const ys = pl.map((q) => q.y);
      let best: { x: number; y: number; s: number } | null = null;
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) for (let x = minX; x <= maxX; x += 1) {
        const r: R = { x0: x - h.w / 2, x1: x + h.w / 2, y0: y - h.d / 2, y1: y + h.d / 2 };
        if (![[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].every(([cx, cy]) => inside({ x: cx + (cx < x ? -1.5 : 1.5), y: cy + (cy < y ? -1.5 : 1.5) }, pl))) continue;
        if (busy.some((b) => hit(r, b))) continue;
        if (others.some((o) => o.kind !== "ground" && Math.abs(o.x - x) < (o.w + h.w) / 2 + 0.8 && Math.abs(o.y - y) < (o.d + h.d) / 2 + 0.8)) continue;
        const sc = Math.hypot(x - veh.x, y - veh.y);
        if (!best || sc > best.s) best = { x, y, s: sc };
      }
      if (best) at = best; else { warnings.push("Hobi yeri için boş yer bulunamadı; haritada yerini sen seç."); at = { x: (hb.x0 + hb.x1) / 2, y: hb.y0 - h.d }; }
    }
    placedH = at;
    full.env.objs.push(hobiObj(at.x, at.y, newId(), { roof: h.roof, color: col(h.color), w: h.w, d: h.d, rot: h.rot }));
  }
  // yaya kapısı + yürüme yolu, sonra çit (kapı boşluklu)
  if (site.fence !== "yok") {
    full.env.objs.push(...siteEntrance(full, newId, { gate: ped, rot, w: 1.4, name: `${GATE_PREFIX} · ${YAYA}` }));
    gates.push({ ...ped, w: 1.4 });
    full.env.objs.push(...perimeterFence(pl, site.fence, newId, gates));
  }
  return { warnings, placed: { garage: g.on ? { x: gx, y: gy } : undefined, hobi: placedH } };
}

/** evi (tüm katlar) merkezi etrafında hrot° döndür, sonra (hx,hy) kadar taşı; duvara bağlı kapı/pencere/balkon/sundurma kendiliğinden gelir */
export function moveHouse(full: FullData, hx: number, hy: number, hrot: number) {
  if (!hx && !hy && !hrot) return;
  const pts = full.floors.flatMap((f) => f.walls.flatMap((w) => [w.a, w.b]));
  if (!pts.length) return;
  const cx = (Math.min(...pts.map((q) => q.x)) + Math.max(...pts.map((q) => q.x))) / 2;
  const cy = (Math.min(...pts.map((q) => q.y)) + Math.max(...pts.map((q) => q.y))) / 2;
  const a = (hrot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const T = (q: Pt): Pt => ({ x: cx + hx + cs * (q.x - cx) - sn * (q.y - cy), y: cy + hy + sn * (q.x - cx) + cs * (q.y - cy) });
  const rr = (r: number) => (((r + hrot) % 360) + 360) % 360;
  for (const fl of full.floors) {
    for (const w of fl.walls) { w.a = T(w.a); w.b = T(w.b); }
    for (const r of fl.rooms) r.seed = T(r.seed);
    for (const st of fl.stairs) { const q = T(st); st.x = q.x; st.y = q.y; st.rot = rr(st.rot); }
    for (const it of fl.items) { const q = T(it); it.x = q.x; it.y = q.y; it.rot = rr(it.rot); }
    for (const c of fl.cols ?? []) { const q = T(c); c.x = q.x; c.y = q.y; }
  }
}

/** ev taşındı/döndü: arsa yaya kapısından yeni ev girişine kaldırım taşı yolunu yeniden çiz (kapının kendisi yerinde kalır) */
export function rewalkPath(full: FullData, newId: () => string) {
  const gate = full.env.objs.find((o) => o.kind === "fence" && o.name.startsWith(GATE_PREFIX) && o.name.includes(YAYA));
  if (!gate) return;
  full.env.objs = full.env.objs.filter((o) => o.name !== "Kaldırım taşı · Yürüme yolu");
  full.env.objs.push(...siteEntrance(full, newId, { gate: { x: gate.x, y: gate.y }, rot: gate.rot, w: gate.w, name: gate.name, onlyPath: true }));
}
