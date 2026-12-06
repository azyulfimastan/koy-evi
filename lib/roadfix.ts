/* Yolları arsanın dışına çıkarır ve uç uca gelen yolları (kavşak) tek noktada birleştirir.
 * Yollar OUR_PLOT çerçevesinde izlenmişti; RUPCA/revize arsası (PLOT_R_*) biraz farklı olduğu için üstüne biniyordu. */
import type { EnvObj, FullData, Pt } from "./types";

type Poly = { name: string; src: EnvObj; srcs: EnvObj[]; pts: Pt[] };

const d2 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function nearestOnPoly(p: Pt, poly: Pt[]) {
  let best = { q: poly[0], dist: Infinity };
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const dist = d2(p, q);
    if (dist < best.dist) best = { q, dist };
  }
  return best;
}
function inside(p: Pt, poly: Pt[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** ardışık yol parçalarını (aynı ad) tek çizgiye çevir */
function toPolys(roads: EnvObj[]): Poly[] {
  const out: Poly[] = [];
  const byName = new Map<string, EnvObj[]>();
  for (const r of roads) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  for (const [name, list] of byName) {
    let cur: Poly | null = null;
    for (const r of list) {
      const a = (r.rot * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a);
      let e0 = { x: r.x - (ux * r.w) / 2, y: r.y - (uy * r.w) / 2 };
      let e1 = { x: r.x + (ux * r.w) / 2, y: r.y + (uy * r.w) / 2 };
      if (cur) {
        const last = cur.pts[cur.pts.length - 1];
        if (d2(last, e1) < d2(last, e0)) [e0, e1] = [e1, e0];
        if (d2(last, e0) < 6) cur.pts[cur.pts.length - 1] = { x: (last.x + e0.x) / 2, y: (last.y + e0.y) / 2 };
        else {
          out.push(cur);
          cur = null;
        }
      }
      if (!cur) cur = { name, src: r, srcs: [], pts: [e0] };
      cur.srcs.push(r);
      cur.pts.push(e1);
    }
    if (cur) out.push(cur);
  }
  return out;
}

function densify(pts: Pt[], step: number): Pt[] {
  const o: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(d2(a, b) / step));
    for (let k = 1; k <= n; k++) o.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return o;
}

export function fixRoads(full: FullData, newId: () => string, plot: Pt[], near = 30) {
  const isRoad = (o: EnvObj) => o.kind === "road";
  const roads = full.env.objs.filter(isRoad);
  // sadece arsaya yakın olanlar işlenir
  const polys = toPolys(roads).filter((p) => p.pts.some((q) => nearestOnPoly(q, plot).dist < near || inside(q, plot)));
  if (!polys.length) return;
  const dense = polys.map((p) => densify(p.pts, 2.5));

  // uçları kavşakta birleştir: farklı yolların uçları 8 m içindeyse ortak noktaya
  const ends: { pi: number; first: boolean; p: Pt }[] = [];
  dense.forEach((pts, pi) => {
    ends.push({ pi, first: true, p: pts[0] });
    ends.push({ pi, first: false, p: pts[pts.length - 1] });
  });
  const cl = ends.map((_, i) => i);
  const find = (i: number): number => (cl[i] === i ? i : (cl[i] = find(cl[i])));
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i].pi !== ends[j].pi && d2(ends[i].p, ends[j].p) < 8) cl[find(j)] = find(i);
  const groups = new Map<number, number[]>();
  ends.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  const joint = [...groups.values()].filter((g) => new Set(g.map((i) => ends[i].pi)).size > 1);
  const snap = () => {
    for (const g of joint) {
      const c = { x: g.reduce((t, i) => t + ends[i].p.x, 0) / g.length, y: g.reduce((t, i) => t + ends[i].p.y, 0) / g.length };
      for (const i of g) {
        const e = ends[i], arr = dense[e.pi];
        arr[e.first ? 0 : arr.length - 1] = { ...c };
        e.p = c;
      }
    }
  };
  snap();

  // arsanın dışına it: yol kenarı ile sınır arasında 1 m boşluk
  const push = () => {
    dense.forEach((pts, pi) => {
      const D = polys[pi].src.d / 2 + 1.0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const { q, dist } = nearestOnPoly(p, plot);
        const ins = inside(p, plot);
        if (!ins && dist >= D) continue;
        let nx = ins ? q.x - p.x : p.x - q.x, ny = ins ? q.y - p.y : p.y - q.y;
        const L = Math.hypot(nx, ny);
        if (L < 1e-6) { // sınırda: kenar normalini dışa doğru al
          const c = { x: plot.reduce((t, k) => t + k.x, 0) / plot.length, y: plot.reduce((t, k) => t + k.y, 0) / plot.length };
          nx = q.x - c.x; ny = q.y - c.y;
        }
        const m = Math.hypot(nx, ny) || 1;
        pts[i] = { x: q.x + (nx / m) * D, y: q.y + (ny / m) * D };
      }
    });
  };
  const smooth = () => {
    dense.forEach((pts) => {
      const c = pts.map((p) => ({ ...p }));
      for (let i = 1; i < pts.length - 1; i++) pts[i] = { x: 0.5 * c[i].x + 0.25 * (c[i - 1].x + c[i + 1].x), y: 0.5 * c[i].y + 0.25 * (c[i - 1].y + c[i + 1].y) };
    });
  };
  for (let it = 0; it < 6; it++) {
    push();
    smooth();
    snap();
  }
  push();
  snap();

  // yeniden parça parça yol nesneleri (≈5 m)
  const rebuilt: EnvObj[] = [];
  polys.forEach((p, pi) => {
    const pts = dense[pi];
    const idx: number[] = [0];
    for (let i = 2; i < pts.length; i += 2) idx.push(i);
    if (idx[idx.length - 1] !== pts.length - 1) idx.push(pts.length - 1);
    for (let k = 1; k < idx.length; k++) {
      const a = pts[idx[k - 1]], b = pts[idx[k]], L = d2(a, b);
      if (L < 0.3) continue;
      rebuilt.push({ ...p.src, id: newId(), x: Math.round(((a.x + b.x) / 2) * 100) / 100, y: Math.round(((a.y + b.y) / 2) * 100) / 100, rot: Math.round(((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) * 10) / 10, w: Math.round((L + 0.5) * 100) / 100 });
    }
  });
  // işlenen parçaların eskilerini çıkar
  const gone = new Set(polys.flatMap((p) => p.srcs.map((r) => r.id)));
  full.env.objs = full.env.objs.filter((o) => !gone.has(o.id)).concat(rebuilt);
}
