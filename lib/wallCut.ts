import type { Opening, Pt, Room, Wall } from "./types";
import { rasterize, regionAt } from "./rooms";

const rd = (v: number) => Math.round(v * 1000) / 1000;

/** a-b doğru parçası üzerinde c-d ile kesişme parametresi (0..1) */
function crossT(a: Pt, b: Pt, c: Pt, d: Pt): number | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null; // paralel
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  const L = Math.hypot(rx, ry), M = Math.hypot(sx, sy);
  const et = 0.01 / Math.max(L, 1e-6), eu = 0.03 / Math.max(M, 1e-6);
  if (t < -et || t > 1 + et || u < -eu || u > 1 + eu) return null;
  return t;
}

/**
 * Kesişen duvarları kesişme noktalarından böl (X ve T birleşimleri).
 * Kapı/pencereler doğru parçaya taşınır. keep: dışarıda kalsa da silinmeyecek duvarlar (evin eski duvarları).
 * Evin eski duvarları verilirse, yeni duvarların ev dışında kalan parçaları silinir.
 */
export function cutWalls(
  walls: Wall[],
  openings: Opening[],
  uid: () => string,
  old?: Set<string>
): { walls: Wall[]; openings: Opening[]; removed: number; cuts: number } {
  const pieces: (Wall & { src: string; s0: number })[] = [];
  let cuts = 0;
  for (const w of walls) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (L < 0.02) continue;
    const ts: number[] = [];
    for (const o of walls) {
      if (o === w) continue;
      const t = crossT(w.a, w.b, o.a, o.b);
      if (t !== null && t * L > 0.05 && (1 - t) * L > 0.05) ts.push(t);
    }
    ts.sort((p, q) => p - q);
    const uniq = ts.filter((t, i) => i === 0 || (t - ts[i - 1]) * L > 0.03);
    cuts += uniq.length;
    const all = [0, ...uniq, 1];
    for (let i = 0; i < all.length - 1; i++) {
      const P = (t: number) => ({ x: rd(w.a.x + (w.b.x - w.a.x) * t), y: rd(w.a.y + (w.b.y - w.a.y) * t) });
      pieces.push({ ...w, id: i === 0 ? w.id : uid(), a: P(all[i]), b: P(all[i + 1]), src: w.id, s0: all[i] * L });
    }
  }
  // aynı yerde üst üste binen parçalar (dikdörtgen kenarı mevcut duvarın üstüne çizilmiş): biri kalsın, eski duvar öncelikli
  const same = (p: Wall, q: Wall) => (Math.hypot(p.a.x - q.a.x, p.a.y - q.a.y) < 0.03 && Math.hypot(p.b.x - q.b.x, p.b.y - q.b.y) < 0.03) || (Math.hypot(p.a.x - q.b.x, p.a.y - q.b.y) < 0.03 && Math.hypot(p.b.x - q.a.x, p.b.y - q.a.y) < 0.03);
  const ordered = [...pieces].sort((p, q) => Number(!old?.has(p.src)) - Number(!old?.has(q.src)));
  const kept: typeof pieces = [];
  for (const p of ordered) if (!kept.some((k) => same(k, p))) kept.push(p);
  // ev dışında kalan yeni parçaları sil
  let removed = pieces.length - kept.length;
  let final = kept;
  if (old && old.size) {
    const ras = rasterize(walls.filter((w) => old.has(w.id)));
    const inside = (p: Pt) => { const g = regionAt(ras, p); return !!g && !g.open; };
    final = kept.filter((p) => {
      if (old.has(p.src)) return true;
      const dx = p.b.x - p.a.x, dy = p.b.y - p.a.y, L = Math.hypot(dx, dy) || 1;
      const m = { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 }, n = { x: -dy / L, y: dx / L }, o = p.t / 2 + 0.12;
      const ok = inside({ x: m.x + n.x * o, y: m.y + n.y * o }) || inside({ x: m.x - n.x * o, y: m.y - n.y * o });
      if (!ok) removed++;
      return ok;
    });
  }
  const keepIds = new Set(final.map((p) => p.id));
  // kapı/pencereleri içinde kaldıkları parçaya taşı
  const ops = openings.flatMap((op) => {
    const ps = pieces.filter((p) => p.src === op.wall);
    if (!ps.length) return [op];
    const pc = ps.find((p) => op.pos >= p.s0 - 1e-6 && op.pos <= p.s0 + Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) + 1e-6) ?? ps[0];
    if (!keepIds.has(pc.id)) {
      const twin = final.find((k) => same(k, pc));
      if (!twin) return [];
      const flip = Math.hypot(twin.a.x - pc.a.x, twin.a.y - pc.a.y) > 0.03;
      const local = op.pos - pc.s0, Lp = Math.hypot(pc.b.x - pc.a.x, pc.b.y - pc.a.y);
      return [{ ...op, wall: twin.id, pos: rd(flip ? Lp - local : local) }];
    }
    return [{ ...op, wall: pc.id, pos: rd(op.pos - pc.s0) }];
  });
  return { walls: final.map(({ src: _s, s0: _o, ...w }) => w as Wall), openings: ops, removed, cuts };
}

