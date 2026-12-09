import type { Con } from "./cons";
export type Pt = { x: number; y: number };
export type Plot = { points: Pt[]; closed: boolean };
export type Wall = { id: string; a: Pt; b: Pt; t: number; color: string; ext?: string; extTex?: string /* bu duvarın dış kaplaması: wood | stone | brick … (vurgu bölümü) */; int?: string; h?: number /* bu duvarın yüksekliği (m); yoksa kat yüksekliği */; /** serbest düzenlemede aynı çizimle eklenen duvarlar (birlikte taşınır) */ grp?: string };
export type Opening = {
  id: string;
  wall: string;
  pos: number; // duvarın a ucundan açıklığın merkezine mesafe (m)
  w: number;
  h: number;
  sill: number; // yerden yükseklik (m)
  kind: "door" | "window";
  shape: "rect" | "arch" | "round";
  flip: boolean; // kapı açılış tarafı
  hinge: boolean; // menteşe tarafı
  /** kapı türü: ahşap | çelik | cam | sürgülü cam — pencere türü: modern (tek cam) | roller (kepenkli) | panjur (ahşap kanat panjur) */
  style?: "wood" | "plain" | "amerikan" | "glass1" | "glass2" | "steel" | "steel2" | "steelwood" | "glass" | "slide" | "modern" | "roller" | "panjur" | "cross" | "grid";
};
export type Room = { id: string; name: string; seed: Pt; color: string; floor?: string; floorColor?: string };
export type Stair = {
  id: string;
  kind: "straight" | "L" | "U" | "spiral";
  x: number; // merkez
  y: number;
  rot: number; // derece (0/90/180/270)
  w: number; // basamak genişliği (m)
  mirror: boolean;
  ext?: boolean; // dış merdiven: zeminden bu katın döşemesine çıkar, sahanlıklı
  /** elle: rıht (basamak) sayısı; yoksa otomatik */
  risers?: number;
  /** elle: basamak derinliği (m); yoksa 0,28 */
  tread?: number;
};
export type FamilyVote = { id: string; who: string; score: number; note: string };
export type Balcony = {
  id: string;
  wall: string; // bağlı olduğu duvar
  pos: number; // duvar başından merkeze uzaklık (m)
  w: number; // duvar boyunca genişlik (m)
  d: number; // dışarı çıkma (m)
  side: 1 | -1; // duvarın hangi yanı
  /** korkuluk modeli: bars klasik demir · glass çerçevesiz cam · solid dolu beton · concglass beton+cam · hbar yatay modern çubuk · wood ahşap lamel */
  rail: "bars" | "glass" | "solid" | "concglass" | "hbar" | "wood";
  railH: number;
  slabT: number;
  /** dış uçta zemine inen taşıyıcı direk sayısı (0/yok = konsol) */
  posts?: number;
};
export type Shape = "rect" | "round" | "bed" | "sofa" | "chair" | "cooker" | "sink" | "toilet" | "tub" | "shower" | "rug" | "stove" | "wardrobe";
export type CatItem = { key: string; name: string; cat: string; w: number; d: number; h: number; shape: Shape; color: string; elev?: number };
export type Item = { id: string; key: string; name: string; shape: Shape; x: number; y: number; rot: number; w: number; d: number; h: number; elev: number; color: string };
export type EnvKind = "tree" | "pine" | "bush" | "road" | "building" | "fence" | "car" | "ground" | "lamp";
/** Arsa çevresindeki nesneler (ağaç, yol, komşu bina...). w: x yönü, d: y yönü, h: yükseklik (m) */
export type EnvObj = { id: string; kind: EnvKind; name: string; x: number; y: number; rot: number; w: number; d: number; h: number; color: string };
export type Sun = { month: number; hour: number; lat: number; north: number; shadows: boolean };
export type Env = { sun: Sun; objs: EnvObj[] };
export const defaultEnv = (): Env => ({ sun: { month: 6, hour: 14, lat: 52, north: 0, shadows: true }, objs: [] });

