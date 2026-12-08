import type { Floor, Item } from "./types";
import { inRegion, rasterize, regionAt, type Region } from "./rooms";

type Box = { x0: number; y0: number; x1: number; y1: number };
type Spec = Omit<Item, "id" | "elev"> & { elev?: number };
const S = (key: string, name: string, shape: Item["shape"], x: number, y: number, rot: number, w: number, d: number, h: number, color: string, elev = 0): Spec => ({ key, name, shape, x, y, rot, w, d, h, color, elev });

/** oda adından tür */
export function roomKind(name: string): string | null {
  const n = name.toLocaleLowerCase("tr");
  if (/salon|oturma/.test(n) && /mutfak/.test(n)) return "salonmutfak";
  if (/salon|oturma/.test(n)) return "salon";
  if (/mutfak/.test(n)) return "mutfak";
  if (/yemek/.test(n)) return "yemek";
  if (/ebeveyn|yatak/.test(n)) return "yatak";
  if (/çocuk|cocuk|misafir/.test(n)) return "cocuk";
  if (/banyo/.test(n)) return "banyo";
  if (/wc|tuvalet/.test(n)) return "wc";
  if (/çalışma|calisma|ofis/.test(n)) return "calisma";
  if (/kiler|depo|çamaşır|camasir/.test(n)) return "kiler";
  return null;
}

