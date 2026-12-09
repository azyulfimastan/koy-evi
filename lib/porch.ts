import type { Floor, Porch } from "./types";

/** verandanın giriş kapısının duvar boyunca konumu (veranda ortasından, m); kapı yoksa null */
export function porchDoorX(fl: Pick<Floor, "walls" | "openings">, p: Porch): number | null {
  const ds = fl.openings.filter((o) => o.wall === p.wall && o.kind === "door" && Math.abs(o.pos - p.pos) <= p.w / 2);
  if (!ds.length) return null;
  ds.sort((a, b) => Math.abs(a.pos - p.pos) - Math.abs(b.pos - p.pos));
  return ds[0].pos - p.pos;
}

/** basamakların yeri (veranda ortasından): ana girişin tam önü */
export function porchStepX(fl: Pick<Floor, "walls" | "openings">, p: Porch): number {
  if (p.steps === "side") return -p.w / 2 + Math.min(2.2, p.w * 0.4) / 2 + 0.15;
  const dx = porchDoorX(fl, p);
  return dx === null ? 0 : Math.max(-p.w / 2 + 0.7, Math.min(p.w / 2 - 0.7, dx));
}

/** sütun konumları: elle ayarlanmışsa o, yoksa eşit aralık; hiçbir sütun kapı/basamak önüne gelmez */
export function porchColXs(fl: Pick<Floor, "walls" | "openings">, p: Porch): number[] {
  if (p.cols <= 0) return [];
  if (p.colX && p.colX.length === p.cols) return p.colX.slice();
  const xs = Array.from({ length: p.cols }, (_, i) => (p.cols === 1 ? 0 : -p.w / 2 + 0.2 + (i * (p.w - 0.4)) / (p.cols - 1)));
  const sx = porchStepX(fl, p), clear = Math.min(2.2, p.w * 0.4) / 2 + 0.45;
  for (let i = 0; i < xs.length; i++) {
    if (Math.abs(xs[i] - sx) >= clear) continue;
    const left = sx - clear, right = sx + clear;
    const lo = -p.w / 2 + 0.2, hi = p.w / 2 - 0.2;
    // yakın taraftaki boşluğa it (komşu sütuna çok yaklaşmasın)
    const goLeft = left >= lo && (xs[i] <= sx || right > hi);
    xs[i] = goLeft ? left : Math.min(hi, right);
  }
  return xs.sort((a, b) => a - b);
}
