import type { Floor, Opening, Room, Wall } from "./types";
import { rasterize, regionAt } from "./rooms";

/** Odanın iç (boş) dikdörtgeni ve ona ait duvarlar. Yalnızca dikdörtgen odalarda taşıma/ölçü değiştirme yapılır. */
export type RoomBox = { x0: number; y0: number; x1: number; y1: number; rect: boolean; owned: Set<string>; /** evin dönüş açısı (rad); kutu bu açıyla döndürülmüş yerel eksende */ th?: number };

const EPS = 0.012; // eksen doğrultusu toleransı (döndürülmüş evlerde mm yuvarlamaları için)

function roomBoxRaw(fl: Pick<Floor, "walls" | "rooms">, roomId: string): RoomBox | null {
  const rm = fl.rooms.find((r) => r.id === roomId);
  if (!rm) return null;
  const r = rasterize(fl.walls);
  const reg = regionAt(r, rm.seed);
  if (!reg || reg.open) return null;
  let i0 = reg.w, i1 = -1, j0 = reg.h, j1 = -1, cnt = 0;
  for (let j = 0; j < reg.h; j++) {
    for (let i = 0; i < reg.w; i++) {
      if (reg.mask[j * reg.w + i]) {
        cnt++;
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
      }
    }
  }
  if (cnt === 0) return null;
  const x0 = reg.x0 + i0 * reg.cell, x1 = reg.x0 + (i1 + 1) * reg.cell;
  const y0 = reg.y0 + j0 * reg.cell, y1 = reg.y0 + (j1 + 1) * reg.cell;
  const rect = cnt * reg.cell * reg.cell >= (x1 - x0) * (y1 - y0) * 0.97;
  const owned = new Set<string>();
  const inY = (w: Wall) => Math.min(w.a.y, w.b.y) >= y0 - w.t - 0.08 && Math.max(w.a.y, w.b.y) <= y1 + w.t + 0.08;
  const inX = (w: Wall) => Math.min(w.a.x, w.b.x) >= x0 - w.t - 0.08 && Math.max(w.a.x, w.b.x) <= x1 + w.t + 0.08;
  for (const w of fl.walls) {
    const tol = w.t / 2 + 0.06;
    if (Math.abs(w.a.x - w.b.x) < EPS) {
      if ((Math.abs(w.a.x - (x0 - w.t / 2)) < tol || Math.abs(w.a.x - (x1 + w.t / 2)) < tol) && inY(w)) owned.add(w.id);
    } else if (Math.abs(w.a.y - w.b.y) < EPS) {
      if ((Math.abs(w.a.y - (y0 - w.t / 2)) < tol || Math.abs(w.a.y - (y1 + w.t / 2)) < tol) && inX(w)) owned.add(w.id);
    }
  }
  return { x0, y0, x1, y1, rect, owned };
}

const rd = (v: number) => Math.round(v * 1000) / 1000;
/** oda işlemleri için gereken kat alanları (Floor ya da editörün PlanData'sı) */
type RF = Pick<Floor, "walls" | "rooms" | "items" | "stairs" | "openings">;

/** Odayı (duvarları, içindeki eşya/merdiveni, adı) dx, dy kadar kaydır. */
function moveRoomRaw<T extends RF>(fl: T, roomId: string, dx: number, dy: number): T {
  const b = roomBoxRaw(fl, roomId);
  if (!b || !b.rect) return fl;
  const inside = (x: number, y: number) => x >= b.x0 - 0.01 && x <= b.x1 + 0.01 && y >= b.y0 - 0.01 && y <= b.y1 + 0.01;
  return {
    ...fl,
    walls: fl.walls.map((w) => (b.owned.has(w.id) ? { ...w, a: { x: rd(w.a.x + dx), y: rd(w.a.y + dy) }, b: { x: rd(w.b.x + dx), y: rd(w.b.y + dy) } } : w)),
    rooms: fl.rooms.map((r) => (r.id === roomId ? { ...r, seed: { x: rd(r.seed.x + dx), y: rd(r.seed.y + dy) } } : r)),
    items: fl.items.map((it) => (inside(it.x, it.y) ? { ...it, x: rd(it.x + dx), y: rd(it.y + dy) } : it)),
    stairs: fl.stairs.map((st) => (inside(st.x, st.y) ? { ...st, x: rd(st.x + dx), y: rd(st.y + dy) } : st)),
  };
}

export type Side = "l" | "r" | "t" | "b";