/** Yapısal direk (kolon): plan üzerinde, kat yüksekliğince */
export type Col = { id: string; x: number; y: number };
/** Temel, şap ve beton ayarları (inşaat aşamaları ve metraj için) */
export type Build = {
  foundation: "strip" | "raft" | "none"; // şerit temel | radye | yok
  fDepth: number; // temel derinliği (m)
  fWidth: number; // şerit temel genişliği (m)
  screed: boolean; // zemin şapı
  screedT: number; // şap kalınlığı (m)
  slabT: number; // kat betonu kalınlığı (m)
  topSlab: boolean; // en üst katın tavanına da beton at
  autoCols: boolean; // köşelere ve duvar kesişimlerine otomatik direk
  colSize: number; // direk kenarı (m)
  plinth: number; // kaide: evin zeminden yükseltilmiş temel yüksekliği (m), 0 = yok
  plinthTex: "concrete" | "stone"; // kaide görünümü
};
export const defaultBuild = (): Build => ({ foundation: "strip", fDepth: 0.8, fWidth: 0.5, screed: true, screedT: 0.06, slabT: 0.2, topSlab: false, autoCols: true, colSize: 0.25, plinth: 0, plinthTex: "concrete" });
export type Floor = {
  id: string;
  name: string;
  height: number; // kat yüksekliği (m), döşeme üstünden bir üst döşemeye
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  stairs: Stair[];
  items: Item[];
  cols?: Col[];
  balconies?: Balcony[];
  /** giriş verandası / ön teras (zemin kat) */
  porches?: Porch[];
  /** kahve alanı: duvara bağlı açılır-kapanır tente + masa/sandalye (zemin kat) */
  awnings?: Awning[];
  /** kalıcı bağlar (paralel, eşit, dik, yatay, dikey, ölçü); sihirbaz serbest düzenlemede */
  cons?: Con[];
};
export type Awning = {
  id: string;
  wall: string;
  pos: number; // duvar başından merkeze (m)
  w: number; // duvar boyunca (m)
  d: number; // dışarı (m)
  side: 1 | -1;
  open: boolean; // tente açık mı (manivela)
  color: string; // kumaş rengi
  table: boolean; // masa + sandalyeler
};
export type Porch = {
  id: string;
  wall: string;
  pos: number; // duvar başından merkeze (m)
  w: number; // duvar boyunca (m)
  d: number; // dışarı (m)
  side: 1 | -1;
  /** sütun sayısı (ön kenarda); 0 = sütun ve çatı yok, açık teras */
  cols: number;
  rail: "x" | "bars" | "none";
  seat: boolean;
  steps: "front" | "side";
  /** sütunlar arası kemer */
  arch?: boolean;
  /** çatı: düz (varsayılan) ya da duvardan dışa eğimli */
  roof?: "flat" | "shed";
  /** basamak/döşeme beton (varsayılan: kaide taşı) */
  concrete?: boolean;
  /** dekoratif oturma: koltuk + yastıklar + sehpa + puflar + masa ve sandalyeler */
  deco?: boolean;
  /** sütun konumları: duvar boyunca, veranda ortasından (m); verilmezse eşit aralık (kapı önü boş) */
  colX?: number[];
};
export type Roof = {
  kind: "none" | "gable" | "hip" | "pyramid" | "halfhip" | "mansard" | "shed" | "flat"; // none = çatı yok (varsayılan)
  pitch: number; // derece
  overhang: number; // m
  ridge: "auto" | "x" | "y";
  color: string;
  tex: string; // kaplama: tile | metal | shingle | plain
};
/** Tüm ev için malzeme ve renk ayarları (3B) */
export type Finish = {
  extColor: string;
  extTex: string; // plain | brick | stone | wood
  intColor: string;
  intTex: string; // plain | wood
  doorColor: string;
  frameColor: string;
  groundColor: string;
  baseColor?: string; // subasman (taban taşı)
  baseTex?: string;
};
export const defaultFinish = (): Finish => ({ extColor: "#e9e1d3", extTex: "plain", intColor: "#f4f0e8", intTex: "plain", doorColor: "#8a5a36", frameColor: "#f7f7f4", groundColor: "#93b565" });
export type FullData = { plot: Plot; snap: number; defT: number; roof: Roof; floors: Floor[]; custom: CatItem[]; fin: Finish; env: Env; build?: Build; prices?: Record<string, number> /* metraj fiyatları (birim başına) */; cur?: "TL" | "€" /* fiyat para birimi */; family?: { votes: FamilyVote[] }; terrain?: { slope: number; dir: number } /* arsa eğimi % ve alçalma yönü (derece, 0 = kuzey, saat yönü) */; mig?: number /* veri dönüşüm sürümü */ };

/** Editörün o an çalıştığı kat + ortak ayarlar (düz görünüm) */
export type PlanData = {
  balconies: Balcony[];
  plot: Plot;
  snap: number;
  defT: number;
  roof: Roof;
  fin: Finish;
  env: Env;
  name: string;
  height: number;
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  stairs: Stair[];
  items: Item[];
  custom: CatItem[];
  cols: Col[];
  build: Build;
};

