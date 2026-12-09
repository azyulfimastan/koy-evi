import { ZONES, type FenceKey, type GatePt, type TreeKey, fenceTrees, outdoorLights, perimeterFence, zoneObj } from "./land";
/* Güneş yönüne göre pencere uyarlaması + arsa girişi (kapı, araç yolu, yürüme yolu).
   Cephe sınıfı gerçek pusula yönüne göre (kuzey üstte, y aşağı): G büyük, D orta, B küçük, K küçük.
   Ölçüler enlem ~43° için pratik oranlardır; kesin mimari hesap değildir. */
import type { EnvObj, FullData, Opening, Wall } from "./types";

type Dir = "S" | "E" | "W" | "N";
const SIZE: Record<Dir, { w: number; h: number; sill: number }> = {
  S: { w: 1.8, h: 1.5, sill: 0.8 }, // güney: büyük (kış güneşi içeri; saçak/veranda yazı keser)
  E: { w: 1.3, h: 1.3, sill: 0.9 }, // doğu: orta, sabah güneşi
  W: { w: 0.9, h: 1.0, sill: 1.1 }, // batı: küçük, akşam sıcağı
  N: { w: 0.9, h: 0.9, sill: 1.1 }, // kuzey: küçük, soğuk rüzgâr
};
export const dirOf = (nx: number, ny: number): Dir => {
  const az = ((Math.atan2(nx, -ny) * 180) / Math.PI + 360) % 360; // 0 = kuzey, 90 = doğu
  return az >= 135 && az < 225 ? "S" : az >= 45 && az < 135 ? "E" : az >= 225 && az < 315 ? "W" : "N";
};
const len = (w: Wall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);

export function solarFit(full: FullData): FullData {
  for (const fl of full.floors) {
    if (!fl.walls.length) continue;
    const pts = fl.walls.flatMap((w) => [w.a, w.b]);
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    for (const o of fl.openings) {
      if (o.kind !== "window") continue;
      if (o.h <= 0.65 || o.sill >= 1.4 || o.sill < 0.5 || o.w >= 1.9) continue; // ıslak hacim ve kış bahçesi camlarına dokunma
      const wl = fl.walls.find((q) => q.id === o.wall);
      if (!wl) continue;
      const L = len(wl), ux = (wl.b.x - wl.a.x) / L, uy = (wl.b.y - wl.a.y) / L;
      const mx = wl.a.x + ux * o.pos, my = wl.a.y + uy * o.pos;
      let nx = -uy, ny = ux;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      const t = SIZE[dirOf(nx, ny)];
      const others = [...fl.openings.filter((q) => q.id !== o.id && q.wall === o.wall).map((q) => ({ pos: q.pos, w: q.w })), ...(fl.balconies ?? []).filter((b) => b.wall === o.wall).map((b) => ({ pos: b.pos, w: b.w }))];
      let w = Math.min(t.w, L - 0.4);
      while (w > o.w && others.some((q) => Math.abs(q.pos - o.pos) < (q.w + w) / 2 + 0.15)) w -= 0.1;
      if (w < 0.5) continue;
      const room = Math.min(o.pos - 0.1, L - o.pos - 0.1) * 2;
      o.w = Math.round(Math.min(w, room) * 10) / 10;
      o.h = t.h;
      o.sill = t.sill;
    }
  }
  return full;
}

/** Evin giriş kapısı (zemin kat, 1,0 × 2,2 m) dünya konumu ve dışa bakan yön; yoksa null */
export function entranceDoor(full: FullData): { x: number; y: number; nx: number; ny: number; wall: string } | null {
  const fl = full.floors[0];
  const door: Opening | undefined = fl.openings.find((o) => o.kind === "door" && Math.abs(o.w - 1.0) < 0.01 && Math.abs(o.h - 2.2) < 0.01);
  if (!door) return null;
  const wl = fl.walls.find((q) => q.id === door.wall)!;
  const L = len(wl), ux = (wl.b.x - wl.a.x) / L, uy = (wl.b.y - wl.a.y) / L;
  const pts = fl.walls.flatMap((w) => [w.a, w.b]);
  const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
  const x = wl.a.x + ux * door.pos, y = wl.a.y + uy * door.pos;
  let nx = -uy, ny = ux;
  if (nx * (x - cx) + ny * (y - cy) < 0) { nx = -nx; ny = -ny; }
  return { x, y, nx, ny, wall: wl.id };
}

