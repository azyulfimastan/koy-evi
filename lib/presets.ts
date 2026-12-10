import { addCornerWindow, addSalonLongWindow, salonCornerPoint } from "./cornerwin";
import { completeSite } from "./siteComplete";
import { generate, newId, wizardSpec, type LayoutCell, type RoomType, type WBalcony, type WRoom, type WSpec, type WWing } from "./wizard";
import { filletCorner } from "./fillet";
import type { EnvObj, FullData, Opening, Wall } from "./types";

/* Hazır tasarımlar: 14 × 10 m, 2 kat, alt ve üst kat aynı sistem.
   Her katta 10 × 4 salon-mutfak + 3 oda + ayrı banyo ve WC + ebeveyn banyosu; iç merdiven; üst katta 2 balkon. */

export type PresetSty = { look?: string; rail?: "glass" | "concglass" | "hbar" | "wood" | "solid"; porch: "none" | "col" | "arch"; pfull: boolean; proof: "flat" | "shed"; pcols: number; pdeco: boolean };
export type PresetDef = {
  id: number;
  /** köşe cam: kat, köşe noktası, iki duvardaki uzunluk, denizlik, yükseklik */
  cornerWin?: { floor: number; corner: "salon" | "NE" | "SE" | "SW" | "NW"; size: [number, number]; sill: number; h: number }[];
  /** salonun ön duvarında boydan boya cam (kat) */
  longWin?: { floor: number; sill: number; h: number }[];
  name: string;
  /** kart altı kısa açıklama */
  desc: string;
  /** üç odanın seçilen ölçüleri (nominal) */
  combo: string;
  /** üç odanın plandaki gerçek ölçüleri */
  rooms: { name: string; w: number; d: number }[];
  ext: string;
  spec: WSpec;
  sty: PresetSty;
  garden: GardenKind;
  /** odanın yan duvarında çıkma: dikdörtgen ya da oval */
  bay?: { kind: "rect" | "oval"; out: number };
  /** her katın alanı (m²), balkon ve sundurma hariç */
  area?: { a0: number; a1: number };
  /** bitmiş ev: arsa çiti, kapılar, garaj, hobi yeri hazır gelir */
  complete?: boolean;
};
type GardenKind = "klasik" | "agac" | "cay" | "genis";

const SIZES: Record<string, [number, number]> = { A: [5, 5], B: [6, 4], C: [5, 4], D: [5.5, 5.5], E: [5.5, 4.5] };
const COMBOS = ["ABC", "ABD", "ABE", "ACD", "ACE", "ADE", "BCD", "BCE", "BDE", "CDE"];
const W = 14, D = 10, BAND = 6, SAL = 4, SW = 10;
const r1 = (v: number) => Math.round(v * 10) / 10;
const lab = (k: string) => `${SIZES[k][0]}x${SIZES[k][1]}`.replace(/\./g, ",");

type Ext = { name: string; sty: PresetSty; wing?: "kis" | "cay" | "garaj"; garden: GardenKind };
const EXTS: Ext[] = [
  { name: "Kemerli geniş sundurma", sty: { porch: "arch", pfull: true, proof: "shed", pcols: 0, pdeco: true }, garden: "klasik" },
  { name: "2 direkli küçük sundurma", sty: { porch: "col", pfull: false, proof: "flat", pcols: 2, pdeco: true }, garden: "agac" },
  { name: "4 direkli geniş sundurma", sty: { porch: "col", pfull: true, proof: "flat", pcols: 4, pdeco: true }, garden: "genis" },
  { name: "Kış bahçeli, 2 direkli sundurma", sty: { porch: "col", pfull: false, proof: "shed", pcols: 2, pdeco: true }, wing: "kis", garden: "klasik" },
  { name: "Yan garajlı, kemerli sundurma", sty: { porch: "arch", pfull: false, proof: "shed", pcols: 0, pdeco: true }, wing: "garaj", garden: "agac" },
  { name: "Çay bahçeli, direkli sundurma", sty: { porch: "col", pfull: true, proof: "shed", pcols: 4, pdeco: true }, wing: "cay", garden: "cay" },
  // 7-10: internetteki örneklerden (üst balkonu taşıyan sütunlu sundurma, sade giriş, yan garaj, kış bahçesi) esinlenen ek seçenekler
  { name: "6 direkli uzun sundurma (üstü balkon)", sty: { porch: "col", pfull: true, proof: "flat", pcols: 6, pdeco: true }, garden: "genis" },
  { name: "Sade giriş (sundurmasız)", sty: { porch: "none", pfull: false, proof: "flat", pcols: 0, pdeco: false }, garden: "agac" },
  { name: "Yan garajlı, direkli sundurma", sty: { porch: "col", pfull: false, proof: "flat", pcols: 2, pdeco: true }, wing: "garaj", garden: "klasik" },
  { name: "Kış bahçeli, kemerli geniş sundurma", sty: { porch: "arch", pfull: true, proof: "shed", pcols: 0, pdeco: true }, wing: "kis", garden: "cay" },
  // 11-12: girişi küçük, yan çıkıntılı/öne çıkıntılı evlerle uyumlu (tüm cepheyi kaplamayan) sundurmalar
  { name: "Kemerli küçük giriş sundurması", sty: { porch: "arch", pfull: false, proof: "flat", pcols: 0, pdeco: true }, garden: "agac" },
  { name: "2 direkli giriş sundurması", sty: { porch: "col", pfull: false, proof: "shed", pcols: 2, pdeco: false }, garden: "cay" },
];
/** geometrik şekiller: ön ya da yan çıkıntılar (L, T, U, Z). side E = giriş holü tarafı (mirror'da W) */
type GeoWing = { side: "S" | "E" | "W"; align: number; w: number; d: number; r: [RoomType, RoomType]; /** yalnız üst katta: alt kat girintili, üst kat çıkıntı (konsol) */ up?: boolean };
const GEOS: { name: string; wings: GeoWing[] }[] = [
  { name: "T şekli, ortada ön çıkıntı", wings: [{ side: "S", align: 0.29, w: 4.5, d: 2.6, r: ["kisbahcesi", "calisma"] }] },
  { name: "L şekli, köşede ön çıkıntı", wings: [{ side: "S", align: 0, w: 4.5, d: 3, r: ["caybahcesi", "calisma"] }] },
  { name: "U şekli, iki ön çıkıntı", wings: [{ side: "S", align: 0, w: 3.4, d: 2.4, r: ["calisma", "calisma"] }, { side: "S", align: 0.6226, w: 3.4, d: 2.4, r: ["kisbahcesi", "calisma"] }] },
  { name: "Yan çıkıntı (yatak odası tarafı)", wings: [{ side: "E", align: 0.375, w: 3.4, d: 3.6, r: ["calisma", "calisma"] }] },
  { name: "Z şekli, ön ve yan çıkıntı", wings: [{ side: "S", align: 0, w: 4, d: 2.8, r: ["kisbahcesi", "calisma"] }, { side: "E", align: 0.375, w: 3.4, d: 3.6, r: ["calisma", "calisma"] }] },
  { name: "Üst kat önde çıkıntılı (konsol)", wings: [{ side: "S", align: 0.1, w: 7, d: 2.2, r: ["calisma", "calisma"], up: true }] },
  { name: "Üst kat yanda çıkıntılı (konsol)", wings: [{ side: "E", align: 0.375, w: 2.4, d: 3.6, r: ["calisma", "calisma"], up: true }] },
  { name: "Üst kat iki yana çıkıntılı (konsol)", wings: [{ side: "E", align: 0.375, w: 2.4, d: 3.6, r: ["calisma", "calisma"], up: true }, { side: "W", align: 0.375, w: 2.4, d: 3.6, r: ["calisma", "calisma"], up: true }] },
  { name: "Üst kat öne ve yana çıkıntılı (konsol)", wings: [{ side: "S", align: 0.05, w: 5.5, d: 2, r: ["calisma", "calisma"], up: true }, { side: "E", align: 0.375, w: 2.4, d: 3.6, r: ["calisma", "calisma"], up: true }] },
  { name: "Geniş ön çıkıntı", wings: [{ side: "S", align: 0.1, w: 8, d: 2, r: ["kisbahcesi", "calisma"] }] },
];
const GEO_EXT = [1, 7, 10, 11];
/** 23-100. tasarımlar için çatı ve dış görünüm çeşitleri */
const ROOFS: { k: WSpec["roof"]; pitch: number; name: string }[] = [
  { k: "hip", pitch: 25, name: "Kırma çatı" }, { k: "gable", pitch: 30, name: "Beşik çatı" }, { k: "halfhip", pitch: 28, name: "Yarım kırma çatı" },
  { k: "mansard", pitch: 30, name: "Mansart çatı" }, { k: "shed", pitch: 12, name: "Tek eğimli çatı" }, { k: "flat", pitch: 0, name: "Düz çatı" },
];
const LOOKS = ["ustahsap", "modern", "koyu", "tas", "koy"];
const BALC_S: [number, number][] = [[3.6, 1.5], [5, 1.5], [6.4, 1.5]];