/** Oda tek başına mı (duvarları başka hiçbir duvara değmiyor)? Öyleyse serbestçe taşınabilir. */
function standaloneRaw(fl: Pick<Floor, "walls" | "rooms">, roomId: string): boolean {
  const b = roomBoxRaw(fl, roomId);
  if (!b || !b.rect || b.owned.size < 4) return false;
  const own = fl.walls.filter((w) => b.owned.has(w.id));
  const close = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02;
  for (const w of fl.walls) {
    if (b.owned.has(w.id)) continue;
    for (const o of own) {
      if (close(w.a, o.a) || close(w.a, o.b) || close(w.b, o.a) || close(w.b, o.b)) return false;
      // T birleşimi: başka duvarın ucu bu odanın duvarının üstünde
      for (const p of [w.a, w.b]) if (onSeg(p, o)) return false;
    }
  }
  return true;
}
function onSeg(p: { x: number; y: number }, w: Wall) {
  const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy;
  if (L2 < 1e-9) return false;
  const t = ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / L2;
  if (t < -0.001 || t > 1.001) return false;
  return Math.hypot(w.a.x + dx * t - p.x, w.a.y + dy * t - p.y) < w.t / 2 + 0.02;
}

/**
 * Odanın bir kenar duvar çizgisini delta kadar kaydır (komşu odalar da buna göre büyür/küçülür).
 * Aynı doğrultudaki bağlı duvarlar birlikte kayar, bu çizgiye uçla bağlanan duvarlar uzar/kısalır.
 * delta: x ya da y yönünde (+ sağ/aşağı).
 */
function moveEdgeRaw<T extends RF>(fl: T, roomId: string, side: Side, delta: number): T {
  const b = roomBoxRaw(fl, roomId);
  if (!b || !b.rect || Math.abs(delta) < 1e-4) return fl;
  const vert = side === "l" || side === "r";
  const lineOf = (w: Wall) => (side === "l" ? b.x0 - w.t / 2 : side === "r" ? b.x1 + w.t / 2 : side === "t" ? b.y0 - w.t / 2 : b.y1 + w.t / 2);
  const along = (p: { x: number; y: number }) => (vert ? p.y : p.x);
  const across = (p: { x: number; y: number }) => (vert ? p.x : p.y);
  const isLine = (w: Wall) => (vert ? Math.abs(w.a.x - w.b.x) < EPS : Math.abs(w.a.y - w.b.y) < EPS);
  const lo = vert ? b.y0 : b.x0, hi = vert ? b.y1 : b.x1;
  // başlangıç: odanın bu kenarındaki duvarlar
  let X = NaN;
  const M = new Set<string>();
  for (const w of fl.walls) {
    if (!isLine(w)) continue;
    if (Math.abs(across(w.a) - lineOf(w)) > w.t / 2 + 0.06) continue;
    const a = Math.min(along(w.a), along(w.b)), c = Math.max(along(w.a), along(w.b));
    if (Math.min(c, hi) - Math.max(a, lo) > 0.05) { M.add(w.id); X = across(w.a); }
  }
  if (!M.size) return fl;
  // aynı doğrultudaki, uç uca bağlı duvarları da ekle
  for (let grow = true; grow; ) {
    grow = false;
    for (const w of fl.walls) {
      if (M.has(w.id) || !isLine(w) || Math.abs(across(w.a) - X) > 0.02) continue;
      const touch = fl.walls.some((m) => M.has(m.id) && [m.a, m.b].some((p) => [w.a, w.b].some((q) => Math.abs(along(p) - along(q)) < 0.02)));
      if (touch) { M.add(w.id); grow = true; }
    }
  }
  let mn = Infinity, mx = -Infinity;
  for (const w of fl.walls) if (M.has(w.id)) { mn = Math.min(mn, along(w.a), along(w.b)); mx = Math.max(mx, along(w.a), along(w.b)); }
  const sh = (p: { x: number; y: number }) => (vert ? { x: rd(p.x + delta), y: p.y } : { x: p.x, y: rd(p.y + delta) });
  const hits = (p: { x: number; y: number }) => Math.abs(across(p) - X) < 0.04 && along(p) >= mn - 0.02 && along(p) <= mx + 0.02;
  const posShift = new Map<string, number>();
  const walls = fl.walls.map((w) => {
    if (M.has(w.id)) return { ...w, a: sh(w.a), b: sh(w.b) };
    const ha = hits(w.a), hb = hits(w.b);
    if (!ha && !hb) return w;
    const nw = { ...w, a: ha ? sh(w.a) : w.a, b: hb ? sh(w.b) : w.b };
    if (ha && !hb) posShift.set(w.id, Math.hypot(nw.b.x - nw.a.x, nw.b.y - nw.a.y) - Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y));
    return nw;
  });
  // a ucu kayan duvarlarda kapı/pencere dünyada yerinde kalsın
  const openings = fl.openings.map((o: Opening) => (posShift.has(o.wall) ? { ...o, pos: rd(Math.max(0.1, o.pos + posShift.get(o.wall)!)) } : o));
  // şerit içinde kalan ad noktalarını kaydır, seçili odanın ad noktası ortada kalsın
  const s0 = Math.min(X, X + delta), s1 = Math.max(X, X + delta);
  const rooms = fl.rooms.map((r: Room) => {
    if (r.id === roomId) return r;
    const v = across(r.seed);
    if (v >= s0 - 0.15 && v <= s1 + 0.15 && along(r.seed) >= mn && along(r.seed) <= mx) return { ...r, seed: sh(r.seed) };
    return r;
  });
  const out = { ...fl, walls, openings, rooms } as T;
  return recenter(out, roomId, b);
}
function recenter<T extends RF>(fl: T, roomId: string, hint: RoomBox): T {
  const r = fl.rooms.find((q) => q.id === roomId);
  if (!r) return fl;
  // eski merkezden bul (ad noktası duvara denk gelirse diye)
  const tryAt = [r.seed, { x: (hint.x0 + hint.x1) / 2, y: (hint.y0 + hint.y1) / 2 }];
  for (const p of tryAt) {
    const nb = roomBoxRaw({ walls: fl.walls, rooms: [{ ...r, seed: p }] }, roomId);
    if (nb) return { ...fl, rooms: fl.rooms.map((q) => (q.id === roomId ? { ...q, seed: { x: rd((nb.x0 + nb.x1) / 2), y: rd((nb.y0 + nb.y1) / 2) } } : q)) };
  }
  return fl;
}

