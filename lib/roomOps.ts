import type { Floor, Wall } from "./types";
import { rasterize, regionAt } from "./rooms";

/** Odanın iç (boş) dikdörtgeni ve ona ait duvarlar. Yalnızca dikdörtgen odalarda taşıma/ölçü değiştirme yapılır. */
export type RoomBox = { x0: number; y0: number; x1: number; y1: number; rect: boolean; owned: Set<string> };

const EPS = 1e-3;

export function roomBox(fl: Floor, roomId: string): RoomBox | null {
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

/** Odayı (duvarları, içindeki eşya/merdiveni, adı) dx, dy kadar kaydır. */
export function moveRoom(fl: Floor, roomId: string, dx: number, dy: number): Floor {
  const b = roomBox(fl, roomId);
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

/** Odanın iç ölçüsünü (en = x, boy = y) değiştir: sol-üst köşe sabit, sağ ve alt duvarlar kayar. */
export function resizeRoom(fl: Floor, roomId: string, w: number, d: number): Floor {
  const b = roomBox(fl, roomId);
  if (!b || !b.rect) return fl;
  const nw = Math.max(0.8, w), nd = Math.max(0.8, d);
  const dW = nw - (b.x1 - b.x0), dD = nd - (b.y1 - b.y0);
  if (Math.abs(dW) < 1e-4 && Math.abs(dD) < 1e-4) return fl;
  return {
    ...fl,
    walls: fl.walls.map((wl) => {
      if (!b.owned.has(wl.id)) return wl;
      const XR = b.x1 + wl.t / 2, YB = b.y1 + wl.t / 2;
      const tol = wl.t / 2 + 0.06;
      const mv = (p: { x: number; y: number }) => ({
        x: Math.abs(p.x - XR) < tol ? rd(p.x + dW) : p.x,
        y: Math.abs(p.y - YB) < tol ? rd(p.y + dD) : p.y,
      });
      return { ...wl, a: mv(wl.a), b: mv(wl.b) };
    }),
  };
}