/** Evin giriş kapısını çelik kapı yap (şablonlar için) */
export function steelEntrance(full: FullData) {
  const fl = full.floors[0];
  const door = fl?.openings.find((o) => o.kind === "door" && Math.abs(o.w - 1.0) < 0.01 && Math.abs(o.h - 2.2) < 0.01);
  if (door && !door.style) door.style = "steel";
}

/** Arsa girişi: batı yoldan kapı (çit boşluğu), araç yolu garaja, yürüme yolu ev giriş kapısına */
export function siteEntrance(full: FullData, newId: () => string, opt: { gate: { x: number; y: number }; garage?: { x: number; y: number; d: number }; rot?: number; w?: number; name?: string; /** true: kapı eklenmez, yalnız yürüme yolu çizilir */ onlyPath?: boolean }): EnvObj[] {
  const out: EnvObj[] = [];
  const g = opt.gate;
  const rot = opt.rot ?? 52.6; // sınır çizgisinin yönü (E→D kenarı)
  if (!opt.onlyPath) out.push({ id: newId(), kind: "fence", name: opt.name ?? "Arsa giriş kapısı", x: g.x, y: g.y, rot, w: opt.w ?? 3.6, d: 0.25, h: 1.6, color: "#6b4a2b" });
  if (opt.garage) {
    const gx = opt.garage.x, gy = opt.garage.y + opt.garage.d / 2 + 1.8;
    out.push({ id: newId(), kind: "ground", name: "Asfalt · Araç girişi", x: (gx + g.x - 1.5) / 2, y: (gy + g.y) / 2, rot: (Math.atan2(gy - g.y, gx - g.x) * 180) / Math.PI, w: Math.hypot(gx - g.x, gy - g.y) + 3, d: 3.2, h: 0.04, color: "#4f5054" });
  }
  let dr = entranceDoor(full);
  if (!dr) {
    // sundurmalı evlerde giriş kapısı yok: kapıya en yakın dış duvar parçasının ortası (giriş sundurmadan)
    const fl = full.floors[0];
    const pts = fl.walls.flatMap((w) => [w.a, w.b]);
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    let best: { x: number; y: number; nx: number; ny: number; wall: string; d: number } | null = null;
    for (const w of fl.walls) {
      const L = len(w);
      if (L < 2) continue;
      const mx = (w.a.x + w.b.x) / 2, my = (w.a.y + w.b.y) / 2;
      let nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      // dış duvar: dışına 0,6 m çıkınca başka duvarın yakınında değilse
      const ox = mx + nx * 0.6, oy = my + ny * 0.6;
      if (fl.walls.some((q) => q !== w && Math.hypot((q.a.x + q.b.x) / 2 - ox, (q.a.y + q.b.y) / 2 - oy) < 0.5)) continue;
      const d = Math.hypot(mx - g.x, my - g.y);
      if (!best || d < best.d) best = { x: mx, y: my, nx, ny, wall: w.id, d };
    }
    if (best) dr = best;
  }
  if (dr) {
    // yürüme yolu: kapıdan 1,4 m dışarı; ev gövdesinin içinden geçmesin diye gerekirse köşeden dolanır
    const fl = full.floors[0];
    const w0 = fl.walls[0], th = Math.atan2(w0.b.y - w0.a.y, w0.b.x - w0.a.x), c0 = Math.cos(-th), s0 = Math.sin(-th);
    const R = (p: { x: number; y: number }) => ({ x: p.x * c0 - p.y * s0, y: p.x * s0 + p.y * c0 });
    const U = (p: { x: number; y: number }) => ({ x: p.x * Math.cos(th) - p.y * Math.sin(th), y: p.x * Math.sin(th) + p.y * Math.cos(th) });
    const rp = fl.walls.flatMap((q) => [R(q.a), R(q.b)]);
    const m = 1.0;
    const x0 = Math.min(...rp.map((q) => q.x)) - m, x1 = Math.max(...rp.map((q) => q.x)) + m, y0 = Math.min(...rp.map((q) => q.y)) - m, y1 = Math.max(...rp.map((q) => q.y)) + m;
    // yol, ev duvarlarından birini keserse geçersiz (L şekilli evde bbox yerine gerçek duvarlar)
    const ccw = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
    const cross = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }) => ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
    const hit = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const A = U(a), B = U(b);
      return fl.walls.some((q) => cross(A, B, q.a, q.b));
    };
    const Q = { x: dr.x + dr.nx * 1.4, y: dr.y + dr.ny * 1.4 };
    const corners = [U({ x: x0 - 0.6, y: y0 - 0.6 }), U({ x: x1 + 0.6, y: y0 - 0.6 }), U({ x: x1 + 0.6, y: y1 + 0.6 }), U({ x: x0 - 0.6, y: y1 + 0.6 })];
    const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    const routes: { x: number; y: number }[][] = [[g, Q]];
    for (const c of corners) routes.push([g, c, Q]);
    for (const c of corners) for (const d2 of corners) if (c !== d2) routes.push([g, c, d2, Q]);
    const ok = routes.filter((r) => r.every((p, i) => i === 0 || !hit(R(r[i - 1]), R(p))));
    const best = (ok.length ? ok : routes).sort((a, b) => a.reduce((t, p, i) => t + (i ? dist(a[i - 1], p) : 0), 0) - b.reduce((t, p, i) => t + (i ? dist(b[i - 1], p) : 0), 0))[0];
    for (let i = 1; i < best.length; i++) {
      const a = best[i - 1], b = best[i], L = dist(a, b);
      out.push({ id: newId(), kind: "ground", name: "Kaldırım taşı · Yürüme yolu", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, w: L + 1.2, d: 1.2, h: 0.05, color: "#b7ae98" });
    }
  }
  return out;
}