/** Odanın iç ölçüsünü (en = x, boy = y) değiştir. ax / ay: hangi kenar sabit kalsın (varsayılan sol ve üst). */
function resizeRoomRaw<T extends RF>(fl: T, roomId: string, w: number, d: number, ax: "l" | "r" = "l", ay: "t" | "b" = "t"): T {
  const b = roomBoxRaw(fl, roomId);
  if (!b || !b.rect) return fl;
  const dW = Math.max(0.8, w) - (b.x1 - b.x0), dD = Math.max(0.8, d) - (b.y1 - b.y0);
  let f = fl;
  if (Math.abs(dW) > 1e-4) f = ax === "l" ? moveEdgeRaw(f, roomId, "r", dW) : moveEdgeRaw(f, roomId, "l", -dW);
  if (Math.abs(dD) > 1e-4) f = ay === "t" ? moveEdgeRaw(f, roomId, "b", dD) : moveEdgeRaw(f, roomId, "t", -dD);
  return f;
}

/** dir yönündeki bitişik oda (yer değiştirmek için) */
function neighborRoomRaw(fl: Pick<Floor, "walls" | "rooms">, roomId: string, dir: Side): string | null {
  const b = roomBoxRaw(fl, roomId);
  if (!b) return null;
  let best: string | null = null, bd = Infinity;
  for (const r of fl.rooms) {
    if (r.id === roomId) continue;
    const o = roomBoxRaw(fl, r.id);
    if (!o) continue;
    const ovY = Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0), ovX = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0);
    let gap = Infinity;
    if (dir === "r" && ovY > 0.3) gap = o.x0 - b.x1;
    if (dir === "l" && ovY > 0.3) gap = b.x0 - o.x1;
    if (dir === "b" && ovX > 0.3) gap = o.y0 - b.y1;
    if (dir === "t" && ovX > 0.3) gap = b.y0 - o.y1;
    if (gap > -0.05 && gap < 0.6 && gap < bd) { bd = gap; best = r.id; }
  }
  return best;
}