/** yerleşim ölçüleri (varsayılan: ilk 100 tasarımın 14 × 10 m planı) */
type Geom = { W: number; D: number; SAL: number; LW: number; COL: number; HOLD: number; BAN: number; ENS: number; STRIP: number; master?: number };
const G0: Geom = { W: 14, D: 10, SAL: 4, LW: 4, COL: 3.2, HOLD: 2.6, BAN: 2.0, ENS: 2.4, STRIP: 0 };

/** bir katın hücreleri (sol-üst orijin, y aşağı = ön cephe).
    Önde: salon + 4 m genişliğinde ortak giriş/merdiven holü (her daire kapısı buraya açılır).
    Arkada: oda, oda, [hol + banyo + WC sütunu], oda. STRIP > 0: sütunun solundaki iki oda ortak dar koridora açılır
    (hiçbir oda başka odanın içinden geçilmez); ebeveyn odası sütunun sağında. */
function floorCells(fi: number, o: { w: number[]; mirror: boolean; g?: Partial<Geom> }): LayoutCell[] {
  const g: Geom = { ...G0, ...(o.g ?? {}) };
  const { W, D, COL, HOLD, BAN, ENS, STRIP } = g;
  const SW = W - g.LW, BAND = D - g.SAL;
  const [w1, w2, w3] = o.w;
  const xb = w1 + w2;
  const cells: LayoutCell[] = [];
  cells.push({ x0: 0, y0: BAND, x1: SW, y1: D, type: "salonmutfak", name: "Salon ve mutfak" });
  cells.push({ x0: SW, y0: BAND, x1: W, y1: D, type: "hol", name: fi === 0 ? "Giriş ve merdiven holü" : "Merdiven sahanlığı", hub: true });
  cells.push({ x0: xb, y0: BAND - HOLD, x1: xb + COL, y1: BAND, type: "hol", name: "Hol" });
  cells.push({ x0: xb, y0: 0, x1: xb + BAN, y1: BAND - HOLD, type: "banyo", name: "Banyo" });
  cells.push({ x0: xb + BAN, y0: 0, x1: xb + COL, y1: BAND - HOLD, type: "wc", name: "WC" });
  if (STRIP > 0) cells.push({ x0: 0, y0: BAND - STRIP, x1: xb, y1: BAND, type: "hol", name: "Koridor" });
  const xs = [0, w1, xb, xb + COL, W];
  const spans: [number, number][] = [[xs[0], xs[1]], [xs[1], xs[2]], [xs[3], xs[4]]];
  const master = g.master ?? [w1, w2, w3].indexOf(Math.max(w1, w2, w3));
  let k = 2;
  spans.forEach(([x0, x1], i) => {
    if (i === master) {
      const w = x1 - x0;
      let bw = w >= 4.8 ? 2.6 : 2.2;
      if (g.ENS !== G0.ENS && w >= 3.2) bw = w >= 4.2 ? 2.4 : 2.0;
      if (w - bw < (g.ENS !== G0.ENS ? 1.1 : 1.6)) bw = w;
      const bathWest = i === 0;
      const bx0 = bathWest ? x0 : x1 - bw, bx1 = bathWest ? x0 + bw : x1;
      cells.push({ x0, y0: ENS, x1, y1: BAND, type: "yatak", name: "Ebeveyn yatak odası" });
      cells.push({ x0: bx0, y0: 0, x1: bx1, y1: ENS, type: "ebeveyn", name: "Ebv. banyo" });
      if (w - bw >= 1.0) cells.push({ x0: bathWest ? bx1 : x0, y0: 0, x1: bathWest ? x1 : bx0, y1: ENS, type: "giyinme", name: "Giyinme" });
    } else {
      cells.push({ x0, y0: 0, x1, y1: STRIP > 0 && i < 2 ? BAND - STRIP : BAND, type: "cocuk", name: `Yatak odası ${k++}` });
    }
  });
  if (!o.mirror) return cells;
  return cells.map((c) => ({ ...c, x0: W - c.x1, x1: W - c.x0 }));
}

/** 21. ve 22. tasarım: yan odada çıkma (dikdörtgen / oval) */
const BAYS: Record<number, { kind: "rect" | "oval"; ext: number }> = {
  20: { kind: "rect", ext: 0 }, 21: { kind: "oval", ext: 2 },
  27: { kind: "rect", ext: 1 }, 33: { kind: "oval", ext: 7 }, 39: { kind: "rect", ext: 6 }, 45: { kind: "oval", ext: 0 }, 51: { kind: "rect", ext: 2 }, 57: { kind: "oval", ext: 7 },
  63: { kind: "oval", ext: 3 }, 69: { kind: "rect", ext: 8 }, 75: { kind: "oval", ext: 4 }, 81: { kind: "rect", ext: 9 }, 87: { kind: "oval", ext: 5 }, 93: { kind: "rect", ext: 3 }, 99: { kind: "oval", ext: 1 },
};
/** Seçilen 10 dış tasarım (eski numaralar, sıfırdan): 123, 88, 38, 25, 69, 5, 112, 119, 24, 31 */
const KEEP = [122, 87, 37, 24, 68, 4, 111, 118, 23, 30];
export const PRESET_COUNT = KEEP.length + 1 + 9;