/** hazır evlere varsayılan peyzaj: ahşap çit (kapı boşluklu), meşe sırası, bahçe alanları, dış ışıklar */
export function siteLandscape(full: FullData, newId: () => string, gate: GatePt | GatePt[], opt?: { fence?: FenceKey; trees?: TreeKey; keepLat?: boolean }) {
  const pl = full.plot.points;
  if (!opt?.keepLat) full.env.sun.lat = 42.9;
  full.env.objs.push(...perimeterFence(pl, opt?.fence ?? "tahta", newId, gate));
  full.env.objs.push(...fenceTrees(pl, opt?.trees ?? "mese", newId, full.env.objs, gate));
  const pts = full.floors.flatMap((f) => f.walls.flatMap((w) => [w.a, w.b]));
  const hx0 = Math.min(...pts.map((q) => q.x)) - 2, hx1 = Math.max(...pts.map((q) => q.x)) + 2;
  const hy0 = Math.min(...pts.map((q) => q.y)) - 2, hy1 = Math.max(...pts.map((q) => q.y)) + 2;
  const hc = { x: (hx0 + hx1) / 2, y: (hy0 + hy1) / 2 };
  const inP = (p: { x: number; y: number }) => { let c = false; for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) { const a = pl[i], b = pl[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
  const xs = pl.map((q) => q.x), ys = pl.map((q) => q.y);
  for (const k of ["ekim", "domates", "salata"] as const) {
    const z = ZONES.find((q) => q.key === k)!;
    let best: { x: number; y: number; s: number } | null = null;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => inP({ x: x + (i * (z.w + 1)) / 2, y: y + (j * (z.d + 1)) / 2 }))) continue;
      if (x + z.w / 2 > hx0 - 1 && x - z.w / 2 < hx1 + 1 && y + z.d / 2 > hy0 - 1 && y - z.d / 2 < hy1 + 1) continue;
      if (full.env.objs.some((o) => o.kind !== "fence" && o.kind !== "lamp" && Math.abs(o.x - x) < (o.w + z.w) / 2 + 1 && Math.abs(o.y - y) < (o.d + z.d) / 2 + 1)) continue;
      const sc = Math.hypot(x - hc.x, y - hc.y);
      if (!best || sc < best.s) best = { x, y, s: sc };
    }
    if (best) full.env.objs.push(zoneObj(k, best.x, best.y, newId()));
  }
  full.env.objs.push(...outdoorLights(full, newId, entranceDoor(full)));
}