/** İki odanın yerini değiştir: adı, rengi, zemini ve eşyaları karşı odaya geçer (duvarlar yerinde kalır). */
function swapRoomsRaw<T extends RF>(fl: T, idA: string, idB: string): T {
  const a = roomBoxRaw(fl, idA), b = roomBoxRaw(fl, idB);
  if (!a || !b) return fl;
  const ca = { x: (a.x0 + a.x1) / 2, y: (a.y0 + a.y1) / 2 }, cb = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const inA = (x: number, y: number) => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1;
  const inB = (x: number, y: number) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
  const clamp = (v: number, l: number, h: number) => Math.min(h, Math.max(l, v));
  return {
    ...fl,
    rooms: fl.rooms.map((r) => (r.id === idA ? { ...r, seed: { x: rd(cb.x), y: rd(cb.y) } } : r.id === idB ? { ...r, seed: { x: rd(ca.x), y: rd(ca.y) } } : r)),
    items: fl.items.map((it) => {
      if (inA(it.x, it.y)) return { ...it, x: rd(clamp(it.x + cb.x - ca.x, b.x0 + 0.2, b.x1 - 0.2)), y: rd(clamp(it.y + cb.y - ca.y, b.y0 + 0.2, b.y1 - 0.2)) };
      if (inB(it.x, it.y)) return { ...it, x: rd(clamp(it.x + ca.x - cb.x, a.x0 + 0.2, a.x1 - 0.2)), y: rd(clamp(it.y + ca.y - cb.y, a.y0 + 0.2, a.y1 - 0.2)) };
      return it;
    }),
  };
}

/* ---------- döndürülmüş evler: işlemleri evin kendi ekseninde yap ---------- */
type P = { x: number; y: number };
/**
 * Baskın duvar doğrultusu (rad, -45°..45°): ev arsada döndürülmüşse odalar bu eksende dikdörtgendir.
 * at verilirse o noktaya yakın duvarlar ağır basar (arsadaki ayrı, düz duran yapılar karışmasın).
 */
export function frameAngle(fl: Pick<Floor, "walls">, at?: P): number {
  const bins = new Float64Array(90);
  const ws: { f: number; wt: number }[] = [];
  for (const w of fl.walls) {
    const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L = Math.hypot(dx, dy);
    if (L < 0.3) continue;
    let f = (Math.atan2(dy, dx) * 180) / Math.PI;
    f = ((f % 90) + 90) % 90; // 0..90
    const d = at ? Math.hypot((w.a.x + w.b.x) / 2 - at.x, (w.a.y + w.b.y) / 2 - at.y) : 0;
    const wt = L * (at ? Math.exp(-d / 6) : 1);
    ws.push({ f, wt });
    bins[Math.round(f) % 90] += wt;
  }
  if (!ws.length) return 0;
  let bi = 0;
  for (let i = 1; i < 90; i++) if (bins[i] > bins[bi]) bi = i;
  // tepe çevresinde (±1,5°) ağırlıklı ortalama, 0/90 sarmasına dikkat
  let sx = 0, sw = 0;
  for (const { f, wt } of ws) {
    let df = f - bi;
    if (df > 45) df -= 90;
    if (df < -45) df += 90;
    if (Math.abs(df) <= 1.5) { sx += df * wt; sw += wt; }
  }
  let deg = bi + (sw ? sx / sw : 0);
  if (deg > 45) deg -= 90;
  return Math.abs(deg) < 0.01 ? 0 : (deg * Math.PI) / 180;
}
/** Katın en büyük bağlı duvar grubu (ana ev): arsadaki ayrı yapılar hariç */
export function mainWalls(fl: Pick<Floor, "walls">): Wall[] {
  const ws = fl.walls, n = ws.length;
  const par = ws.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if ([ws[i].a, ws[i].b].some((p) => onSeg(p, ws[j]) || Math.hypot(p.x - ws[j].a.x, p.y - ws[j].a.y) < 0.1 || Math.hypot(p.x - ws[j].b.x, p.y - ws[j].b.y) < 0.1) || [ws[j].a, ws[j].b].some((p) => onSeg(p, ws[i]))) par[find(i)] = find(j);
  const len = new Map<number, number>();
  ws.forEach((w, i) => len.set(find(i), (len.get(find(i)) ?? 0) + Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)));
  let best = -1, bl = -1;
  for (const [k, v] of len) if (v > bl) { bl = v; best = k; }
  return ws.filter((_, i) => find(i) === best);
}
const R = (p: P, c: number, s: number): P => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
const toL = (p: P, th: number) => R(p, Math.cos(-th), Math.sin(-th));
const toW = (p: P, th: number) => { const q = R(p, Math.cos(th), Math.sin(th)); return { x: rd(q.x), y: rd(q.y) }; };
/** yerel eksendeki bir vektörü dünyaya çevir (ve tersi) */
export const vecToLocal = (th: number, dx: number, dy: number): P => toL({ x: dx, y: dy }, th);
/** yerel kutunun 4 köşesi, dünya koordinatında */
export function boxCorners(b: RoomBox, dx = 0, dy = 0): P[] {
  const th = b.th ?? 0;
  return [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => toW({ x: x + dx, y: y + dy }, th));
}
/** dünya noktası kutunun içinde mi */
export function inBox(b: RoomBox, p: P): boolean {
  const q = toL(p, b.th ?? 0);
  return q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1;
}

