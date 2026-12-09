/* 3D tur: girişten başlar, kapılardan geçerek tüm odaları gezer, merdivenle üst kata çıkar, en çok 262 sn (4 dk 22 sn) sürer; balkonu olan odalarda balkona da çıkar.
   Saf hesap (three yok): yol noktaları + zamana göre kamera konumu/yönü. */
import type { Floor, FullData, Pt } from "./types";
import { inRegion, rasterize, regionAt, type Region } from "./rooms";
import { balconyRect } from "./balcony";

export type TourPose = { x: number; y: number; z: number; yaw: number; pitch: number; floor: number };
export type TourPt = { x: number; y: number; z: number; floor: number };
export type Tour = { path: TourPt[]; len: number; dur: number; rooms: number; balconies: number; sample: (t: number) => TourPose };

const EYE = 1.6;
const MAX_SEC = 262; // eski 105 sn × 2,5
const SPEED = 0.4; // m/sn (eski 1,0)

type Node = { id: string; name: string; c: Pt };
type Edge = { a: number; b: number; p: Pt; n: Pt };

/** bir katın oda grafiği: odalar + kapılar (iki oda arası); dış kapılar ayrıca */
function floorGraph(fl: Floor) {
  const ras = fl.walls.length ? rasterize(fl.walls) : null;
  const regs: (Region | null)[] = fl.rooms.map((r) => (ras ? regionAt(ras, r.seed) : null));
  const at = (p: Pt) => regs.findIndex((g) => g && !g.open && inRegion(g, p));
  const nodes: Node[] = fl.rooms.map((r) => ({ id: r.id, name: r.name, c: { ...r.seed } }));
  const edges: Edge[] = [];
  const ext: { p: Pt; n: Pt; room: number; steel: boolean }[] = [];
  for (const o of fl.openings) {
    if (o.kind !== "door") continue;
    const w = fl.walls.find((q) => q.id === o.wall);
    if (!w) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L };
    const n = { x: -u.y, y: u.x };
    const p = { x: w.a.x + u.x * o.pos, y: w.a.y + u.y * o.pos };
    const d = w.t / 2 + 0.45;
    const r1 = at({ x: p.x + n.x * d, y: p.y + n.y * d }), r2 = at({ x: p.x - n.x * d, y: p.y - n.y * d });
    if (r1 >= 0 && r2 >= 0 && r1 !== r2) edges.push({ a: r2, b: r1, p, n }); // a → b yönü: n
    else if ((r1 >= 0) !== (r2 >= 0)) {
      const inside = r1 >= 0 ? r1 : r2;
      const inward = r1 >= 0 ? { x: n.x, y: n.y } : { x: -n.x, y: -n.y }; // içeri bakan yön
      ext.push({ p, n: inward, room: inside, steel: o.style === "steel" });
    }
  }
  return { nodes, edges, ext, at };
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** bir kattaki odaları, kapı grafiğinde başlangıç odasından gezen nokta dizisi (merdiven odası en sona) */
function walkFloor(g: ReturnType<typeof floorGraph>, start: number, last: number | null, push: (p: Pt) => void, onRoom?: (i: number) => void) {
  const { nodes, edges } = g;
  const adj = (i: number) => edges.filter((e) => e.a === i || e.b === i).map((e) => ({ to: e.a === i ? e.b : e.a, e, dir: e.a === i ? 1 : -1 }));
  const seen = new Set<number>();
  let visited = 0;
  const through = (e: Edge, dir: number) => {
    // kapıdan düz geç: kapının iki yanında hizalı noktalar
    const k = 0.8 * dir;
    push({ x: e.p.x - e.n.x * k, y: e.p.y - e.n.y * k });
    push(e.p);
    push({ x: e.p.x + e.n.x * k, y: e.p.y + e.n.y * k });
  };
  const dfs = (i: number) => {
    seen.add(i);
    visited++;
    push(nodes[i].c);
    onRoom?.(i);
    const nb = adj(i).filter((x) => !seen.has(x.to)).sort((p, q) => (p.to === last ? 1 : 0) - (q.to === last ? 1 : 0) || dist(nodes[i].c, nodes[p.to].c) - dist(nodes[i].c, nodes[q.to].c));
    for (const x of nb) {
      if (seen.has(x.to)) continue;
      through(x.e, x.dir);
      dfs(x.to);
      // geri dön (son oda değilse)
      if (x.to !== last || nb.length > 1) { through(x.e, -x.dir); push(nodes[i].c); }
    }
  };
  dfs(start);
  return visited;
}