/** Kapalı ama odası olmayan alanlara oda ekle (kesimden sonra) */
export function autoRooms(walls: Wall[], rooms: Room[], uid: () => string, colors: string[]): Room[] {
  const ras = rasterize(walls);
  if (!ras) return rooms;
  const taken = rooms.map((r) => regionAt(ras, r.seed)).filter((g) => g && !g.open);
  const out = [...rooms];
  const seen = new Uint8Array(ras.w * ras.h);
  for (const g of taken) if (g) for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.mask[j * g.w + i]) { const gi = Math.round((g.x0 - ras.x0) / ras.cell) + i, gj = Math.round((g.y0 - ras.y0) / ras.cell) + j; if (gi >= 0 && gj >= 0 && gi < ras.w && gj < ras.h) seen[gj * ras.w + gi] = 1; }
  const step = Math.max(1, Math.round(0.25 / ras.cell));
  for (let j = 1; j < ras.h - 1; j += step) {
    for (let i = 1; i < ras.w - 1; i += step) {
      const k = j * ras.w + i;
      if (ras.blocked[k] || seen[k]) continue;
      const p = { x: ras.x0 + (i + 0.5) * ras.cell, y: ras.y0 + (j + 0.5) * ras.cell };
      const g = regionAt(ras, p);
      if (!g) continue;
      for (let jj = 0; jj < g.h; jj++) for (let ii = 0; ii < g.w; ii++) if (g.mask[jj * g.w + ii]) { const gi = Math.round((g.x0 - ras.x0) / ras.cell) + ii, gj = Math.round((g.y0 - ras.y0) / ras.cell) + jj; if (gi >= 0 && gj >= 0 && gi < ras.w && gj < ras.h) seen[gj * ras.w + gi] = 1; }
      if (g.open || g.area < 1.5) continue;
      // ad noktası: alanın kütle merkezine en yakın iç hücre
      let sx = 0, sy = 0, n = 0;
      for (let jj = 0; jj < g.h; jj++) for (let ii = 0; ii < g.w; ii++) if (g.mask[jj * g.w + ii]) { sx += ii; sy += jj; n++; }
      let best = p, bd = Infinity;
      const cx = sx / n, cy = sy / n;
      for (let jj = 0; jj < g.h; jj++) for (let ii = 0; ii < g.w; ii++) if (g.mask[jj * g.w + ii]) { const d = (ii - cx) ** 2 + (jj - cy) ** 2; if (d < bd) { bd = d; best = { x: g.x0 + (ii + 0.5) * g.cell, y: g.y0 + (jj + 0.5) * g.cell }; } }
      out.push({ id: uid(), name: "Oda " + (out.length + 1), seed: { x: rd(best.x), y: rd(best.y) }, color: colors[out.length % colors.length] });
    }
  }
  return out;
}
