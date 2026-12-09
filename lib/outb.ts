/* Hobi yeri ve garaj: standart ölçüler.
   Araba: Honda City (2008–09) 4,41 × 1,70 × 1,47 m (aynalarla ~1,95 m).
   Garaj: araç kapısı açılsın diye her yanda ~0,95 m yürüme payı; arka duvarda 0,6 m raf/lastik şeridi,
   sol duvarda 0,45 m alet panosu şeridi; duvar kalınlığı 0,2 m. Kapı ön (güney) yüzde. */
import type { EnvObj } from "./types";

export type GarageKind = "g1" | "g2" | "g2w";
export const CAR = { L: 4.41, W: 1.7, H: 1.47 };
export const GAR = { T: 0.2, side: 0.95, back: 0.6, tool: 0.45, front: 0.9, H: 2.8, door: 2.5 };

export const GARAGE_NAME: Record<GarageKind, string> = { g1: "Garaj · 1 araç", g2: "Garaj · 2 araç (duvarsız)", g2w: "Garaj · 2 araç (arada duvar)" };
export const GARAGE_LABEL: Record<GarageKind, string> = { g1: "1 araç", g2: "2 araç · duvarsız", g2w: "2 araç · arada duvar" };
export const garageKindOf = (name: string): GarageKind | null => (/^Garaj/.test(name) ? (/arada duvar/.test(name) ? "g2w" : /2 araç/.test(name) ? "g2" : "g1") : null);

/** dış ölçü (m): en × derinlik */
export function garageSize(k: GarageKind): { w: number; d: number } {
  const bay = GAR.side + CAR.W + GAR.side; // 3,6 m
  const inner = k === "g1" ? bay : k === "g2" ? GAR.side + CAR.W + GAR.side + CAR.W + GAR.side : 2 * bay + GAR.T;
  const w = Math.round((inner + GAR.tool + 2 * GAR.T) * 10) / 10;
  const d = Math.round((GAR.back + CAR.L + GAR.front + 2 * GAR.T) * 10) / 10;
  return { w, d };
}
/** garaj yerel eksenlerinde araba merkezleri (x: sağa, y: öne=güney). araçlar arka duvara dayalı, kapıya doğru uzun */
export function carSlots(k: GarageKind): { x: number; y: number }[] {
  const { w, d } = garageSize(k);
  const left = -w / 2 + GAR.T + GAR.tool; // alet şeridinden sonra
  const y = -d / 2 + GAR.T + GAR.back + CAR.L / 2;
  const bay = GAR.side + CAR.W + GAR.side;
  if (k === "g1") return [{ x: left + bay / 2, y }];
  if (k === "g2") return [{ x: left + GAR.side + CAR.W / 2, y }, { x: left + GAR.side + CAR.W + GAR.side + CAR.W / 2, y }];
  return [{ x: left + bay / 2, y }, { x: left + bay + GAR.T + bay / 2, y }];
}

export const HOBI = { name: "Hobi yeri", w: 6, d: 8, h: 3.4, color: "#d9c7a8" };

export function hobiObj(x: number, y: number, id: string): EnvObj {
  return { id, kind: "building", name: HOBI.name, x, y, rot: 0, w: HOBI.w, d: HOBI.d, h: HOBI.h, color: HOBI.color };
}
/** garaj + (isteğe bağlı) içine örnek arabalar */
export function garageObjs(k: GarageKind, x: number, y: number, withCars: boolean, newId: () => string): EnvObj[] {
  const { w, d } = garageSize(k);
  const out: EnvObj[] = [{ id: newId(), kind: "building", name: GARAGE_NAME[k], x, y, rot: 0, w, d, h: GAR.H, color: "#cfc9bd" }];
  if (withCars) for (const [i, c] of carSlots(k).entries()) out.push({ id: newId(), kind: "car", name: "Araba (Honda City)", x: Math.round((x + c.x) * 100) / 100, y: Math.round((y + c.y) * 100) / 100, rot: 90, w: CAR.L, d: CAR.W, h: CAR.H, color: i ? "#a8483f" : "#c4ccd6" });
  return out;
}
export const isGarage = (o: { kind: string; name: string }) => o.kind === "building" && /^Garaj/.test(o.name);
export const isHobi = (o: { kind: string; name: string }) => o.kind === "building" && o.name === HOBI.name;
/** garajın içindeki örnek arabalar */
export const carsInGarage = (g: EnvObj, objs: EnvObj[]) => objs.filter((c) => c.kind === "car" && Math.abs(c.x - g.x) <= g.w / 2 && Math.abs(c.y - g.y) <= g.d / 2);

/* Özel garaj: kullanıcının ölçü ve çatı tipini seçtiği, yukarı açılan çelik kepenkli garaj.
   Ad içinde çatı tipi ve kepenk durumu tutulur: "Özel garaj · Beşik çatı · kepenk kapalı". Kapı ön (yerel +y) yüzde. */
export type GarageRoof = "duz" | "tek" | "besik" | "kirma";
export const GARAGE_ROOFS: { key: GarageRoof; label: string; word: string }[] = [
  { key: "duz", label: "Düz çatı", word: "Düz çatı" },
  { key: "tek", label: "Tek eğimli", word: "Tek eğimli çatı" },
  { key: "besik", label: "Beşik (iki yöne)", word: "Beşik çatı" },
  { key: "kirma", label: "Kırma (dört yöne)", word: "Kırma çatı" },
];
export const CGAR_PREFIX = "Özel garaj";
export const isCustomGarage = (o: { kind: string; name: string }) => o.kind === "building" && o.name.startsWith(CGAR_PREFIX);
export const customGarageRoof = (name: string): GarageRoof => GARAGE_ROOFS.find((r) => name.includes(r.word))?.key ?? "duz";
export const customGarageOpen = (name: string) => name.endsWith(" · kepenk açık");
export const customGarageName = (roof: GarageRoof, open: boolean) => `${CGAR_PREFIX} · ${GARAGE_ROOFS.find((r) => r.key === roof)!.word} · kepenk ${open ? "açık" : "kapalı"}`;
export function customGarageObj(x: number, y: number, rot: number, w: number, d: number, h: number, roof: GarageRoof, id: string): EnvObj {
  return { id, kind: "building", name: customGarageName(roof, false), x, y, rot, w, d, h, color: "#d9d3c6" };
}