/** a odasından b odasına en kısa kapı yolu (oda indeksleri) */
function route(g: ReturnType<typeof floorGraph>, a: number, b: number): { to: number; e: Edge; dir: number }[] | null {
  const prev = new Map<number, { from: number; e: Edge; dir: number }>();
  const q = [a];
  const seen = new Set([a]);
  while (q.length) {
    const i = q.shift()!;
    if (i === b) break;
    for (const e of g.edges) {
      if (e.a !== i && e.b !== i) continue;
      const j = e.a === i ? e.b : e.a;
      if (seen.has(j)) continue;
      seen.add(j);
      prev.set(j, { from: i, e, dir: e.a === i ? 1 : -1 });
      q.push(j);
    }
  }
  if (!seen.has(b)) return null;
  const out: { to: number; e: Edge; dir: number }[] = [];
  for (let j = b; j !== a; ) { const p = prev.get(j)!; out.unshift({ to: j, e: p.e, dir: p.dir }); j = p.from; }
  return out;
}

const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const angDiff = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function buildTour(full: FullData, bases: number[], maxSec = MAX_SEC): Tour | null {
  const floors = full.floors;
  const path: TourPt[] = [];
  const add = (p: Pt, floor: number, z?: number) => {
    const q = { x: p.x, y: p.y, z: z ?? (bases[floor] ?? 0) + EYE, floor };
    const l = path[path.length - 1];
    if (l && l.floor === q.floor && Math.hypot(l.x - q.x, l.y - q.y) < 0.05 && Math.abs(l.z - q.z) < 0.05) return;
    path.push(q);
  };
  let rooms = 0;
  let bcount = 0;
  let arrive: Pt | null = null; // üst kata çıkınca varılan nokta
  for (let f = 0; f < floors.length; f++) {
    const fl = floors[f];
    if (!fl.rooms.length) continue;
    const g = floorGraph(fl);
    let start = 0;
    if (f === 0) {
      // giriş: çelik kapılı dış kapı, yoksa ilk dış kapı
      const e = g.ext.find((x) => x.steel) ?? g.ext[0];
      if (e) {
        add({ x: e.p.x - e.n.x * 3.2, y: e.p.y - e.n.y * 3.2 }, 0);
        add({ x: e.p.x - e.n.x * 1.2, y: e.p.y - e.n.y * 1.2 }, 0);
        add(e.p, 0);
        add({ x: e.p.x + e.n.x * 1.0, y: e.p.y + e.n.y * 1.0 }, 0);
        start = e.room;
      }
    } else if (arrive) {
      const ai = g.at(arrive);
      start = ai >= 0 ? ai : g.nodes.reduce((b, n, i) => (dist(n.c, arrive!) < dist(g.nodes[b].c, arrive!) ? i : b), 0);
    }
    // bu katın merdiveni (üste çıkış)
    const st = f < floors.length - 1 ? fl.stairs.find((s) => !s.ext) : undefined;
    let last: number | null = null;
    if (st) { const li = g.at({ x: st.x, y: st.y }); last = li >= 0 ? li : null; }
    // balkon gezintisi: balkonun bağlı olduğu odaya girince balkona çık, geri dön
    const bdone = new Set<string>();
    const balc = (i: number) => {
      for (const b of fl.balconies ?? []) {
        if (bdone.has(b.id)) continue;
        const w = fl.walls.find((q) => q.id === b.wall);
        if (!w) continue;
        const r = balconyRect(w, b);
        const inner = r.P(0, -(w.t / 2 + 0.9));
        let ri = g.at(inner);
        if (ri < 0) ri = g.nodes.reduce((bi, n, k) => (dist(n.c, inner) < dist(g.nodes[bi].c, inner) ? k : bi), 0);
        if (ri !== i) continue;
        bdone.add(b.id);
        const mid = r.P(0, r.o0 + b.d * 0.5), far = r.P(0, r.o0 + b.d - 0.45);
        const left = r.P(-b.w / 2 + 0.5, r.o0 + b.d * 0.6), right = r.P(b.w / 2 - 0.5, r.o0 + b.d * 0.6);
        const door = r.P(0, 0);
        const room = g.nodes[i].c;
        [inner, door, mid, far, right, far, left, mid, door, inner, room].forEach((q) => add(q, f));
        bcount++;
      }
    };
    rooms += walkFloor(g, start, last, (p) => add(p, f), balc);
    if (st) {
      // son oda → merdiven odası (gerekirse kapı yoluyla), sonra merdivenden çık
      const cur = g.at(path[path.length - 1]);
      if (last !== null && cur >= 0 && cur !== last) {
        for (const r of route(g, cur, last) ?? []) {
          const k = 0.8 * r.dir;
          add({ x: r.e.p.x - r.e.n.x * k, y: r.e.p.y - r.e.n.y * k }, f); add(r.e.p, f); add({ x: r.e.p.x + r.e.n.x * k, y: r.e.p.y + r.e.n.y * k }, f); add(g.nodes[r.to].c, f);
        }
      }
      add({ x: st.x, y: st.y }, f);
      add({ x: st.x, y: st.y }, f + 1, (bases[f + 1] ?? 0) + EYE);
      arrive = { x: st.x, y: st.y };
    }
  }
  if (path.length < 2) return null;
  // kümülatif uzunluk (3B)
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, (path[i].z - path[i - 1].z) * 1.5));
  const len = cum[cum.length - 1];
  const dur = Math.min(maxSec, Math.max(112, len / SPEED));
  const posAt = (d: number): TourPt => {
    const x = Math.max(0, Math.min(len, d));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < x) i++;
    const s = (x - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    const a = path[i - 1], b = path[i];
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s, floor: s > 0.5 ? b.floor : a.floor };
  };
  // konum: yol boyunca ortalama (köşeleri yumuşat); yön: önümüzdeki noktaya bak (gecikmeli yumuşatma)
  const smoothPos = (d: number): TourPt => {
    const w = 0.9, n = 6;
    let sx = 0, sy = 0, sz = 0;
    for (let k = -n; k <= n; k++) { const p = posAt(d + (k / n) * w); sx += p.x; sy += p.y; sz += p.z; }
    const c = posAt(d);
    return { x: sx / (2 * n + 1), y: sy / (2 * n + 1), z: sz / (2 * n + 1), floor: c.floor };
  };
  const yawAt = (d: number) => {
    const a = smoothPos(d), b = smoothPos(d + 1.4);
    const dx = b.x - a.x, dy = b.y - a.y;
    return Math.hypot(dx, dy) < 0.02 ? null : Math.atan2(-dx, -dy);
  };
  // yönü baştan sona önceden hesapla ve yumuşat
  const N = Math.ceil(dur * 30);
  const yaws: number[] = [];
  let cy = yawAt(0) ?? 0;
  for (let i = 0; i <= N; i++) {
    const d = (len * i) / N;
    const ty = yawAt(d);
    if (ty !== null) cy += angDiff(cy, ty) * 0.12;
    yaws.push(cy);
  }
  const sample = (t: number): TourPose => {
    const u = Math.max(0, Math.min(1, t / dur));
    // baş ve sonda yavaş, ortada sabit hız (konum oranı)
    const A = 0.06;
    const k = u < A ? (u * u) / (2 * A * (1 - A)) : u > 1 - A ? 1 - ((1 - u) * (1 - u)) / (2 * A * (1 - A)) : (A / 2 + (u - A)) / (1 - A);
    const d = len * k;
    const p = smoothPos(d);
    const yi = Math.min(N, Math.max(0, Math.round(k * N)));
    const climb = path.length > 1 ? Math.max(-1, Math.min(1, (posAt(d + 0.5).z - posAt(d - 0.5).z) * 2)) : 0;
    return { x: p.x, y: p.y, z: p.z, yaw: yaws[yi], pitch: climb * 0.18, floor: p.floor };
  };
  return { path, len, dur, rooms, balconies: bcount, sample };
}