export type Project = { id: string; name: string; createdAt: number; updatedAt: number; data: FullData; thumb?: string; lastSnap?: number; deletedAt?: number; by?: string /* son değiştiren aile üyesi */ };

export const uid = () => Math.random().toString(36).slice(2, 10);

export const defaultRoof = (): Roof => ({ kind: "gable", pitch: 35, overhang: 0.4, ridge: "auto", color: "#a5523a", tex: "tile" });
export const newFloor = (name: string): Floor => ({ id: uid(), name, height: 2.8, walls: [], openings: [], rooms: [], stairs: [], items: [] });

export function defaultFull(): FullData {
  return { plot: { points: [], closed: false }, snap: 0.1, defT: 0.25, roof: { ...defaultRoof(), kind: "none" }, floors: [newFloor("Zemin kat")], custom: [], fin: defaultFinish(), env: defaultEnv(), build: defaultBuild() };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function normalizeFull(d: any): FullData {
  const base = defaultFull();
  if (!d) return base;
  let floors: Floor[];
  if (Array.isArray(d.floors) && d.floors.length) {
    floors = d.floors.map((f: any, i: number) => ({
      ...newFloor(i === 0 ? "Zemin kat" : `${i}. kat`),
      ...f,
      walls: f.walls ?? [],
      openings: f.openings ?? [],
      rooms: f.rooms ?? [],
      stairs: f.stairs ?? [],
      items: f.items ?? [],
      cols: f.cols ?? [],
      balconies: (f.balconies ?? []).map((b: any) => ((d.mig ?? 0) < 1 && b.rail === "bars" ? { ...b, rail: "concglass" } : b)),
    }));
  } else {
    // v0.2 verisi: tek katlı düz yapı
    floors = [{ ...newFloor("Zemin kat"), walls: d.walls ?? [], openings: d.openings ?? [], rooms: d.rooms ?? [] }];
  }
  return {
    plot: d.plot ?? base.plot,
    snap: typeof d.snap === "number" ? d.snap : base.snap,
    defT: typeof d.defT === "number" ? d.defT : base.defT,
    roof: { ...defaultRoof(), ...(d.roof ?? {}) },
    floors,
    custom: Array.isArray(d.custom) ? d.custom : [],
    fin: { ...defaultFinish(), ...(d.fin ?? {}) },
    env: { sun: { ...defaultEnv().sun, ...(d.env?.sun ?? {}) }, objs: Array.isArray(d.env?.objs) ? d.env.objs : [] },
    build: { ...defaultBuild(), ...(d.build ?? {}) },
    family: { votes: Array.isArray(d.family?.votes) ? d.family.votes.filter((v: any) => v && typeof v.who === "string").map((v: any) => ({ id: String(v.id ?? ""), who: String(v.who).slice(0, 40), score: Math.max(1, Math.min(5, Math.round(Number(v.score) || 3))), note: String(v.note ?? "").slice(0, 300) })) : [] },
    prices: d.prices && typeof d.prices === "object" ? d.prices : {},
    cur: d.cur === "€" ? "€" : "TL",
    terrain: { slope: Number(d.terrain?.slope) || 0, dir: Number(d.terrain?.dir) || 0 },
    mig: 1,
  };
}

export function flatten(f: FullData, i: number): PlanData {
  const fl = f.floors[Math.min(i, f.floors.length - 1)];
  return {
    plot: f.plot,
    snap: f.snap,
    defT: f.defT,
    roof: f.roof,
    fin: f.fin,
    env: f.env,
    name: fl.name,
    height: fl.height,
    walls: fl.walls,
    openings: fl.openings,
    rooms: fl.rooms,
    stairs: fl.stairs,
    items: fl.items,
    custom: f.custom,
    cols: fl.cols ?? [],
    balconies: fl.balconies ?? [],
    build: f.build ?? defaultBuild(),
  };
}

export function unflatten(f: FullData, i: number, d: PlanData): FullData {
  const floors = f.floors.map((fl, k) =>
    k === i ? { ...fl, name: d.name, height: d.height, walls: d.walls, openings: d.openings, rooms: d.rooms, stairs: d.stairs, items: d.items, cols: d.cols, balconies: d.balconies } : fl
  );
  return { ...f, plot: d.plot, snap: d.snap, defT: d.defT, roof: d.roof, floors, custom: d.custom, fin: d.fin, env: d.env, build: d.build };
}
