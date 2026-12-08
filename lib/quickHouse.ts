import { makeRevize, type Shape, type Struct } from "./exampleHouses";
import { styleHouse, type StyleOpts } from "./modernHouses";
import type { FullData } from "./types";

/** Hızlı ev: birkaç seçimle bizim arsaya yerleşik, eşyalı, hazır ev */
export type QuickOpts = StyleOpts & {
  shape: Shape;
  stairs: "in" | "out";
  struct: Struct | "ayrigaraj";
  tri: boolean;
  plan: "tekev" | "daire";
  beds: number;
};

export const QUICK_DEFAULT: QuickOpts = {
  shape: "rect", stairs: "in", struct: "sundurma", tri: false, plan: "tekev", beds: 3,
  look: "ustahsap", cantilever: 0.6, roof: "hip", rail: "glass", fence: "lama", gate: "surgulu", windows: "modern", furnish: true,
};

export function quickHouse(o: QuickOpts): FullData {
  const detached = o.struct === "ayrigaraj";
  const struct: Struct = o.struct === "ayrigaraj" ? "sundurma" : o.struct;
  // L planda yan yapı kanatta; ayrı garajda gövdeye sundurma eklenir
  const full = makeRevize({ shape: o.shape, stairs: o.plan === "daire" ? o.stairs : "in", struct, detached, plan: o.plan, beds: o.beds } as Parameters<typeof makeRevize>[0], o.tri) as FullData;
  return styleHouse(full, { ...o, cantilever: o.look === "ustahsap" || o.look === "koyu" || o.look === "modern" ? o.cantilever : 0 });
}

/** seçimlerden kısa ad önerisi */
export function quickName(o: QuickOpts) {
  const sh = { rect: "Dikdörtgen", square: "Kare", L: "L" }[o.shape];
  const st = { sundurma: "sundurmalı", garaj: "garajlı", kisbahcesi: "kış bahçeli", caybahcesi: "çay bahçeli", ayrigaraj: "ayrı garajlı" }[o.struct];
  return o.plan === "daire" ? `${sh} ${st} · 2 daire` : `${sh} ${st} · ${o.beds}+1`;
}