const WOOD = "#a07a52", WHITE = "#f4f6f7", COUNTER = "#e8e2d6";
/** kutu içinde (y0 = "arka duvar") yerleşim: wizard ile aynı yön kuralları (rot 0: arkası y0 duvarına dayalı) */
function layout(kind: string, c: Box): Spec[] {
  const cw = c.x1 - c.x0, cd = c.y1 - c.y0, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const o: Spec[] = [];
  if (kind === "salon" || kind === "salonmutfak") {
    const sx = kind === "salonmutfak" ? c.x0 + Math.min(cw * 0.32, 2.4) : cx;
    const sd = Math.min(cd - 0.6, 3.6); // kanepe ile TV arası
    const sy = c.y1 - 0.55, ty = Math.max(c.y0 + 0.3, sy - sd);
    o.push(S("sofa3", "Üçlü kanepe", "sofa", sx, sy, 180, 2.2, 0.95, 0.85, "#8c9aa6"));
    o.push(S("tvunit", "TV ünitesi", "rect", sx, ty, 0, 1.8, 0.45, 0.5, "#5b4636"));
    o.push(S("coffee", "Orta sehpa", "rect", sx, (sy + ty) / 2 + 0.15, 0, 1.0, 0.55, 0.42, "#8a6a4a"));
    o.push(S("rug", "Halı", "rug", sx, (sy + ty) / 2 + 0.1, 0, 2.2, 1.5, 0.01, "#b8a58a"));
    o.push(S("arm", "Berjer", "sofa", sx - 1.75, (sy + ty) / 2 + 0.1, 90, 0.85, 0.85, 0.85, "#a8b89a"));
    o.push(S("arm", "Berjer", "sofa", sx + 1.75, (sy + ty) / 2 + 0.1, 270, 0.85, 0.85, 0.85, "#a8b89a"));
    o.push(S("plant", "Saksı bitkisi", "round", c.x0 + 0.35, c.y1 - 0.35, 0, 0.45, 0.45, 1.2, "#5f8f4e"));
    if (kind === "salonmutfak") {
      const kx = c.x1 - 0.3;
      o.push(S("counter120", "Mutfak tezgâhı", "rect", kx - 0.6, c.y0 + 0.3, 0, 1.2, 0.6, 0.9, COUNTER));
      o.push(S("cooker", "Ocak / fırın", "cooker", kx - 1.5, c.y0 + 0.3, 0, 0.6, 0.6, 0.9, COUNTER));
      o.push(S("sinkK", "Evye", "sink", kx - 2.4, c.y0 + 0.3, 0, 1.2, 0.6, 0.9, COUNTER));
      o.push(S("fridge", "Buzdolabı", "rect", kx - 3.3, c.y0 + 0.33, 0, 0.7, 0.66, 1.85, "#dfe3e6"));
      o.push(S("upper", "Üst dolap", "rect", kx - 0.6, c.y0 + 0.18, 0, 1.2, 0.35, 0.7, "#ece6da", 1.45));
      o.push(S("hood", "Davlumbaz", "rect", kx - 1.5, c.y0 + 0.2, 0, 0.6, 0.4, 0.45, "#c4c8cc", 1.6));
      o.push(S("upper", "Üst dolap", "rect", kx - 2.4, c.y0 + 0.18, 0, 1.2, 0.35, 0.7, "#ece6da", 1.45));
      o.push(S("table6", "Yemek masası (6 kişilik)", "rect", c.x1 - 1.6, c.y0 + 2.2, 0, 1.8, 0.9, 0.75, WOOD));
    }
  } else if (kind === "mutfak") {
    o.push(S("counter120", "Mutfak tezgâhı", "rect", c.x0 + 0.9, c.y0 + 0.3, 0, 1.2, 0.6, 0.9, COUNTER));
    o.push(S("cooker", "Ocak / fırın", "cooker", c.x0 + 1.8, c.y0 + 0.3, 0, 0.6, 0.6, 0.9, COUNTER));
    o.push(S("sinkK", "Evye", "sink", c.x0 + 2.7, c.y0 + 0.3, 0, 1.2, 0.6, 0.9, COUNTER));
    o.push(S("fridge", "Buzdolabı", "rect", c.x0 + 0.33, c.y0 + 1.2, 90, 0.7, 0.66, 1.85, "#dfe3e6"));
    o.push(S("upper", "Üst dolap", "rect", c.x0 + 0.9, c.y0 + 0.18, 0, 1.2, 0.35, 0.7, "#ece6da", 1.45));
    o.push(S("hood", "Davlumbaz", "rect", c.x0 + 1.8, c.y0 + 0.2, 0, 0.6, 0.4, 0.45, "#c4c8cc", 1.6));
    o.push(S("upper", "Üst dolap", "rect", c.x0 + 2.7, c.y0 + 0.18, 0, 1.2, 0.35, 0.7, "#ece6da", 1.45));
    o.push(S("counter60", "Alt dolap", "rect", c.x0 + 3.6, c.y0 + 0.3, 0, 0.6, 0.6, 0.9, COUNTER));
    o.push(S("table4", "Yemek masası (4 kişilik)", "rect", cx, c.y1 - 1.0, 0, 1.4, 0.8, 0.75, WOOD));
  } else if (kind === "yemek") {
    o.push(S("table6", "Yemek masası (6 kişilik)", "rect", cx, cy, 0, 1.8, 0.9, 0.75, WOOD));
    o.push(S("buffet", "Konsol", "rect", cx, c.y0 + 0.25, 0, 1.6, 0.45, 0.85, "#5b4636"));
  } else if (kind === "yatak") {
    o.push(S("bed2", "Çift kişilik yatak", "bed", cx, c.y0 + 1.05, 0, 1.6, 2.0, 0.5, "#d9c3a0"));
    o.push(S("night", "Komodin", "rect", cx - 1.1, c.y0 + 0.25, 0, 0.45, 0.4, 0.5, WOOD));
    o.push(S("night", "Komodin", "rect", cx + 1.1, c.y0 + 0.25, 0, 0.45, 0.4, 0.5, WOOD));
    o.push(S("wardrobe", "Gardırop", "wardrobe", c.x0 + 1.0, c.y1 - 0.32, 180, 1.8, 0.6, 2.2, "#c8b49a"));
  } else if (kind === "cocuk") {
    o.push(S("bed1", "Tek kişilik yatak", "bed", c.x0 + 0.55, c.y0 + 1.05, 0, 0.9, 2.0, 0.5, "#9fc3d9"));
    o.push(S("kdesk", "Çalışma masası", "rect", c.x1 - 0.75, c.y0 + 0.35, 0, 1.2, 0.6, 0.74, "#d8b48a"));
    o.push(S("chair", "Sandalye", "chair", c.x1 - 0.75, c.y0 + 0.95, 180, 0.45, 0.45, 0.9, "#c9a46e"));
    o.push(S("wardrobe", "Gardırop", "wardrobe", c.x1 - 0.7, c.y1 - 0.32, 180, 1.2, 0.6, 2.2, "#c8b49a"));
  } else if (kind === "banyo") {
    o.push(S("shower", "Duş teknesi", "shower", c.x0 + 0.48, c.y0 + 0.48, 0, 0.9, 0.9, 0.1, WHITE));
    o.push(S("wc", "Klozet", "toilet", c.x1 - 0.35, c.y0 + 0.4, 0, 0.4, 0.7, 0.8, WHITE));
    o.push(S("vanity", "Lavabo dolabı", "sink", c.x1 - 0.5, c.y1 - 0.25, 180, 0.8, 0.45, 0.85, WHITE));
    o.push(S("washer", "Çamaşır makinesi", "rect", c.x0 + 0.33, c.y1 - 0.33, 180, 0.6, 0.6, 0.85, "#e6e9ec"));
  } else if (kind === "wc") {
    o.push(S("wc", "Klozet", "toilet", cx, c.y0 + 0.4, 0, 0.4, 0.7, 0.8, WHITE));
    o.push(S("sinkS", "Küçük lavabo", "sink", cx, c.y1 - 0.2, 180, 0.45, 0.35, 0.85, WHITE));
  } else if (kind === "calisma") {
    o.push(S("kdesk", "Çalışma masası", "rect", cx, c.y0 + 0.35, 0, 1.4, 0.65, 0.74, "#d8b48a"));
    o.push(S("chair", "Ofis sandalyesi", "chair", cx, c.y0 + 1.0, 180, 0.5, 0.5, 0.95, "#3a3d42"));
    o.push(S("shelf", "Kitaplık", "wardrobe", c.x0 + 0.5, c.y1 - 0.2, 180, 0.9, 0.35, 2.0, "#8a6a4a"));
    o.push(S("arm", "Okuma koltuğu", "sofa", c.x1 - 0.6, c.y1 - 0.6, 180, 0.85, 0.85, 0.85, "#a8b89a"));
  } else if (kind === "kiler") {
    o.push(S("shelf", "Raf", "wardrobe", cx, c.y0 + 0.22, 0, Math.min(1.8, cw - 0.2), 0.4, 2.0, "#bfb3a0"));
  }
  return o;
}