function rotF<T extends Partial<RF>>(fl: T, th: number): T {
  if (!th) return fl;
  const o: Record<string, unknown> = { ...fl };
  if (fl.walls) o.walls = fl.walls.map((w) => ({ ...w, a: toL(w.a, th), b: toL(w.b, th) }));
  if (fl.rooms) o.rooms = fl.rooms.map((r) => ({ ...r, seed: toL(r.seed, th) }));
  if (fl.items) o.items = fl.items.map((it) => ({ ...it, ...toL(it, th) }));
  if (fl.stairs) o.stairs = fl.stairs.map((st) => ({ ...st, ...toL(st, th) }));
  return o as T;
}
/** fn'i evin ekseninde çalıştır; değişmeyen nesneler olduğu gibi kalır (yuvarlama kayması olmasın) */
function inFrame<T extends RF>(fl: T, fn: (lf: T) => T, at?: P): T {
  const th = frameAngle(fl, at);
  if (!th) return fn(fl);
  const lf = rotF(fl, th);
  const out = fn(lf);
  if (out === lf) return fl;
  const back = <X>(src: X[], loc: X[], res: X[], f: (x: X) => X) => (res === loc ? src : res.map((x, i) => (x === loc[i] && i < src.length ? src[i] : f(x))));
  return {
    ...out,
    walls: out.walls === lf.walls ? fl.walls : out.walls.map((w, i) => {
      const L = lf.walls[i], S = fl.walls[i];
      if (w === L && S) return S;
      // kaymayan uç dünyadaki yerinde kalsın
      const same = (p: P, q?: P) => !!q && Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;
      return { ...w, a: S && L && same(w.a, L.a) ? S.a : toW(w.a, th), b: S && L && same(w.b, L.b) ? S.b : toW(w.b, th) };
    }),
    rooms: back(fl.rooms, lf.rooms, out.rooms, (r) => ({ ...r, seed: toW(r.seed, th) })),
    items: back(fl.items, lf.items, out.items, (it) => ({ ...it, ...toW(it, th) })),
    stairs: back(fl.stairs, lf.stairs, out.stairs, (st) => ({ ...st, ...toW(st, th) })),
    openings: out.openings,
  };
}

/** Odanın iç dikdörtgeni (evin ekseninde) ve ona ait duvarlar */
const seedOf = (fl: Pick<Floor, "rooms">, id: string) => fl.rooms.find((r) => r.id === id)?.seed;
export function roomBox(fl: Pick<Floor, "walls" | "rooms">, roomId: string): RoomBox | null {
  const th = frameAngle(fl, seedOf(fl, roomId));
  const b = roomBoxRaw(rotF(fl, th), roomId);
  return b ? { ...b, th } : null;
}
export const standalone = (fl: Pick<Floor, "walls" | "rooms">, roomId: string) => standaloneRaw(rotF(fl, frameAngle(fl, seedOf(fl, roomId))), roomId);
export const neighborRoom = (fl: Pick<Floor, "walls" | "rooms">, roomId: string, dir: Side) => neighborRoomRaw(rotF(fl, frameAngle(fl, seedOf(fl, roomId))), roomId, dir);
/** dx, dy evin ekseninde */
export const moveRoom = <T extends RF>(fl: T, roomId: string, dx: number, dy: number): T => inFrame(fl, (f) => moveRoomRaw(f, roomId, dx, dy), seedOf(fl, roomId));
export const moveEdge = <T extends RF>(fl: T, roomId: string, side: Side, delta: number): T => inFrame(fl, (f) => moveEdgeRaw(f, roomId, side, delta), seedOf(fl, roomId));
export const resizeRoom = <T extends RF>(fl: T, roomId: string, w: number, d: number, ax: "l" | "r" = "l", ay: "t" | "b" = "t"): T => inFrame(fl, (f) => resizeRoomRaw(f, roomId, w, d, ax, ay), seedOf(fl, roomId));
export const swapRooms = <T extends RF>(fl: T, a: string, b: string): T => inFrame(fl, (f) => swapRoomsRaw(f, a, b), seedOf(fl, a));
