/* Peyzaj: arsa çiti (5 model), çit arkası ağaç sırası, bahçe/zemin alanları, dış ışıklar. */
import type { EnvObj, FullData, Pt } from "./types";

export type FenceKey = "tahta" | "tel" | "tas" | "demir" | "cali" | "panel" | "kafes" | "lama";
export const FENCES: { key: FenceKey; name: string; h: number; color: string }[] = [
  { key: "tahta", name: "Ahşap tahta çit", h: 1.5, color: "#9a7b55" },
  { key: "tel", name: "Tel örgü", h: 1.5, color: "#7d8791" },
  { key: "tas", name: "Taş duvar", h: 1.3, color: "#a9a392" },
  { key: "demir", name: "Demir korkuluk", h: 1.6, color: "#2f3338" },
  { key: "cali", name: "Canlı çit (çalı)", h: 1.6, color: "#3f7a3a" },
  { key: "lama", name: "Modern lama çit (taş sütunlu)", h: 1.8, color: "#33373b" },
  { key: "kafes", name: "Siyah kafes çit (taş tabanlı)", h: 1.7, color: "#25282c" },
  { key: "panel", name: "Yeşil panel çit", h: 1.53, color: "#2c6b3a" },
];
export const FENCE_PREFIX = "Arsa çiti · ";
export const fenceKeyOf = (name: string): FenceKey | null => FENCES.find((f) => name.includes(f.name))?.key ?? null;
export const isPerimeterFence = (o: { kind: string; name: string }) => o.kind === "fence" && o.name.startsWith(FENCE_PREFIX);

export type TreeKey = "mese" | "cam" | "meyve" | "cali" | "karisik";
export const TREE_ROWS: { key: TreeKey; name: string; kind: "tree" | "pine" | "bush"; h: number; w: number; gap: number; color: string }[] = [
  { key: "mese", name: "Meşe (uzun)", kind: "tree", h: 13, w: 8, gap: 9, color: "#4a7a32" },
  { key: "cam", name: "Çam", kind: "pine", h: 10, w: 3.6, gap: 5, color: "#2f6b45" },
  { key: "meyve", name: "Meyve ağacı (alçak)", kind: "tree", h: 4, w: 3.6, gap: 5.5, color: "#6aa347" },
  { key: "cali", name: "Çalı (alçak)", kind: "bush", h: 1.5, w: 1.8, gap: 2.4, color: "#5b9a45" },
  { key: "karisik", name: "Karışık", kind: "tree", h: 8, w: 5, gap: 6, color: "#5c8f3d" },
];
export const TREE_PREFIX = "Çit ağacı · ";
export const isFenceTree = (o: { name: string }) => o.name.startsWith(TREE_PREFIX);
export const treeKeyOf = (name: string): TreeKey | null => TREE_ROWS.find((t) => name.startsWith(TREE_PREFIX + t.name))?.key ?? null;
/** güneye bakan kenarda uzun ağaç yerine konan alçak ağacın ad eki */
export const SOUTH_LOW = " · güneyde alçak (kış güneşi kesilmesin)";

export type ZoneKey = "ekim" | "domates" | "salata" | "asfalt" | "tas" | "cim";
export const ZONES: { key: ZoneKey; name: string; w: number; d: number; h: number; color: string }[] = [
  { key: "ekim", name: "Ekim-biçim alanı", w: 8, d: 5, h: 0.06, color: "#6b4a2b" },
  { key: "domates", name: "Domates", w: 5, d: 3, h: 0.06, color: "#7a5236" },
  { key: "salata", name: "Salata", w: 4, d: 3, h: 0.06, color: "#6e5237" },
  { key: "asfalt", name: "Asfalt", w: 4, d: 8, h: 0.04, color: "#4f5054" },
  { key: "tas", name: "Kaldırım taşı", w: 2, d: 6, h: 0.05, color: "#b7ae98" },
  { key: "cim", name: "Çim", w: 6, d: 6, h: 0.03, color: "#6aa84f" },
];
export const zoneKeyOf = (name: string): ZoneKey | null => ZONES.find((z) => name.startsWith(z.name))?.key ?? null;
export const isGround = (o: { kind: string }) => o.kind === "ground";
export const isLamp = (o: { kind: string }) => o.kind === "lamp";