function turned(specs: Spec[], c: Box, t: number): Spec[] {
  const mx2 = c.x0 + c.x1, my2 = c.y0 + c.y1;
  return specs.map((s0) => {
    const s = { ...s0 };
    if (t === 1 || t === 3) { s.x = mx2 - s.x; s.rot = (360 - s.rot) % 360; }
    if (t === 2 || t === 3) { s.y = my2 - s.y; s.rot = (540 - s.rot) % 360; }
    return s;
  });
}

/** eşyanın döndürülmüş köşe noktaları + iç örnekleri */
function samples(s: { x: number; y: number; rot: number; w: number; d: number }, pad = 0) {
  const a = (s.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const out: { x: number; y: number }[] = [];
  const nx = Math.max(2, Math.ceil(s.w / 0.15)), ny = Math.max(2, Math.ceil(s.d / 0.15));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      const lx = (i / nx - 0.5) * (s.w + pad), ly = (j / ny - 0.5) * (s.d + pad);
      out.push({ x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs });
    }
  return out;
}

/** kat duvarlarının baskın açısı (derece, 0–90): ev döndürülmüş olabilir */
function domAngle(fl: Floor) {
  let sx = 0, sy = 0;
  for (const w of fl.walls) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const a = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 4;
    sx += Math.cos(a) * L; sy += Math.sin(a) * L;
  }
  return Math.atan2(sy, sx) / 4;
}
const rotP = (p: { x: number; y: number }, a: number) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
/** katı −a kadar döndür (eksenlere hizalı çalışmak için) */
function alignFloor(fl: Floor, a: number): Floor {
  return {
    ...fl,
    walls: fl.walls.map((w) => ({ ...w, a: rotP(w.a, -a), b: rotP(w.b, -a) })),
    rooms: fl.rooms.map((r) => ({ ...r, seed: rotP(r.seed, -a) })),
    items: fl.items.map((it) => ({ ...it, ...rotP(it, -a), rot: it.rot - (a * 180) / Math.PI })),
  };
}
const unalign = (its: Item[], a: number) => its.map((it) => { const p = rotP(it, a); return { ...it, x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, rot: Math.round((((it.rot + (a * 180) / Math.PI) % 360) + 360) % 360) }; });