function makePreset(i: number): PresetDef {
  if (i === 121) return make122();
  if (i === 122) return make123();
  if (i >= 100) return makeNew(i - 100);
  const j = i - 22; // 22'den sonrakiler: çatı, görünüm, balkon ve sundurma çeşitleri
  const more = j >= 0;
  const gen = more ? Math.floor(j / 30) : 0;
  const combo = more ? COMBOS[(j * 3 + 1) % 10] : COMBOS[i % 10];
  const bayDef = BAYS[i];
  const geo = more && !bayDef && i % 3 === 1 ? GEOS[Math.floor(i / 3) % GEOS.length] : null;
  const ext = EXTS[geo ? GEO_EXT[(Math.floor(i / 3) + Math.floor(i / 60)) % 4] : bayDef ? bayDef.ext : more ? (j + gen * 3) % 10 : i % 6];
  const mirror = bayDef ? false : i % 2 === 1;
  const roofDef = more ? ROOFS[j % 6] : ROOFS[0];
  const look = more ? LOOKS[(j + gen * 2) % 5] : undefined;
  const balS = more ? BALC_S[(j + gen) % 3] : BALC_S[0];
    // oda sırası: kombinasyonun harflerini döndür
  const rot = more ? (j + 1) % 3 : i % 3;
  const keys = [0, 1, 2].map((k) => combo[(k + rot) % 3]);
  const areas = keys.map((k) => SIZES[k][0] * SIZES[k][1]);
  const sum = areas[0] + areas[1] + areas[2];
  const avail = W - 3.2; // 3,2 m: hol + banyo + WC sütunu
  // oda genişlikleri alanla orantılı, en az 3,4 m
  let raw = areas.map((a) => (avail * a) / sum);
  for (let it = 0; it < 3; it++) {
    const low = raw.map((v) => v < 3.4);
    const fixed = low.reduce((t, l) => t + (l ? 3.4 : 0), 0);
    const freeSum = raw.reduce((t, v, k) => t + (low[k] ? 0 : v), 0) || 1;
    raw = raw.map((v, k) => (low[k] ? 3.4 : (v * (avail - fixed)) / freeSum));
  }
  const w1 = r1(raw[0]), w2 = r1(raw[1]);
  const ws = [w1, w2, r1(avail - w1 - w2)];
  const cells = (fi: number) => floorCells(fi, { w: ws, mirror });
  // ortak merdiven holü 4x4: giriş kapısı ve merdiven yan yana
  const stair = { x: mirror ? 1.05 : W - 1.05, y: BAND + 2, rot: 0, mirror };
  const entryX = mirror ? 2.9 : 11.1;

  const base = wizardSpec();
  const wRoom = (type: RoomType, w: number, d: number, block = 1): WRoom => ({ id: newId(), type, w, d, block });
  let wings: WWing[] = [];
  let rooms: WRoom[][] = [[], []];
  const BAY_OUT = 1.8, BAY_D = 3.6;
  if (bayDef) {
    // doğu (sağ) duvarda arka oda sırasının ortasında çıkma
    wings = [{ id: newId(), to: 0, side: "E", align: 1.2 / (D - BAY_D), w: BAY_OUT, d: BAY_D }];
    rooms = [[wRoom("cocuk", BAY_OUT, BAY_D)], [wRoom("cocuk", BAY_OUT, BAY_D)]];
  } else if (geo) {
    geo.wings.forEach((g, k) => {
      const flip = (side: "E" | "W") => (mirror ? (side === "E" ? "W" : "E") : side);
      wings.push({ id: newId(), to: 0, side: g.side === "S" ? "S" : flip(g.side), align: g.side !== "S" || !mirror ? g.align : r1(1 - g.align), w: g.w, d: g.d, upper: g.up });
      if (!g.up) rooms[0].push(wRoom(g.r[0], g.w, g.d, k + 1));
      rooms[1].push(wRoom(g.r[1], g.w, g.d, k + 1));
    });
  } else if (ext.wing === "kis") {
    wings = [{ id: newId(), to: 0, side: "S", align: mirror ? 0.4 : 0.6, w: 4, d: 3.2 }];
    rooms = [[wRoom("kisbahcesi", 4, 3.2)], [wRoom("calisma", 4, 3.2)]];
  } else if (ext.wing === "cay") {
    wings = [{ id: newId(), to: 0, side: "S", align: mirror ? 0.4 : 0.6, w: 4.5, d: 3.4 }];
    rooms = [[wRoom("caybahcesi", 4.5, 3.4)], [wRoom("calisma", 4.5, 3.4)]];
  } else if (ext.wing === "garaj") {
    wings = [{ id: newId(), to: 0, side: mirror ? "E" : "W", align: 1, w: 3.6, d: 6 }];
    rooms = [[wRoom("garaj", 3.6, 6)], [wRoom("depo", 3.6, 6)]];
  }
  const balconies: WBalcony[] = [
    { id: newId(), floor: 1, side: "S", w: balS[0], d: balS[1] },
    { id: newId(), floor: 1, side: bayDef ? "W" : mirror ? "W" : "E", w: 3, d: 1.5 },
  ];
  const spec: WSpec = {
    ...base,
    plotW: 30, plotD: 40, autoSize: false, houseW: W, houseD: D, floors: 2, corridor: false, innerStair: true,
    roof: roofDef.k, pitch: roofDef.pitch, plinth: 0.45, entrySide: "S", entryStair: true, upperExt: false, furnish: false,
    shape: "rect", wings, rooms, balconies,
    layout: [cells(0), cells(1)], layoutStair: stair, layoutEntryX: entryX, apartments: true,
  };
  const info = [0, 1, 2].map((k) => ({ name: k === ws.indexOf(Math.max(...ws)) ? "Ebeveyn" : "Yatak odası", w: ws[k], d: BAND }));
  const nice = (v: number) => String(r1(v)).replace(".", ",");
  return {
    id: i + 1,
    name: `Tasarım ${i + 1}`,
    combo: keys.map(lab).join(" + "),
    desc: `Salon 10x4 · ${info.map((r) => `${nice(r.w)}x${nice(r.d)}`).join(" · ")}`,
    rooms: info,
    ext: (bayDef ? `${bayDef.kind === "oval" ? "Oval" : "Dikdörtgen"} çıkmalı oda, ${ext.name.toLowerCase()}` : ext.name) + (geo ? " · " + geo.name : "") + (more ? " · " + roofDef.name : ""),
    bay: bayDef ? { kind: bayDef.kind, out: BAY_OUT } : undefined,
    spec,
    sty: look ? { ...ext.sty, look } : ext.sty,
    garden: ext.garden,
  };
}