const poly = (p: Pt[]) => p.map((q) => ({ ...q }));
const area2 = (p: Pt[]) => p.reduce((a, q, i) => a + (q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y), 0);

/** kapı yeri: konum + (isteğe bağlı) kapı genişliği (çitte bu kadar boşluk kalır) */
export type GatePt = Pt & { w?: number };
const gateList = (g?: GatePt | GatePt[]): GatePt[] => (g ? (Array.isArray(g) ? g : [g]) : []);

/** arsa sınırı boyunca çit parçaları; kapı yerleri (gate) boşluk bırakılır */
export function perimeterFence(pl: Pt[], key: FenceKey, newId: () => string, gate?: GatePt | GatePt[]): EnvObj[] {
  const f = FENCES.find((x) => x.key === key)!;
  const out: EnvObj[] = [];
  for (let i = 0; i < pl.length; i++) {
    const a = pl[i], b = pl[(i + 1) % pl.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    let spans: [number, number][] = [[0, L]];
    for (const gt of gateList(gate)) {
      const t = (gt.x - a.x) * ux + (gt.y - a.y) * uy;
      const dist = Math.abs((gt.x - a.x) * -uy + (gt.y - a.y) * ux);
      if (dist < 1.5 && t > -1 && t < L + 1) {
        const hw = (gt.w ?? 3.8) / 2;
        spans = spans.flatMap(([s0, s1]) => (t + hw <= s0 || t - hw >= s1 ? [[s0, s1] as [number, number]] : [[s0, Math.max(s0, t - hw)], [Math.min(s1, t + hw), s1]] as [number, number][]));
      }
    }
    for (const [s0, s1] of spans) {
      if (s1 - s0 < 0.6) continue;
      const m = (s0 + s1) / 2;
      out.push({ id: newId(), kind: "fence", name: FENCE_PREFIX + f.name, x: a.x + ux * m, y: a.y + uy * m, rot: (Math.atan2(uy, ux) * 180) / Math.PI, w: s1 - s0, d: key === "tas" ? 0.35 : 0.2, h: f.h, color: f.color });
    }
  }
  return out;
}

const inRect = (o: EnvObj, x: number, y: number, pad: number) => {
  const r = (-o.rot * Math.PI) / 180, dx = x - o.x, dy = y - o.y;
  const lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(lx) <= o.w / 2 + pad && Math.abs(ly) <= o.d / 2 + pad;
};

/** çitin dışında (1,4 m) ağaç sırası; yol, bina ve kapı çevresine ağaç dikilmez */
export function fenceTrees(pl: Pt[], key: TreeKey, newId: () => string, objs: EnvObj[], gate?: GatePt | GatePt[]): EnvObj[] {
  const ccw = area2(pl) > 0; // y aşağı eksende işaret
  const out: EnvObj[] = [];
  const blockers = objs.filter((o) => o.kind === "road" || o.kind === "building" || (o.kind === "ground" && /Asfalt|Yürüme|Araç/.test(o.name)));
  let n = 0;
  for (let i = 0; i < pl.length; i++) {
    const a = pl[i], b = pl[(i + 1) % pl.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 2) continue;
    const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    // dışa bakan normal
    let nx = uy, ny = -ux;
    if (!ccw) { nx = -nx; ny = -ny; }
    let row = key === "karisik" ? TREE_ROWS[(i % 3) === 0 ? 0 : (i % 3) === 1 ? 1 : 2] : TREE_ROWS.find((t) => t.key === key)!;
    // güneye bakan kenar (kuzey yukarı, y aşağı → ny > 0): uzun ağaç kışın evi gölgeler (öğlen güneşi ~24°,
    // 13 m meşe ~30 m gölge) → orada alçak meyve ağacı kullan
    const southLow = ny > 0.5 && row.h > 5;
    if (southLow) row = TREE_ROWS.find((t) => t.key === "meyve")!;
    const cnt = Math.max(1, Math.floor(L / row.gap));
    for (let k = 0; k < cnt; k++) {
      const t = (k + 0.5) * (L / cnt);
      const x = a.x + ux * t + nx * (1.4 + row.w * 0.15), y = a.y + uy * t + ny * (1.4 + row.w * 0.15);
      if (gateList(gate).some((gt) => Math.hypot(x - gt.x, y - gt.y) < 4.5)) continue;
      if (blockers.some((o) => inRect(o, x, y, row.w / 2 + 0.5))) continue;
      const v = 0.85 + ((n * 37) % 30) / 100; // boy/çap çeşitliliği
      n++;
      out.push({ id: newId(), kind: row.kind, name: TREE_PREFIX + (key === "karisik" ? "Karışık" : TREE_ROWS.find((t) => t.key === key)!.name) + (southLow ? SOUTH_LOW : ""), x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, rot: 0, w: row.w * v, d: row.w * v, h: row.h * v, color: row.color });
    }
  }
  return out;
}

export function zoneObj(key: ZoneKey, x: number, y: number, id: string, rot = 0): EnvObj {
  const z = ZONES.find((q) => q.key === key)!;
  return { id, kind: "ground", name: z.name, x, y, rot, w: z.w, d: z.d, h: z.h, color: z.color };
}

export const lampObj = (x: number, y: number, id: string, wall = false, rot = 0): EnvObj => ({ id, kind: "lamp", name: wall ? "Duvar lambası" : "Bahçe lambası", x, y, rot, w: 0.3, d: 0.3, h: wall ? 2.3 : 1.1, color: "#ffd9a0" });

/** ev girişi, garaj ve yol boyunca bahçe lambaları + giriş kapısı yanında duvar lambası */
export function outdoorLights(full: FullData, newId: () => string, door?: { x: number; y: number; nx: number; ny: number } | null): EnvObj[] {
  const out: EnvObj[] = [];
  for (const o of full.env.objs) {
    if (o.kind === "ground" && /Yürüme/.test(o.name)) {
      const L = o.w, r = (o.rot * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
      const n = Math.max(1, Math.floor(L / 6));
      for (let i = 0; i < n; i++) { const t = -L / 2 + (i + 0.5) * (L / n); out.push(lampObj(o.x + ux * t - uy * 0.9, o.y + uy * t + ux * 0.9, newId())); }
    }
    if (o.kind === "building" && /^Garaj/.test(o.name)) out.push(lampObj(o.x - o.w / 2 - 0.4, o.y + o.d / 2 + 0.6, newId()), lampObj(o.x + o.w / 2 + 0.4, o.y + o.d / 2 + 0.6, newId()));
    if (o.kind === "building" && o.name.startsWith("Hobi yeri")) out.push(lampObj(o.x, o.y + o.d / 2 + 0.7, newId()));
  }
  if (door) {
    out.push(lampObj(door.x + door.nx * 0.25 + door.ny * 0.9, door.y + door.ny * 0.25 - door.nx * 0.9, newId(), true));
    out.push(lampObj(door.x + door.nx * 3.2, door.y + door.ny * 3.2, newId()));
  }
  return out;
}

/** Arsa giriş kapısı: normal ahşap | elektrikli sürgülü | elektrikli çift kanat (kumandayla aç/kapa; ad sonuna " · açık") */
export const GATE_PREFIX = "Arsa giriş kapısı";
/** yaya kapısı (küçük, ahşap): giriş kapısı türü değişse de değişmez */
export const YAYA = "Yaya kapısı";
export const GATE_KINDS = [
  { key: "normal", name: "Normal (ahşap)", suffix: "" },
  { key: "surgulu", name: "Elektrikli sürgülü (kumandalı)", suffix: " · Elektrikli sürgülü" },
  { key: "cift", name: "Elektrikli çift kanatlı (kumandalı)", suffix: " · Elektrikli çift kanat" },
] as const;
export type GateKey = (typeof GATE_KINDS)[number]["key"];
export const isGate = (o: { kind: string; name: string }) => o.kind === "fence" && o.name.startsWith(GATE_PREFIX);
export const gateKeyOf = (name: string): GateKey => (name.includes("Elektrikli sürgülü") ? "surgulu" : name.includes("Elektrikli çift") ? "cift" : "normal");
export const gateOpen = (name: string) => name.endsWith(" · açık");
export const gateName = (key: GateKey, open: boolean) => GATE_PREFIX + GATE_KINDS.find((k) => k.key === key)!.suffix + (open && key !== "normal" ? " · açık" : "");