export function furnishRoom(fl0: Floor, roomId: string, uid: () => string): Item[] {
  const a = domAngle(fl0);
  const fl = alignFloor(fl0, a);
  const room = fl.rooms.find((r) => r.id === roomId);
  if (!room) return [];
  const kind = roomKind(room.name);
  if (!kind) return [];
  const ras = rasterize(fl.walls);
  const reg = regionAt(ras, room.seed);
  if (!reg || reg.open) return [];
  return unalign(place(fl, reg, kind, uid), a);
}

const DBG = typeof process !== "undefined" && !!process.env?.FDBG;
function maxRect(reg: Region): Box {
  const W = reg.w, H = reg.h, hist = new Int32Array(W);
  let best = 0, bb = { i0: 0, i1: 0, j0: 0, j1: 0 };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) hist[i] = reg.mask[j * W + i] ? hist[i] + 1 : 0;
    const st: number[] = [];
    for (let i = 0; i <= W; i++) {
      const h = i < W ? hist[i] : 0;
      while (st.length && hist[st[st.length - 1]] >= h) {
        const top = st.pop()!;
        const ht = hist[top];
        const left = st.length ? st[st.length - 1] + 1 : 0;
        const area = ht * (i - left);
        if (area > best) { best = area; bb = { i0: left, i1: i, j0: j - ht + 1, j1: j + 1 }; }
      }
      st.push(i);
    }
  }
  return { x0: reg.x0 + bb.i0 * reg.cell, x1: reg.x0 + bb.i1 * reg.cell, y0: reg.y0 + bb.j0 * reg.cell, y1: reg.y0 + bb.j1 * reg.cell };
}