/* ---- 101-120: 120 m² iki katlı evler (3 oda + salon, ayrı banyo/WC, ebeveyn banyosu) ---- */
type NWing = { side: "S" | "M" | "C"; /* M: ebeveyn odası tarafı, C: çocuk odaları tarafı */ align: number; w: number; d: number; r: [RoomType, RoomType]; up?: boolean };
type NSpec = {
  g: Partial<Geom> & { W: number; D: number; SAL: number };
  w: [number, number, number];
  mirror: boolean;
  /** EXTS sırası (sundurma), çatı, dış görünüm, balkon boyu */
  ext: number; roof: number; look: number; bal: number;
  wings?: NWing[];
  bay?: { kind: "rect" | "oval"; d: number; y0: number };
  shape: string;
  /** bitmiş ev: çit, kapılar, garaj, hobi yeri */
  complete?: boolean;
  /** yeni modern tasarımlar: köşe cam (salon köşesi), salonda boydan boya cam, korkuluk, çatı eğimi, bahçe, not */
  cw?: [number, number]; lw?: boolean; rail?: PresetSty["rail"]; pitch?: number; garden?: GardenKind; note?: string; apt?: boolean;
};
const A = (n: number) => String(r1(n)).replace(".", ",");
const NEW: NSpec[] = [
  // 101-110: iki daire, her kat 120 m²; salon ölçüleri her tasarımda farklı
  { g: { W: 14.2, D: 8.5, SAL: 3.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 4.4], mirror: false, ext: 1, roof: 0, look: 0, bal: 0, shape: "Geniş salonlu, koridorlu" },
  { g: { W: 13.6, D: 8.9, SAL: 3.9, COL: 3.0, BAN: 1.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 4.0], mirror: true, ext: 7, roof: 1, look: 2, bal: 1, shape: "Kompakt, koridorlu" },
  { g: { W: 13.2, D: 9.1, SAL: 3.8, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: false, ext: 10, roof: 2, look: 4, bal: 2, shape: "Derin ve dar plan" },
  { g: { W: 15, D: 8, SAL: 3.6, STRIP: 1.2, ENS: 1.9 }, w: [3.5, 3.5, 4.8], mirror: true, ext: 11, roof: 3, look: 1, bal: 0, shape: "Uzun cepheli plan" },
  { g: { W: 12.8, D: 9.4, SAL: 4, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: false, ext: 0, roof: 4, look: 3, bal: 1, shape: "Dar cepheli, derin salon" },
  { g: { W: 14, D: 8.6, SAL: 3.8, STRIP: 1.2, ENS: 2.0 }, w: [3.4, 3.4, 4.0], mirror: true, ext: 2, roof: 5, look: 0, bal: 2, shape: "Dengeli plan" },
  { g: { W: 13.4, D: 9, SAL: 3.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: false, ext: 6, roof: 0, look: 1, bal: 0, shape: "Üst balkonu taşıyan sütunlu" },
  { g: { W: 14.6, D: 8.25, SAL: 3.7, STRIP: 1.2, ENS: 1.9 }, w: [3.4, 3.4, 4.6], mirror: true, ext: 1, roof: 1, look: 4, bal: 1, shape: "Geniş ebeveyn odalı" },
  { g: { W: 13.8, D: 8.8, SAL: 3.8, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.4, 3.9], mirror: false, ext: 7, roof: 2, look: 2, bal: 2, shape: "Sade ve geniş cephe" },
  { g: { W: 12.9, D: 9.35, SAL: 4, COL: 2.9, BAN: 1.8, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: true, ext: 10, roof: 3, look: 3, bal: 0, shape: "Derin salonlu" },
  // 111-120: serbest tasarımlar, her kat 120-125 m²
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: false, ext: 1, roof: 0, look: 0, bal: 1, wings: [{ side: "S", align: 0.2, w: 3.2, d: 3, r: ["kisbahcesi", "calisma"] }], shape: "Öne çıkan kış bahçeli" },
  { g: { W: 13.2, D: 8.8, SAL: 3.8, COL: 3.0, BAN: 1.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: true, ext: 7, roof: 1, look: 4, bal: 0, bay: { kind: "rect", d: 3.2, y0: 0.3 }, shape: "Dikdörtgen çıkmalı yatak odası" },
  { g: { W: 13.2, D: 8.8, SAL: 3.8, COL: 3.0, BAN: 1.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: true, ext: 11, roof: 2, look: 2, bal: 2, bay: { kind: "oval", d: 3.2, y0: 0.3 }, shape: "Oval çıkmalı yatak odası" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: false, ext: 10, roof: 0, look: 3, bal: 1, wings: [{ side: "S", align: 0.2, w: 3, d: 3, r: ["caybahcesi", "calisma"] }, { side: "M", align: 0.38, w: 2.2, d: 2, r: ["calisma", "calisma"], up: true }], shape: "Çay bahçeli, üst katı yana çıkıntılı (konsol)" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: true, ext: 1, roof: 5, look: 1, bal: 2, wings: [{ side: "C", align: 0.05, w: 3, d: 3.4, r: ["calisma", "calisma"] }], shape: "L şekli, yan çıkıntılı" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: false, ext: 11, roof: 3, look: 4, bal: 0, wings: [{ side: "S", align: 0.04, w: 2.4, d: 2.2, r: ["calisma", "calisma"] }, { side: "S", align: 0.54, w: 2.4, d: 2.2, r: ["kisbahcesi", "calisma"] }], shape: "U şekli, iki ön çıkıntı" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: true, ext: 7, roof: 2, look: 2, bal: 1, wings: [{ side: "S", align: 0.27, w: 4, d: 2.4, r: ["kisbahcesi", "calisma"] }], shape: "T şekli, ortada ön çıkıntı" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: true, ext: 10, roof: 3, look: 1, bal: 1, wings: [{ side: "S", align: 0.27, w: 3.4, d: 2.6, r: ["caybahcesi", "calisma"] }], shape: "Çay bahçeli, tuğla-taş görünüm" },
  { g: { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.4], mirror: true, ext: 1, roof: 4, look: 4, bal: 2, bay: { kind: "oval", d: 3.2, y0: 0.3 }, wings: [{ side: "S", align: 0.2, w: 2.6, d: 2, r: ["kisbahcesi", "calisma"] }], shape: "Oval çıkmalı, kış bahçeli" },
  { g: { W: 13.4, D: 9, SAL: 3.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: false, ext: 6, roof: 0, look: 3, bal: 0, wings: [{ side: "M", align: 0.36, w: 2.4, d: 1.8, r: ["calisma", "calisma"], up: true }], shape: "Üst katı yana çıkıntılı (konsol)" },
  // 121: bitmiş ev (krem sıva + ahşap üst kat, cam balkon, kemerli sundurma) + çitli arsa, kapılar, garaj, hobi yeri
  { g: { W: 13.4, D: 9, SAL: 3.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: false, ext: 0, roof: 0, look: 0, bal: 1, complete: true, shape: "Bitmiş ev: çitli arsa, sürgülü kapılı garaj, hobi yeri" },
];

function makeNew(n: number): PresetDef {
  return buildNew(NEW[n], 101 + n, n < 10);
}
function buildNew(sp: NSpec, id: number, twoFlats: boolean): PresetDef {
  const g: Geom = { ...G0, ...sp.g };
  const { W, D } = g;
  const roofDef = ROOFS[sp.roof];
  const ext = EXTS[sp.ext];
  const mirror = sp.mirror;
  const [w1, w2, w3] = sp.w;
  const cells = (fi: number) => floorCells(fi, { w: [w1, w2, w3], mirror, g });
  const stair = { x: mirror ? 1.05 : W - 1.05, y: D - g.SAL + g.SAL / 2, rot: 0, mirror };
  const entryX = mirror ? 2.9 : W - 2.9;
  const base = wizardSpec();
  const wRoom = (type: RoomType, w: number, d: number, block: number): WRoom => ({ id: newId(), type, w, d, block });
  const wings: WWing[] = [];
  const rooms: WRoom[][] = [[], []];
  let area0 = W * D, area1 = W * D;
  let bay: PresetDef["bay"];
  const BAY_OUT = 1.8;
  if (sp.bay) {
    const bd = sp.bay.d;
    wings.push({ id: newId(), to: 0, side: "E", align: sp.bay.y0 / (D - bd), w: BAY_OUT, d: bd });
    rooms[0].push(wRoom("cocuk", BAY_OUT, bd, 1));
    rooms[1].push(wRoom("cocuk", BAY_OUT, bd, 1));
    const a = sp.bay.kind === "oval" ? (Math.PI / 2) * BAY_OUT * (bd / 2) : BAY_OUT * bd;
    area0 += a; area1 += a;
    bay = { kind: sp.bay.kind, out: BAY_OUT };
  }
  (sp.wings ?? []).forEach((q) => {
    const bi = wings.length + 1;
    wings.push({ id: newId(), to: 0, side: q.side === "S" ? "S" : (q.side === "M") === mirror ? "W" : "E", align: q.side !== "S" || !mirror ? q.align : r1(1 - q.align), w: q.w, d: q.d, upper: q.up });
    if (!q.up) { rooms[0].push(wRoom(q.r[0], q.w, q.d, bi)); area0 += q.w * q.d; }
    rooms[1].push(wRoom(q.r[1], q.w, q.d, bi));
    area1 += q.w * q.d;
  });
  const balS = BALC_S[sp.bal];
  const balconies: WBalcony[] = [
    { id: newId(), floor: 1, side: "S", w: balS[0], d: balS[1] },
    { id: newId(), floor: 1, side: mirror ? "W" : "E", w: 3, d: 1.5 },
  ];
  const spec: WSpec = {
    ...base,
    plotW: 30, plotD: 40, autoSize: false, houseW: W, houseD: D, floors: 2, corridor: false, innerStair: true,
    roof: roofDef.k, pitch: sp.pitch ?? roofDef.pitch, plinth: 0.45, entrySide: "S", entryStair: true, upperExt: false, furnish: false,
    shape: "rect", wings, rooms, balconies,
    layout: [cells(0), cells(1)], layoutStair: stair, layoutEntryX: entryX, apartments: true,
  };
  const widths = [w1, w2, w3];
  const mi = g.master ?? widths.indexOf(Math.max(...widths));
  const BAND = D - g.SAL;
  const info = [0, 1, 2].map((k) => ({ name: k === mi ? "Ebeveyn" : "Yatak odası", w: widths[k], d: BAND }));
  const a0 = Math.round(area0 * 10) / 10, a1 = Math.round(area1 * 10) / 10;
  const same = Math.abs(a0 - a1) < 0.05;
  return {
    id,
    name: `Tasarım ${id}`,
    combo: `${A(W)} × ${A(D)} m`,
    desc: `${same ? `Her kat ${A(a0)} m²` : `Alt ${A(a0)} · üst ${A(a1)} m²`} · Salon ${A(W - g.LW)}x${A(g.SAL)} · ${info.map((r) => `${A(r.w)}x${A(r.d)}`).join(" · ")}`,
    rooms: info,
    ext: `${twoFlats ? "2 daire, " : ""}${sp.shape} · ${ext.name} · ${roofDef.name}${sp.note ? " · " + sp.note : ""}`,
    complete: sp.complete,
    bay,
    spec,
    sty: { ...ext.sty, look: LOOKS[sp.look], ...(sp.rail ? { rail: sp.rail } : {}) },
    garden: sp.garden ?? ext.garden,
    area: { a0, a1 },
    ...(sp.cw ? { cornerWin: [{ floor: 0, corner: "salon" as const, size: sp.cw, sill: 0.45, h: 1.95 }] } : {}),
    ...(sp.lw ? { longWin: [{ floor: 0, sill: 0.3, h: 2.1 }] } : {}),
  };
}

/* 122: ortada L biçimli hol; arkada 3 yatak odası, ebeveyn banyosu (odadan), ortak banyo + WC (holden); önde 10 × 4 salon-mutfak,
   sağ önde giriş holü + ayrı U merdiven kovası. 14 × 10 m, iki kat (alt ve üst kat aynı düzen). */
function plan122(fi: number): LayoutCell[] {
  const hol = (x0: number, y0: number, x1: number, y1: number, hub = false): LayoutCell => ({ x0, y0, x1, y1, type: "hol", name: hub ? "Hol" : "Hol (kol)", open: "hol", hub: hub || undefined });
  return [
    { x0: 0, y0: 0, x1: 5.3, y1: 4.1, type: "yatak", name: "Ebeveyn yatak odası" },
    { x0: 5.3, y0: 0, x1: 9.7, y1: 2.9, type: "yatak", name: "Yatak odası" },
    { x0: 9.7, y0: 0, x1: 14, y1: 3.7, type: "yatak", name: "Yatak odası 2" },
    // ebeveyn banyosu ebeveyn odasından, ortak banyo holden açılır
    { x0: 0, y0: 4.1, x1: 2.6, y1: 6.1, type: "ebeveyn", name: "Ebv. banyo" },
    { x0: 2.6, y0: 4.1, x1: 5.3, y1: 6.1, type: "banyo", name: "Banyo" },
    hol(5.3, 2.9, 9.7, 6.1, true), hol(9.7, 3.7, 11.6, 6.1), hol(11.6, 4.9, 14, 6.1),
    { x0: 11.6, y0: 3.7, x1: 14, y1: 4.9, type: "wc", name: "WC" },
    // giriş holü salondan önce: dış kapı oraya konur; salona ayrıca doğrudan kapısı var
    { x0: 9.7, y0: 6.1, x1: 11.6, y1: 10, type: "hol", name: fi === 0 ? "Giriş" : "Kat holü", link: "gs" },
    { x0: 11.6, y0: 6.1, x1: 14, y1: 10, type: "hol", name: fi === 0 ? "Merdiven" : "Sahanlık" },
    { x0: 0, y0: 6.1, x1: 9.7, y1: 10, type: "salonmutfak", name: "Salon ve mutfak", link: "gs" },
  ];
}
function make122(): PresetDef {
  const ext = EXTS[11];
  const base = wizardSpec();
  const spec: WSpec = {
    ...base,
    plotW: 30, plotD: 40, autoSize: false, houseW: 14, houseD: 10, floors: 2, corridor: false, innerStair: true, apartments: false,
    roof: "hip", pitch: 25, plinth: 0.45, entrySide: "S", entryStair: true, upperExt: false, furnish: false,
    shape: "rect", wings: [], rooms: [[], []],
    balconies: [{ id: newId(), floor: 1, side: "S", w: 5, d: 1.5 }, { id: newId(), floor: 1, side: "W", w: 3, d: 1.5 }],
    layout: [plan122(0), plan122(1)], layoutStair: { x: 12.8, y: 8.05, rot: 0, mirror: false },
  };
  return {
    id: 122,
    name: "Tasarım 122",
    combo: "5,3x4,1 + 4,4x2,9 + 4,3x3,7",
    desc: "Ortada hol · Salon 9,7x3,9 (girişten doğrudan) · 3 yatak odası · ebeveyn banyo + banyo + WC · U merdiven",
    rooms: [{ name: "Ebeveyn", w: 5.3, d: 4.1 }, { name: "Yatak odası", w: 4.4, d: 2.9 }, { name: "Yatak odası", w: 4.3, d: 3.7 }],
    ext: `Ortada L biçimli hol (ucunda pencere), ayrı merdiven kovası · ${ext.name} · Kırma çatı`,
    spec,
    sty: { ...ext.sty, look: LOOKS[3] },
    garden: ext.garden,
    area: { a0: 140, a1: 140 },
  };
}

/* 11: örnek tasarım — 15,3 × 10,6 m, iki kat. Doğuda 4,5 × 10 salon-mutfak şeridi (üstü çatılı teras); batıda zeminde 6×4 yatak odası,
   4,5×4,5 misafir odası, giriş + hol + U merdiven, banyo ve WC; üst katta 5,5×5,5 ebeveyn, 4,5×4,5 çocuk odası, hol, banyo, WC, balkon. */
function plan11(fi: number): LayoutCell[] {
  const hol = (x0: number, y0: number, x1: number, y1: number, name: string, hub = false): LayoutCell => ({ x0, y0, x1, y1, type: "hol", name, open: "hol", hub: hub || undefined });
  const c = (x0: number, y0: number, x1: number, y1: number, type: LayoutCell["type"], name: string): LayoutCell => ({ x0, y0, x1, y1, type, name });
  if (fi === 0) {
    return [
      c(0, 0, 6.25, 4.25, "yatak", "Yatak odası"),
      c(6.25, 0, 8.5, 2.7, "banyo", "Banyo"),
      c(8.5, 0, 10.5, 1.8, "wc", "WC"),
      hol(8.5, 1.8, 10.5, 2.7, "Hol (kol)"), hol(6.25, 2.7, 10.5, 4.25, "Hol (kol)"), hol(0, 4.25, 10.5, 5.85, "Hol", true),
      c(5.75, 5.85, 10.5, 10.6, "yatak", "Misafir odası"),
      hol(0, 5.85, 2.8, 8.6, "Merdiven"), hol(2.8, 5.85, 5.75, 8.6, "Giriş holü"), hol(0, 8.6, 5.75, 10.6, "Giriş"),
      c(10.5, 0, 15.3, 10.6, "salonmutfak", "Salon ve mutfak"),
    ];
  }
  return [
    c(0, 0, 5.75, 5.85, "yatak", "Ebeveyn yatak odası"),
    c(5.75, 0, 10.5, 4.75, "cocuk", "Çocuk odası"),
    hol(5.75, 4.75, 10.5, 6.35, "Üst hol", true),
    hol(0, 5.85, 2.8, 8.6, "Sahanlık"), hol(2.8, 5.85, 5.75, 8.6, "Kat holü"), hol(0, 8.6, 5.75, 10.6, "Kat holü"),
    c(5.75, 6.35, 8.1, 8.85, "banyo", "Banyo"),
    c(8.1, 6.35, 10.5, 8.0, "wc", "WC"),
    c(8.1, 8.0, 10.5, 10.6, "sundurma", "Balkon"),
    c(5.75, 8.85, 8.1, 10.6, "sundurma", "Balkon"),
    c(10.5, 0, 15.3, 10.6, "sundurma", "Teras"),
  ];
}
function make11(): PresetDef {
  const base = wizardSpec();
  const spec: WSpec = {
    ...base,
    plotW: 30, plotD: 40, autoSize: false, houseW: 15.3, houseD: 10.6, floors: 2, corridor: false, innerStair: true, apartments: false,
    roof: "shed", pitch: 10, plinth: 0.45, entrySide: "S", entryStair: true, upperExt: false, furnish: false,
    shape: "rect", wings: [], rooms: [[], []], balconies: [],
    layout: [plan11(0), plan11(1)], layoutStair: { x: 1.4, y: 7.2, rot: 0, mirror: false },
  };
  return {
    id: 11,
    name: "Tasarım 11",
    combo: "4,5x10 + 6x4 + 4,5x4,5 + 5,5x5,5",
    desc: "Salon-mutfak 4,5x10 · zeminde 6x4 yatak + 4,5x4,5 misafir · üstte 5,5x5,5 ebeveyn + 4,5x4,5 çocuk · çatılı teras",
    rooms: [{ name: "Ebeveyn", w: 5.5, d: 5.5 }, { name: "Yatak odası", w: 6, d: 4 }, { name: "Çocuk / misafir", w: 4.5, d: 4.5 }],
    ext: "Tek eğimli çatı, salon üstü çatılı teras · sade giriş",
    spec,
    sty: { porch: "none", pfull: false, proof: "shed", pcols: 0, pdeco: false, look: LOOKS[1] },
    garden: "agac",
    cornerWin: [{ floor: 0, corner: "SE", size: [2.6, 2.6], sill: 0.45, h: 1.95 }],
  };
}

/** 123: 122'nin planı; girişin üstünden üst kattan çıkan, evden dışarı uzanan ve zemine direkle inen ahşap korkuluklu balkon (girişe sundurma görevi görür) */
function make123(): PresetDef {
  const p = make122();
  const ext = EXTS[7]; // sundurmasız sade giriş: sundurmayı balkon yapar
  return {
    ...p,
    id: 123,
    name: "Tasarım 123",
    desc: "Ortadaki hol planı · girişin üstünde dışarı uzanan balkon (ahşap korkuluk, 2 direk) girişe sundurma olur",
    ext: `Giriş üstünde 2,6 × 3,6 m uzun balkon, altı sundurma · Kırma çatı`,
    spec: {
      ...p.spec,
      // giriş holü x 9,7–11,6 → merkez 10,65; balkon evden dik, dışarı doğru
      balconies: [{ id: newId(), floor: 1, side: "S", w: 2.6, d: 3.6, at: 10.65, posts: 2, rail: "wood" }, { id: newId(), floor: 1, side: "W", w: 3, d: 1.5 }],
    },
    sty: { ...ext.sty, look: LOOKS[3], rail: "wood" },
    garden: ext.garden,
  };
}


/* ---- 12-20: yeni modern tasarımlar (iki daire, her kat ~120-140 m²; tercihleriniz: krem sıva + koyu ahşap üst kat, antrasit geniş saçaklı çatı,
   taş kaide, cam/beton korkuluklu balkonlar, köşe ve boydan boya cam, ayrı banyo + WC + ebeveyn banyosu, dört yöne kırma çatı) ---- */
const KG: NSpec["g"] = { W: 12.8, D: 8.7, SAL: 3.7, COL: 2.8, BAN: 1.7, STRIP: 1.2, ENS: 2.0 };
const NEW2: NSpec[] = [
  { g: KG, w: [3.3, 3.3, 3.4], mirror: false, ext: 3, roof: 0, look: 0, bal: 1, wings: [{ side: "S", align: 0.2, w: 3.4, d: 3, r: ["kisbahcesi", "calisma"] }], cw: [2.4, 2.4], rail: "concglass", garden: "klasik", shape: "L planlı, öne çıkan kış bahçesi", note: "salon köşe camı" },
  { g: { W: 13.4, D: 9, SAL: 3.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: true, ext: 7, roof: 5, look: 1, bal: 2, wings: [{ side: "S", align: 0.1, w: 3.6, d: 1.2, r: ["calisma", "calisma"], up: true }], lw: true, rail: "glass", garden: "agac", shape: "Üst kat öne konsollu, düz çatı", note: "salonda boydan boya cam" },
  { g: KG, w: [3.3, 3.3, 3.4], mirror: false, ext: 10, roof: 0, pitch: 22, look: 1, bal: 0, wings: [{ side: "S", align: 0.27, w: 4, d: 2.4, r: ["kisbahcesi", "calisma"] }], cw: [2.4, 2.4], rail: "concglass", garden: "genis", shape: "T planlı, taş kaideli, modern", note: "salon köşe camı" },
  { g: { W: 14, D: 8.6, SAL: 3.8, STRIP: 1.2, ENS: 2.0 }, w: [3.4, 3.4, 4.0], mirror: true, ext: 1, roof: 4, pitch: 8, look: 2, bal: 1, lw: true, rail: "hbar", garden: "cay", shape: "Koyu modern, alçak tek eğimli çatı", note: "salonda boydan boya cam" },
  { g: { W: 13.2, D: 8.8, SAL: 3.8, COL: 3.0, BAN: 1.9, STRIP: 1.2, ENS: 2.0 }, w: [3.3, 3.3, 3.6], mirror: true, ext: 7, roof: 2, look: 0, bal: 2, bay: { kind: "oval", d: 3.2, y0: 0.3 }, cw: [2.2, 2.2], rail: "glass", garden: "klasik", shape: "Oval çıkmalı yatak odası", note: "salon köşe camı" },
  { g: KG, w: [3.3, 3.3, 3.4], mirror: false, ext: 11, roof: 0, pitch: 25, look: 1, bal: 1, wings: [{ side: "S", align: 0.04, w: 2.4, d: 2.2, r: ["calisma", "calisma"] }, { side: "S", align: 0.54, w: 2.4, d: 2.2, r: ["kisbahcesi", "calisma"] }], rail: "wood", garden: "agac", shape: "U planlı, iki ön çıkıntı" },
  { g: KG, w: [3.3, 3.3, 3.4], mirror: true, ext: 0, roof: 1, pitch: 28, look: 2, bal: 0, wings: [{ side: "C", align: 0.05, w: 3, d: 3.4, r: ["calisma", "calisma"] }], cw: [2.4, 2.4], rail: "concglass", garden: "klasik", shape: "Yan çıkıntılı, beşik çatı", note: "salon köşe camı" },
  { g: KG, w: [3.3, 3.3, 3.4], mirror: false, ext: 6, roof: 0, pitch: 25, look: 0, bal: 1, wings: [{ side: "S", align: 0.2, w: 3, d: 3, r: ["caybahcesi", "calisma"] }, { side: "M", align: 0.38, w: 2.2, d: 2, r: ["calisma", "calisma"], up: true }], cw: [2.6, 2.6], rail: "concglass", garden: "genis", shape: "Çay bahçeli, yanda konsol", note: "salon köşe camı" },
  { g: { W: 15, D: 8, SAL: 3.6, STRIP: 1.2, ENS: 1.9 }, w: [3.5, 3.5, 4.8], mirror: false, ext: 2, roof: 0, pitch: 20, look: 1, bal: 1, lw: true, rail: "hbar", garden: "agac", shape: "Uzun cepheli modern", note: "salonda boydan boya cam" },
];

/** 1-10: küçük revizeler (çatı, cephe, korkuluk, köşe / boydan boya cam, bahçe) */
type Rev = { roof?: { k: WSpec["roof"]; pitch: number }; look?: string; rail?: PresetSty["rail"]; garden?: GardenKind; cw?: [number, number]; lw?: boolean; note: string };
const REVS: Rev[] = [
  { look: "ustahsap", rail: "concglass", garden: "klasik", cw: [2.4, 2.4], note: "revize: krem + koyu ahşap cephe, köşe cam, beton-cam balkon" },
  { look: "modern", rail: "glass", cw: [2.6, 2.6], note: "revize: modern cephe, cam korkuluk, köşe cam" },
  { roof: { k: "hip", pitch: 25 }, look: "modern", rail: "hbar", note: "revize: dört yöne kırma çatı, yatay çubuk korkuluk" },
  { roof: { k: "hip", pitch: 28 }, look: "ustahsap", rail: "concglass", lw: true, note: "revize: kırma çatı, salonda boydan boya cam" },
  { look: "modern", rail: "wood", cw: [2.4, 2.4], note: "revize: modern cephe, ahşap lamel korkuluk, köşe cam" },
  { look: "ustahsap", rail: "glass", garden: "klasik", cw: [2.4, 2.4], note: "revize: krem + koyu ahşap, cam korkuluk, köşe cam" },
  { roof: { k: "halfhip", pitch: 28 }, look: "modern", rail: "concglass", cw: [2.2, 2.2], note: "revize: yarım kırma çatı, köşe cam" },
  { roof: { k: "shed", pitch: 8 }, look: "koyu", rail: "hbar", garden: "cay", note: "revize: koyu cephe, alçak tek eğimli çatı, yatay çubuk korkuluk" },
  { roof: { k: "hip", pitch: 25 }, look: "ustahsap", rail: "glass", cw: [2.4, 2.4], note: "revize: kırma çatı, krem + koyu ahşap, köşe cam" },
  { roof: { k: "hip", pitch: 28 }, look: "modern", rail: "wood", garden: "agac", lw: true, note: "revize: kırma çatı, modern cephe, boydan boya cam" },
];
function revise(p: PresetDef, r: Rev): PresetDef {
  return {
    ...p,
    ext: p.ext + " · " + r.note,
    spec: r.roof ? { ...p.spec, roof: r.roof.k, pitch: r.roof.pitch } : p.spec,
    sty: { ...p.sty, ...(r.look ? { look: r.look } : {}), ...(r.rail ? { rail: r.rail } : {}) },
    garden: r.garden ?? p.garden,
    ...(r.cw ? { cornerWin: [{ floor: 0, corner: "salon" as const, size: r.cw, sill: 0.45, h: 1.95 }] } : {}),
    ...(r.lw ? { longWin: [{ floor: 0, sill: 0.3, h: 2.1 }] } : {}),
  };
}

export const PRESETS: PresetDef[] = [
  ...KEEP.map((old, n) => revise({ ...makePreset(old), id: n + 1, name: `Tasarım ${n + 1}` }, REVS[n])),
  make11(),
  ...NEW2.map((sp, i) => buildNew(sp, 12 + i, true)),
];

/** bahçe: evin etrafına ağaç, çalı ve lamba */
function addGarden(full: FullData, kind: GardenKind) {
  const pts = full.floors[0].walls.flatMap((w) => [w.a, w.b]);
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const cx = (minX + maxX) / 2;
  const o = (kindE: EnvObj["kind"], name: string, x: number, y: number, w: number, h: number, color: string): EnvObj => ({ id: "pg" + newId(), kind: kindE, name, x, y, rot: 0, w, d: w, h, color });
  const bush = (x: number, y: number) => o("bush", "Çalı", x, y, 1.2, 0.9, "#4f8a3a");
  const tree = (x: number, y: number) => o("tree", "Ağaç", x, y, 3.5, 6, "#5b8f3c");
  const L: EnvObj[] = [];
  if (kind === "klasik") L.push(tree(minX - 3.5, maxY + 3), tree(maxX + 3.5, minY - 2), bush(minX + 1, maxY + 1), bush(minX + 2.4, maxY + 1), bush(maxX - 1, maxY + 1));
  if (kind === "agac") L.push(tree(minX - 3, maxY + 2.5), tree(minX - 3, minY + 1), tree(maxX + 3.5, maxY + 3), bush(minX + 1, maxY + 1), bush(maxX - 1, maxY + 1));
  if (kind === "cay") L.push(tree(maxX + 3.5, maxY + 2), tree(minX - 3, minY), bush(cx, minY - 1), bush(cx + 1.6, minY - 1), o("lamp", "Bahçe lambası", cx, maxY + 4.2, 0.3, 3, "#444444"));
  if (kind === "genis") L.push(tree(minX - 4, maxY + 3), tree(maxX + 4, maxY + 3), tree(minX - 4, minY), tree(maxX + 4, minY), bush(minX + 1, maxY + 1), bush(maxX - 1, maxY + 1), o("lamp", "Bahçe lambası", minX + 3, maxY + 3.5, 0.3, 3, "#444444"));
  full.env = { ...full.env, objs: [...full.env.objs, ...L] };
}

/** çıkma: yan odaya eklenen kutunun ara duvarını kaldırıp odayı genişletir; oval ise dış duvarı yarım elips yapar */
function applyBay(full: FullData, bay: { kind: "rect" | "oval"; out: number }) {
  const allX = full.floors[0].walls.flatMap((w) => [w.a.x, w.b.x]);
  const xMain = Math.max(...allX) - bay.out;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
  for (const fl of full.floors) {
    const isPart = (w: Wall) => near(w.t, 0.2) && near(w.a.x, xMain) && near(w.b.x, xMain);
    const isOuter = (w: Wall) => w.t > 0.25 && (w.a.x > xMain + 0.02 || w.b.x > xMain + 0.02) && w.a.x >= xMain - 0.02 && w.b.x >= xMain - 0.02;
    const gone = fl.walls.filter((w) => isPart(w) || (bay.kind === "oval" && isOuter(w)));
    const goneIds = new Set(gone.map((w) => w.id));
    const outer = fl.walls.filter(isOuter);
    const ys = outer.flatMap((w) => [w.a.y, w.b.y]);
    const yA = Math.min(...ys), yB = Math.max(...ys);
    fl.walls = fl.walls.filter((w) => !goneIds.has(w.id));
    fl.openings = fl.openings.filter((o) => !goneIds.has(o.wall));
    fl.rooms = fl.rooms.filter((r) => r.seed.x < xMain);
    fl.items = fl.items.filter((it) => it.x < xMain);
    if (bay.kind === "oval" && ys.length) {
      const cy = (yA + yB) / 2, ry = (yB - yA) / 2, N = 8;
      const pts = Array.from({ length: N + 1 }, (_, k) => { const th = (-90 + (180 * k) / N) * (Math.PI / 180); return { x: xMain + bay.out * Math.cos(th), y: cy + ry * Math.sin(th) }; });
      const grp = "bay" + newId();
      for (let k = 0; k < N; k++) {
        const id = newId();
        fl.walls.push({ id, a: pts[k], b: pts[k + 1], t: 0.3, color: "#7a7266", grp });
        if (k === 2 || k === 5) {
          const len = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y);
          const op: Opening = { id: newId(), wall: id, pos: len / 2, w: Math.min(0.8, len - 0.2), h: 1.4, sill: 0.9, kind: "window", shape: "rect", flip: false, hinge: false };
          fl.openings.push(op);
        }
      }
      // evin duvarıyla çıkmanın yayı yumuşak birleşsin: iki sert köşeye radius
      for (const y of [yA, yB]) {
        const r = filletCorner(fl.walls, fl.openings, { x: xMain, y }, 0.5);
        if (!("error" in r)) { fl.walls = r.walls; fl.openings = r.openings; }
      }
    }
  }
}

/** hazır tasarımı arsaya yerleştirip hazır ev (FullData) üretir */
export function buildPreset(p: PresetDef, plot: { rupca: true; tri: boolean } | { rupca: false; w: number; d: number }): { full: FullData; spec: WSpec; warnings: string[] } {
  const spec: WSpec = plot.rupca
    ? { ...p.spec, ourPlot: true, rupca: true, tri: plot.tri, plot2: false, plot3: false }
    : { ...p.spec, ourPlot: false, rupca: false, plotW: plot.w, plotD: plot.d };
  const r = generate(spec);
  if (p.bay) applyBay(r.full, p.bay);
  if (p.cornerWin) {
    for (const c of p.cornerWin) {
      const fl = r.full.floors[c.floor];
      if (c.corner === "salon") {
        const pt = salonCornerPoint(fl);
        if (pt) addCornerWindow(fl, pt, c.size, { sill: c.sill, h: c.h }, newId);
        continue;
      }
      const xs = fl.walls.flatMap((w) => [w.a.x, w.b.x]), ys = fl.walls.flatMap((w) => [w.a.y, w.b.y]);
      const x = c.corner.includes("E") ? Math.max(...xs) : Math.min(...xs), y = c.corner.includes("S") ? Math.max(...ys) : Math.min(...ys);
      addCornerWindow(fl, { x, y }, c.size, { sill: c.sill, h: c.h }, newId);
    }
  }
  if (p.longWin) for (const c of p.longWin) addSalonLongWindow(r.full.floors[c.floor], { sill: c.sill, h: c.h }, newId);
  addGarden(r.full, p.garden);
  const warnings = [...r.warnings];
  if (p.complete) warnings.push(...completeSite(r.full, newId, plot.rupca).warnings);
  return { full: r.full, spec, warnings };
}
