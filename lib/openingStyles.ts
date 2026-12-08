/** Kapı ve pencere modelleri (menüler ve 3B çizim aynı listeyi kullanır) */
export type DoorStyle = "wood" | "plain" | "amerikan" | "glass1" | "glass2" | "steel" | "steel2" | "steelwood" | "glass" | "slide";
export type WinStyle = "modern" | "roller" | "panjur" | "cross" | "grid";

export const DOOR_STYLES: { k: DoorStyle; l: string; g: "Daire / dış kapı" | "İç kapı" | "Cam" }[] = [
  { k: "steel", l: "🛡 Çelik oluklu", g: "Daire / dış kapı" },
  { k: "steel2", l: "🛡 Çelik panelli (klasik)", g: "Daire / dış kapı" },
  { k: "steelwood", l: "🛡 Çelik ahşap görünümlü", g: "Daire / dış kapı" },
  { k: "wood", l: "🪵 Ahşap 2 panel", g: "İç kapı" },
  { k: "plain", l: "▯ Düz (modern laminat)", g: "İç kapı" },
  { k: "amerikan", l: "▦ Amerikan 6 panel", g: "İç kapı" },
  { k: "glass1", l: "▯ Camlı şerit", g: "İç kapı" },
  { k: "glass2", l: "▤ Üstü camlı", g: "İç kapı" },
  { k: "glass", l: "🪟 Tam cam", g: "Cam" },
  { k: "slide", l: "↔ Sürgülü cam", g: "Cam" },
];
export const WIN_STYLES: { k: WinStyle | undefined; l: string }[] = [
  { k: "modern", l: "▢ Modern tek cam" },
  { k: undefined, l: "◫ Klasik (orta kayıt)" },
  { k: "cross", l: "✚ Artı bölmeli" },
  { k: "grid", l: "▦ 6 bölmeli" },
  { k: "roller", l: "▤ Kepenkli" },
  { k: "panjur", l: "🪵 Ahşap panjurlu" },
];
export const WOOD_DOORS: string[] = ["wood", "plain", "amerikan", "glass1", "glass2"];
export const STEEL_DOORS: string[] = ["steel", "steel2", "steelwood"];