const IMPORTANT = new Set(["sofa3", "bed2", "bed1", "counter120", "cooker", "sinkK", "fridge", "wc", "shower", "vanity", "table6", "table4", "kdesk"]);
function place(fl: Floor, reg: Region, kind: string, uid: () => string): Item[] {
  // bölgenin içindeki en büyük dikdörtgen (L odalarda ana kısım)
  const c = maxRect(reg);
  if (DBG) console.log("box", (c.x1 - c.x0).toFixed(2), (c.y1 - c.y0).toFixed(2));
  // kapı önü serbest bölgeler
  const doorZ: { x: number; y: number; r: number }[] = [];
  for (const o of fl.openings) {
    if (o.kind !== "door") continue;
    const w = fl.walls.find((q) => q.id === o.wall);
    if (!w) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    doorZ.push({ x: w.a.x + ((w.b.x - w.a.x) * o.pos) / L, y: w.a.y + ((w.b.y - w.a.y) * o.pos) / L, r: o.w / 2 + 0.4 });
  }
  const existing = fl.items.filter((it) => inRegion(reg, it));
  const ok = (s: Spec, placed: Spec[]) => {
    for (const p of samples(s, -0.08)) {
      if (!inRegion(reg, p)) { if (DBG) console.log(" out", s.name); return false; }
      if (doorZ.some((z) => Math.hypot(p.x - z.x, p.y - z.y) < z.r)) { if (DBG) console.log(" door", s.name); return false; }
    }
    if (s.shape === "rug") return true;
    const mine = samples(s, -0.1);
    const high = (x: { elev?: number }) => (x.elev ?? 0) > 1;
    for (const q of [...placed, ...existing]) {
      if ((q as Spec).shape === "rug") continue;
      if (high(s) !== high(q)) continue; // duvar dolabı ile yer eşyası üst üste olabilir
      const a = (-q.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      if (mine.some((p) => { const dx = p.x - q.x, dy = p.y - q.y; const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs; return Math.abs(lx) < q.w / 2 && Math.abs(ly) < q.d / 2; })) return false;
    }
    return true;
  };
  // bir eşya sığmazsa duvar boyunca / içeri doğru kaydırarak dene; bağlı eşyalar (sehpa, halı) kanepeyle birlikte kayar
  const NUDGE: [number, number][] = [[0, 0], [0.4, 0], [-0.4, 0], [0.8, 0], [-0.8, 0], [1.3, 0], [-1.3, 0], [1.9, 0], [-1.9, 0], [2.6, 0], [-2.6, 0], [3.3, 0], [-3.3, 0], [0, 0.3], [0, -0.3], [0.6, 0.3], [-0.6, 0.3]];
  const along = (s: Spec, dx: number, dy: number): Spec => {
    // kayma yönü eşyanın kendi eksenine göre (dx: duvar boyunca, dy: duvardan içeri)
    const a = (s.rot * Math.PI) / 180;
    return { ...s, x: s.x + dx * Math.cos(a) - dy * Math.sin(a), y: s.y + dx * Math.sin(a) + dy * Math.cos(a) };
  };
  const score = (pl: Spec[]) => pl.reduce((a, s) => a + (IMPORTANT.has(s.key) ? 3 : 1), 0);
  let best: Spec[] = [];
  for (let t = 0; t < 4; t++) {
    const placed: Spec[] = [];
    for (const s of turned(layout(kind, c), c, t)) {
      for (const [dx, dy] of NUDGE) {
        const q = along(s, dx, dy);
        if (ok(q, placed)) { placed.push(q); break; }
      }
    }
    if (score(placed) > score(best)) best = placed;
  }
  return best.map((s) => ({ ...s, id: uid(), elev: s.elev ?? 0 }));
}

/** kattaki eşyasız odaları doldur */
export function furnishFloor(fl0: Floor, uid: () => string): { items: Item[]; rooms: number } {
  const a = domAngle(fl0);
  const fl = alignFloor(fl0, a);
  const ras = rasterize(fl.walls);
  const out: Item[] = [];
  let rooms = 0;
  for (const room of fl.rooms) {
    const kind = roomKind(room.name);
    if (!kind) continue;
    const reg = regionAt(ras, room.seed);
    if (!reg || reg.open) continue;
    if (fl.items.some((it) => inRegion(reg, it))) continue; // dolu oda
    const its = place({ ...fl, items: [...fl.items, ...out] }, reg, kind, uid);
    if (its.length) { out.push(...its); rooms++; }
  }
  return { items: unalign(out, a), rooms };
}

/** oda türüne göre zemin kaplaması ve renk (çeşitlilik için sıra no ile) */
const LOOK: Record<string, [string, string[]][]> = {
  salon: [["parquet", ["#c89a64", "#a87a4c", "#d8b58a"]]],
  salonmutfak: [["parquet", ["#c89a64", "#b8865a"]]],
  yemek: [["parquet", ["#b8865a", "#c89a64"]]],
  yatak: [["parquet", ["#a87a4c", "#c89a64", "#8a6440"]], ["laminate", ["#b98a5c", "#d2b48c"]]],
  cocuk: [["laminate", ["#d2b48c", "#c7a77c"]], ["carpet", ["#cdbfa8", "#b8c6d6"]]],
  calisma: [["parquet", ["#8a6440", "#a87a4c"]]],
  mutfak: [["fayans", ["#e6e1d8", "#d9d4ca", "#cfd6d8"]]],
  banyo: [["fayans", ["#e6eef0", "#d6dfe3", "#e9e3da"]]],
  wc: [["fayans", ["#e6eef0", "#e9e3da"]]],
  kiler: [["concrete", ["#b9b6b0"]]],
};
export function roomLook(kind: string, i: number): { floor: string; floorColor: string } | null {
  const opts = LOOK[kind];
  if (!opts) return null;
  const [floor, cols] = opts[i % opts.length];
  return { floor, floorColor: cols[i % cols.length] };
}
/** kattaki odalara (kaplaması seçilmemişse) uygun zemin kaplaması ver */
export function dressRooms<T extends { name: string; floor?: string; floorColor?: string }>(rooms: T[], force = false): T[] {
  return rooms.map((r, i) => {
    const k = roomKind(r.name);
    const lk = k && roomLook(k, i);
    return lk && (force || !r.floor || r.floor === "none") ? { ...r, ...lk } : r;
  });
}
