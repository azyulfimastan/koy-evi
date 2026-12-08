import type { FullData } from "./types";

/** Hazır dış cephe stilleri (renk + malzeme + çatı) */
export type FacadeStyle = { key: string; name: string; fin: Partial<FullData["fin"]>; roof: { color: string; tex: string; overhang: number }; accent?: "wood" | "stone"; upper?: { light: string; dark: string } /* üst kat tamamı bu renklerde ahşap */ };
export const FACADES: FacadeStyle[] = [
  { key: "ustahsap", name: "Alt krem sıva + üst kat koyu ahşap (fotoğraftaki gibi)", fin: { extColor: "#e4ded2", extTex: "rough", frameColor: "#2b2d31", doorColor: "#2b2d31", baseColor: "#8d867b", baseTex: "stone" }, roof: { color: "#3b3e43", tex: "tile", overhang: 1.0 }, accent: "wood", upper: { light: "#b07848", dark: "#6e5a4a" } },
  { key: "modern", name: "Modern: krem + ahşap + antrasit", fin: { extColor: "#eee6d6", extTex: "plain", frameColor: "#33363b", doorColor: "#3a3d42", baseColor: "#8d867b", baseTex: "stone" }, roof: { color: "#3b3e43", tex: "metal", overhang: 0.9 }, accent: "wood" },
  { key: "tas", name: "Taş kaide + açık sıva", fin: { extColor: "#e8dfcf", extTex: "plain", frameColor: "#f2f2ee", doorColor: "#6b4a2f", baseColor: "#9a9184", baseTex: "stone" }, roof: { color: "#7a3f2c", tex: "tile", overhang: 0.7 }, accent: "stone" },
  { key: "koy", name: "Klasik köy: kiremit + sıva", fin: { extColor: "#efe6d2", extTex: "rough", frameColor: "#f7f7f4", doorColor: "#8a5a36", baseColor: "#a39b8e", baseTex: "stone" }, roof: { color: "#a5523a", tex: "tile", overhang: 0.5 } },
  { key: "koyu", name: "Koyu ahşap + gri", fin: { extColor: "#d9d6d0", extTex: "plain", frameColor: "#2b2d31", doorColor: "#2b2d31", baseColor: "#6f6a62", baseTex: "concrete" }, roof: { color: "#4a4d52", tex: "metal", overhang: 1.0 }, accent: "wood" },
];

export function applyFacade(d: FullData, st: FacadeStyle): FullData {
  const floors = d.floors.map((f) => ({ ...f, walls: f.walls.map((w) => ({ ...w, extTex: undefined as string | undefined, ext: undefined as string | undefined })) }));
  if (st.upper && floors.length > 1) {
    const top = floors.length - 1;
    const xs = floors[top].walls.flatMap((w) => [w.a.x, w.b.x]);
    const maxX = Math.max(...xs);
    floors[top] = { ...floors[top], walls: floors[top].walls.map((w) => ({ ...w, extTex: "wood", ext: Math.abs(w.a.x - maxX) < 0.05 && Math.abs(w.b.x - maxX) < 0.05 ? st.upper!.light : st.upper!.dark })) };
    return { ...d, floors, fin: { ...d.fin, ...st.fin }, roof: { ...d.roof, ...st.roof } };
  }
  if (st.accent && floors.length) {
    // vurgu: üst katın (tek katta zemin katın) en doğudaki dış cephesi
    const fi = floors.length > 1 ? floors.length - 1 : 0;
    const ws = floors[fi].walls;
    const xs = floors[0].walls.flatMap((w) => [w.a.x, w.b.x]);
    const maxX = Math.max(...xs);
    const minX = Math.min(...xs);
    floors[fi] = {
      ...floors[fi],
      walls: ws.map((w) => {
        const onE = Math.abs(w.a.x - maxX) < 0.05 && Math.abs(w.b.x - maxX) < 0.05;
        const onW = Math.abs(w.a.x - minX) < 0.05 && Math.abs(w.b.x - minX) < 0.05;
        return onE || (floors.length > 1 && onW) ? { ...w, extTex: st.accent } : w;
      }),
    };
  }
  return { ...d, floors, fin: { ...d.fin, ...st.fin }, roof: { ...d.roof, ...st.roof } };
}
