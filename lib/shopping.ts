import type { FullData } from "./types";
import { inRegion, rasterize, regionAt } from "./rooms";
import { roomKind } from "./furnish";
import { LAMINATE_M2, P, TILE_M2, productsFor, type Product } from "./catalog";

export type Line = { img?: string; dims?: string; label: string; brand: Product["brand"]; model: string; qty: number; unit: number; total: number; url: string; note?: string };
export type RoomList = { floor: string; room: string; area: number; lines: Line[]; others: string[]; total: number };
export type Shopping = { rooms: RoomList[]; shared: Line[]; total: number; itemCount: number };

const add = (lines: Line[], p: Product, qty: number, note?: string) => {
  const packs = p.pack ? Math.ceil(qty / p.pack) : qty;
  const ex = lines.find((l) => l.model === p.model && l.brand === p.brand && l.label === p.name && l.note === note);
  if (ex) { ex.qty += packs; ex.total = Math.round(ex.qty * ex.unit * 100) / 100; return; }
  lines.push({ img: p.img, dims: p.dims, label: p.name, brand: p.brand, model: p.model, qty: packs, unit: p.price, total: Math.round(packs * p.price * 100) / 100, url: p.url, note: note ?? (p.pack ? `${p.pack}'li paket` : p.note) });
};

/** evdeki eşyaları oda oda gerçek ürünlere çevirir; zemin kaplaması ve kapılar da dahil */
export function shoppingList(full: FullData): Shopping {
  const rooms: RoomList[] = [];
  const shared: Line[] = [];
  let itemCount = 0;
  for (const fl of full.floors) {
    const ras = rasterize(fl.walls);
    const used = new Set<string>();
    for (const room of fl.rooms) {
      const reg = regionAt(ras, room.seed);
      if (!reg) continue;
      const kind = roomKind(room.name);
      const its = fl.items.filter((it) => inRegion(reg, it));
      its.forEach((i) => used.add(i.id));
      const groups = new Map<string, number>();
      for (const it of its) groups.set(it.key, (groups.get(it.key) ?? 0) + 1);
      const lines: Line[] = [], others: string[] = [];
      const otherNames = new Map<string, number>();
      for (const [key, n] of groups) {
        const ps = productsFor(key, kind);
        if (!ps.length) { const nm = its.find((i) => i.key === key)!.name; otherNames.set(nm, (otherNames.get(nm) ?? 0) + n); continue; }
        for (const { p, included } of ps) {
          if (included) { if (!lines.some((l) => l.note === included)) lines.push({ img: p.img, dims: p.dims, label: p.name, brand: p.brand, model: p.model, qty: 0, unit: 0, total: 0, url: p.url, note: included }); }
          else add(lines, p, n);
        }
      }
      for (const [nm, n] of otherNames) others.push(n > 1 ? `${nm} ×${n}` : nm);
      // zemin kaplaması
      const area = Math.round(reg.area * 10) / 10;
      if (room.floor === "parquet" || room.floor === "laminate") { const q = Math.ceil((area * 1.1) / LAMINATE_M2); lines.push({ img: P.laminate.img, label: P.laminate.name, brand: "Koçtaş", model: P.laminate.model, qty: q, unit: P.laminate.price, total: Math.round(q * P.laminate.price * 100) / 100, url: P.laminate.url, note: `${area} m² + %10 fire` }); }
      if (room.floor === "fayans") { const q = Math.ceil((area * 1.1) / TILE_M2); lines.push({ img: P.tile.img, dims: P.tile.dims, label: P.tile.name, brand: "Koçtaş", model: P.tile.model, qty: q, unit: P.tile.price, total: Math.round(q * P.tile.price * 100) / 100, url: P.tile.url, note: `${area} m² + %10 fire` }); }
      itemCount += its.length;
      rooms.push({ floor: fl.name, room: room.name, area, lines, others, total: Math.round(lines.reduce((a, l) => a + l.total, 0)) });
    }
  }
  // kapılar (tüm ev)
  let inner = 0, outer = 0, win = 0, special = 0;
  for (const fl of full.floors) for (const o of fl.openings) {
    if (o.kind === "window") win++;
    else if (o.style === "steel" || o.style === "steel2" || o.style === "steelwood") outer++;
    else if (o.style === "glass" || o.style === "glass1" || o.style === "glass2" || o.style === "slide") special++;
    else inner++;
  }
  if (outer) add(shared, P.doorOut, outer);
  if (inner) add(shared, P.doorIn, inner);
  if (special) shared.push({ label: `Cam / sürgülü kapı (${special} adet): Koçtaş'ta hazır ürün bulunamadı, ölçüye göre sipariş verilir`, brand: "Koçtaş", model: "—", qty: special, unit: 0, total: 0, url: "https://www.koctas.com.tr" });
  if (win) shared.push({ img: undefined, label: `Pencere (${win} adet): Koçtaş'ta hazır PVC pencere bulunamadı, ölçüye göre sipariş verilir`, brand: "Koçtaş", model: "—", qty: win, unit: 0, total: 0, url: "https://www.koctas.com.tr" });
  const total = rooms.reduce((a, r) => a + r.total, 0) + Math.round(shared.reduce((a, l) => a + l.total, 0));
  return { rooms, shared, total, itemCount };
}
