import type { Floor, Item } from "./types";
import { stairBox } from "./stairs";
import { inRegion, rasterize, regionAt, type Region } from "./rooms";

type Box = { x0: number; y0: number; x1: number; y1: number };
type Spec = Omit<Item, "id" | "elev"> & { elev?: number };
const S = (key: string, name: string, shape: Item["shape"], x: number, y: number, rot: number, w: number, d: number, h: number, color: string, elev = 0): Spec => ({ key, name, shape, x, y, rot, w, d, h, color, elev });

/** oda adından tür (banyo/WC önce: "Ebeveyn banyo" yatak odası sayılmasın) */
export function roomKind(name: string): string | null {
  const n = name.toLocaleLowerCase("tr");
  if (/merdiven/.test(n) && !/hol/.test(n)) return null;
  if (/banyo|duş|dus\b/.test(n)) return "banyo";
  if (/wc|tuvalet/.test(n)) return "wc";
  if (/salon|oturma/.test(n) && /mutfak/.test(n)) return "salonmutfak";
  if (/salon|oturma/.test(n)) return "salon";
  if (/mutfak/.test(n)) return "mutfak";
  if (/yemek/.test(n)) return "yemek";
  if (/ebeveyn|yatak/.test(n)) return "yatak";
  if (/çocuk|cocuk|misafir/.test(n)) return "cocuk";
  if (/çalışma|calisma|ofis/.test(n)) return "calisma";
  if (/çamaşır|camasir/.test(n)) return "camasir";
  if (/kiler|depo/.test(n)) return "kiler";
  if (/hol|giriş|giris|antre|koridor/.test(n)) return "hol";
  return null;
}

/* Ölçüler (m), kaynaklar: mutfak alt dolap 60 cm derin / 90 cm yüksek, üst dolap 30–35 cm derin ve tezgâhtan ~55 cm yukarıda, iş koridoru 100–120 cm (ArchDaily, NKBA, designingbuildings);
   klozet önü ≥ 60 cm, yanları ≥ 20 cm, lavabo önü ≥ 55–60 cm, küvet ~75×170, duş ~80–90 (Hansgrohe, Houzz);
   yatak 160×200, yatak yanları ≥ 60 cm, ayak ucu ≥ 70 cm, gardırop derinliği 58–60 cm ve önünde ≥ 75–90 cm (Houzz, dimensions.com, rayon.design);
   kanepe–TV 2,0–3,5 m, mobilyalar arası geçiş ≥ 61 cm (Houzz). */
const WOOD = "#a07a52", WHITE = "#f4f6f7", COUNTER = "#e8e2d6", OAK = "#c9a46e", DARK = "#5b4636";
type Alt = Spec & { alts?: Spec[] };
const withAlt = (a: Spec, ...alts: Spec[]): Alt => ({ ...a, alts });

/** klas, canlı halı renkleri (bordo, lacivert, petrol, hardal, kiremit, zümrüt, mürdüm, gül kurusu) */
const RUGS = ["#8e2f3c", "#2b4a73", "#2f7f86", "#c9962e", "#c2623f", "#2f7a56", "#6d3a63", "#c97d8e"];
const rugCol = (c: Box, k = 0) => RUGS[Math.abs(Math.floor(c.x0 * 3 + c.y0 * 5) + k) % RUGS.length];
/** mutfak sırası (arka duvar y0 boyunca); dir=+1 sola→sağa, -1 sağdan sola. Sığdığı kadar: buzdolabı, tezgâh, evye, bulaşık mak., ocak */
function kitchenRun(x: number, dir: 1 | -1, y0: number, L: number): Spec[] {
  const o: Spec[] = [];
  type P = { key: string; w: number };
  const seq: P[] = L >= 4.85 ? [{ key: "fridge", w: 0.65 }, { key: "c60", w: 0.6 }, { key: "sinkK", w: 1.2 }, { key: "dish", w: 0.6 }, { key: "c60", w: 0.6 }, { key: "cooker", w: 0.6 }, { key: "c60", w: 0.6 }]
    : L >= 3.9 ? [{ key: "fridge", w: 0.65 }, { key: "c60", w: 0.6 }, { key: "sinkK", w: 1.2 }, { key: "cooker", w: 0.6 }, { key: "c60", w: 0.6 }]
    : L >= 3.05 ? [{ key: "fridge", w: 0.65 }, { key: "sinkK", w: 1.2 }, { key: "cooker", w: 0.6 }, { key: "c60", w: 0.6 }]
    : L >= 2.45 ? [{ key: "fridge", w: 0.65 }, { key: "sinkK", w: 1.2 }, { key: "cooker", w: 0.6 }] : [];
  if (L >= 2.45) o.push(S("rug", "Mutfak yolluk halısı", "rug", x + (dir * L) / 2, y0 + 1.2, 0, Math.min(L - 0.4, 2.8), 0.7, 0.012, RUGS[Math.abs(Math.floor(x * 5 + y0 * 2)) % RUGS.length]));
  let cur = x;
  for (const p of seq) {
    const cxp = cur + (dir * p.w) / 2;
    cur += dir * p.w;
    if (p.key === "fridge") o.push(S("fridge", "Buzdolabı", "rect", cxp, y0 + 0.34, 0, p.w, 0.66, 1.85, "#dfe3e6"));
    else if (p.key === "sinkK") { o.push(S("sinkK", "Evye (çift gözlü)", "sink", cxp, y0 + 0.3, 0, p.w, 0.6, 0.9, COUNTER)); o.push(S("upper", "Üst dolap", "rect", cxp, y0 + 0.18, 0, p.w, 0.35, 0.7, "#ece6da", 1.45)); }
    else if (p.key === "cooker") { o.push(S("cooker", "Ocak / fırın", "cooker", cxp, y0 + 0.3, 0, p.w, 0.6, 0.9, COUNTER)); o.push(S("hood", "Davlumbaz", "rect", cxp, y0 + 0.2, 0, p.w, 0.4, 0.45, "#c4c8cc", 1.6)); }
    else if (p.key === "dish") { o.push(S("dish", "Bulaşık makinesi", "rect", cxp, y0 + 0.31, 0, p.w, 0.6, 0.85, "#dfe3e6")); o.push(S("upper", "Üst dolap", "rect", cxp, y0 + 0.18, 0, p.w, 0.35, 0.7, "#ece6da", 1.45)); }
    else { o.push(S("counter", "Mutfak tezgâhı (60 cm)", "rect", cxp, y0 + 0.3, 0, p.w, 0.6, 0.9, COUNTER)); o.push(S("upper", "Üst dolap", "rect", cxp, y0 + 0.18, 0, p.w, 0.35, 0.7, "#ece6da", 1.45)); }
  }
  return o;
}
/** masa + sandalyeler (sandalye masaya dönük: kuzeyde rot 0, güneyde 180, batıda 270, doğuda 90) */
function dining(x: number, y: number, w: number, d: number, n: number, name: string): Spec[] {
  const o: Spec[] = [S("rug", "Yemek halısı", "rug", x, y, 0, w + 1.2, d + 1.3, 0.012, RUGS[Math.abs(Math.floor(x * 2 + y * 3)) % RUGS.length]), S(w >= 1.7 ? "table6" : "table4", name, "rect", x, y, 0, w, d, 0.75, WOOD)];
  const off = d / 2 + 0.26;
  const per = n >= 6 ? 2 : n >= 4 ? 2 : 1;
  const xs = per === 1 ? [0] : [-w * 0.25, w * 0.25];
  for (const dx of xs) { o.push(S("chair", "Sandalye", "chair", x + dx, y - off, 0, 0.45, 0.45, 0.9, OAK)); o.push(S("chair", "Sandalye", "chair", x + dx, y + off, 180, 0.45, 0.45, 0.9, OAK)); }
  if (n >= 6) { o.push(S("chair", "Sandalye", "chair", x - w / 2 - 0.26, y, 270, 0.45, 0.45, 0.9, OAK)); o.push(S("chair", "Sandalye", "chair", x + w / 2 + 0.26, y, 90, 0.45, 0.45, 0.9, OAK)); }
  return o;
}
/** kutu içinde (y0 = "arka duvar") yerleşim: wizard ile aynı yön kuralları (rot 0: arkası y0 duvarına dayalı) */
function layout(kind: string, c: Box): Alt[] {
  const cw = c.x1 - c.x0, cd = c.y1 - c.y0, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
  const o: Alt[] = [];
  if (kind === "salon" || kind === "salonmutfak") {
    const kz = kind === "salonmutfak" ? Math.min(4.9, Math.max(3.1, cw * 0.42)) : 0; // mutfak bölgesi genişliği (sağ uç)
    const lx0 = c.x0, lx1 = c.x1 - kz; // oturma bölgesi
    const lw = lx1 - lx0, lcx = (lx0 + lx1) / 2;
    const sofaW = lw >= 3.4 ? 2.2 : 1.6;
    const sy = c.y1 - 0.5; // kanepe arkası y1 duvarına dayalı, TV'ye bakar
    const tvy = c.y0 + 0.27;
    const tvd = Math.max(1.4, sy - tvy - 0.5 - 0.15);
    o.push(withAlt(S("sofa3", sofaW > 2 ? "Üçlü kanepe" : "İkili kanepe", "sofa", lcx, sy, 180, sofaW, 0.95, 0.85, "#8c9aa6"),
      S("sofa3", "Üçlü kanepe", "sofa", lcx, sy - 0.4, 180, sofaW, 0.95, 0.85, "#8c9aa6"),
      S("sofa3", "İkili kanepe", "sofa", lcx, sy - 0.4, 180, 1.7, 0.9, 0.85, "#8c9aa6"),
      S("sofa3", "İkili kanepe", "sofa", lcx, sy - 0.9, 180, 1.7, 0.9, 0.85, "#8c9aa6")));
    o.push(S("tv", "TV ünitesi", "rect", lcx, tvy, 0, Math.min(2.0, Math.max(1.4, lw * 0.45)), 0.45, 0.5, DARK));
    const ty = sy - 0.475 - 0.45 - 0.3; // kanepe önü 45 cm boşluk
    o.push(S("rug", "Halı", "rug", lcx, sy - 1.1, 0, Math.min(3.0, lw - 0.5), 2.2, 0.012, rugCol(c)));
    o.push(S("coffee", "Orta sehpa", "rect", lcx, ty, 0, 1.1, 0.6, 0.42, "#8a6a4a"));
    if (lw >= 4.6) {
      const ax = sofaW / 2 + 0.55 + 0.45;
      o.push(S("arm", "Berjer", "sofa", lcx - ax, sy - 1.2, 270, 0.85, 0.85, 0.85, "#a8b89a"));
      o.push(S("arm", "Berjer", "sofa", lcx + ax, sy - 1.2, 90, 0.85, 0.85, 0.85, "#a8b89a"));
    } else {
      o.push(S("side", "Yan sehpa", "round", lcx - sofaW / 2 - 0.3, sy - 0.1, 0, 0.45, 0.45, 0.5, "#8a6a4a"));
    }
    if (lw >= 3.8) o.push(S("shelf", "Kitaplık", "rect", lx0 + 0.3, c.y0 + 0.2, 0, 0.9, 0.35, 2.0, "#8a6a4a"));
    o.push(S("plant", "Saksı bitkisi", "round", lx0 + 0.35, c.y1 - 0.35, 0, 0.45, 0.45, 1.2, "#5f8f4e"));
    o.push(S("lamp", "Ayaklı lamba", "round", lcx + sofaW / 2 + 0.35, c.y1 - 0.3, 0, 0.3, 0.3, 1.6, "#d9c9a0"));
    if (kind === "salonmutfak") {
      o.push(...kitchenRun(c.x1 - 0.02, -1, c.y0, kz));
      // yemek masası: mutfak ile oturma arasında; mutfak sırasından ≥ 1 m
      const dxn = Math.max(lx1 - 0.2, c.x1 - kz + 0.0);
      void dxn;
      const dy = Math.min(c.y1 - 1.5, c.y0 + 0.6 + 1.0 + 0.9);
      if (cd >= 3.6) o.push(...dining(c.x1 - kz / 2, dy + 0.4, 1.4, 0.8, 4, "Yemek masası (4 kişilik)"));
    }
  } else if (kind === "mutfak") {
    o.push(...kitchenRun(c.x0 + 0.02, 1, c.y0, cw));
    if (cd >= 3.4) o.push(...dining(cx, c.y1 - 1.0, 1.4, 0.8, 4, "Yemek masası (4 kişilik)"));
    else if (cd >= 2.9 && cw >= 2.2) o.push(withAlt(S("table2", "Kahvaltı masası", "rect", cx, c.y1 - 0.5, 0, 1.0, 0.6, 0.75, WOOD)));
    if (cd >= 3.0 && cw >= 3.4) o.push(S("washer", "Çamaşır makinesi", "rect", c.x1 - 0.31, c.y1 - 0.31, 180, 0.6, 0.6, 0.85, "#e6e9ec"));
  } else if (kind === "yemek") {
    o.push(...dining(cx, cy, 1.8, 0.9, 6, "Yemek masası (6 kişilik)"));
    o.push(S("buffet", "Büfe", "rect", cx, c.y0 + 0.25, 0, 1.6, 0.45, 0.9, DARK));
  } else if (kind === "yatak") {
    // yatak başı arka duvarda, ortada; yanlarda komodin; ayak ucunda sandık/şifonyer
    const bw = cw >= 3.0 ? 1.6 : 1.4;
    o.push(S("bed2", bw > 1.5 ? "Çift kişilik yatak (160×200)" : "Çift kişilik yatak (140×200)", "bed", cx, c.y0 + 1.0, 0, bw, 2.0, 0.5, "#d9c3a0"));
    o.push(S("night", "Komodin", "rect", cx - bw / 2 - 0.27, c.y0 + 0.22, 0, 0.45, 0.4, 0.5, WOOD));
    o.push(S("night", "Komodin", "rect", cx + bw / 2 + 0.27, c.y0 + 0.22, 0, 0.45, 0.4, 0.5, WOOD));
    // gardırop: önce ayak ucu duvarı (önü ≥ 90 cm), olmazsa yan duvar
    const ward = (w: number) => {
      const ws = [w, ...[1.6, 1.2, 0.9].filter((x) => x < w - 0.05)];
      const mk = (x: number, y: number, r: number, ww: number) => S("wardrobe", "Gardırop", "wardrobe", x, y, r, ww, 0.6, 2.2, "#c8b49a");
      const all: Spec[] = [];
      for (const ww of ws) all.push(mk(cx, c.y1 - 0.3, 180, ww), mk(c.x0 + 0.3, cy + 0.9, 270, ww), mk(c.x1 - 0.3, cy + 0.9, 90, ww), mk(c.x0 + 0.3, c.y1 - 1.2, 270, ww), mk(c.x1 - 0.3, c.y1 - 1.2, 90, ww));
      return withAlt(all[0], ...all.slice(1));
    };
    o.push(ward(Math.min(2.4, Math.max(1.6, cw - 1.2))));
    o.push(S("rug", "Halı", "rug", cx, c.y0 + 2.0, 0, Math.min(2.6, cw - 0.5), 2.2, 0.012, rugCol(c, 3)));
    if (cd >= 4.4) o.push(S("dresser", "Şifonyer", "rect", c.x1 - 0.3, cy - 0.2, 90, 1.0, 0.5, 0.9, WOOD));
    if (cw >= 3.6 && cd >= 3.6) o.push(S("arm", "Okuma koltuğu", "sofa", c.x1 - 0.55, c.y0 + 0.6 + 0.0, 90, 0.8, 0.8, 0.85, "#a8b89a"));
  } else if (kind === "cocuk") {
    o.push(S("bed1", "Tek kişilik yatak (90×200)", "bed", c.x0 + 0.46, c.y0 + 1.02, 0, 0.9, 2.0, 0.5, "#9fc3d9"));
    o.push(S("night", "Komodin", "rect", c.x0 + 1.17, c.y0 + 0.22, 0, 0.4, 0.4, 0.5, WOOD));
    o.push(S("kdesk", "Çalışma masası", "rect", c.x1 - 0.65, c.y0 + 0.3, 0, 1.2, 0.6, 0.74, "#d8b48a"));
    o.push(S("chair", "Sandalye", "chair", c.x1 - 0.65, c.y0 + 0.95, 180, 0.45, 0.45, 0.9, OAK));
    o.push(withAlt(S("wardrobe", "Gardırop", "wardrobe", c.x1 - 0.7, c.y1 - 0.3, 180, 1.2, 0.6, 2.2, "#c8b49a"), S("wardrobe", "Gardırop", "wardrobe", c.x1 - 0.3, cy + 0.4, 90, 1.2, 0.6, 2.2, "#c8b49a")));
    if (cw >= 3 && cd >= 3) o.push(S("rug", "Oyun halısı", "rug", cx, cy + 0.4, 0, 1.6, 1.6, 0.012, rugCol(c, 5)));
  } else if (kind === "banyo") {
    // yaş bölge köşede (duş / küvet), klozet ve lavabo karşıda; her birinin önü ≥ 60 cm serbest
    const big = cw * cd >= 5.5 && Math.max(cw, cd) >= 2.6;
    if (big) o.push(S("tub", "Küvet (75×170)", "tub", c.x0 + 0.38, c.y0 + 0.86, 0, 0.75, 1.7, 0.55, WHITE));
    else o.push(S("shower", "Duş teknesi (90×90)", "shower", c.x0 + 0.46, c.y0 + 0.46, 0, 0.9, 0.9, 0.1, WHITE));
    o.push(S("wc", "Klozet", "toilet", c.x1 - 0.5, c.y0 + 0.37, 0, 0.4, 0.7, 0.8, WHITE));
    const vn = (x: number, y: number, r: number, w = 0.8) => S("vanity", "Lavabo dolabı", "sink", x, y, r, w, 0.45, 0.85, WHITE);
    // kapı yanında kalırsa farklı duvarlara dene: karşı duvar, yan duvarlar, klozetin yanı
    o.push(withAlt(vn(c.x1 - 0.46, c.y1 - 0.24, 180), vn(c.x0 + 0.46, c.y1 - 0.24, 180), vn(c.x1 - 0.24, cy + 0.3, 90), vn(c.x0 + 0.24, cy + 0.3, 270), vn(cx, c.y0 + 0.24, 0, 0.7), vn(c.x1 - 1.3, c.y0 + 0.24, 0, 0.6), vn(cx, c.y1 - 0.24, 180, 0.6), vn(c.x1 - 0.24, cy + 0.5, 90, 0.5), vn(c.x0 + 0.24, cy + 0.5, 270, 0.5), vn(c.x1 - 0.3, c.y1 - 0.24, 180, 0.5), vn(c.x0 + 0.3, c.y1 - 0.24, 180, 0.5)));
    if (cd >= 2.6 && cw >= 2.2) o.push(S("washer", "Çamaşır makinesi", "rect", c.x0 + 0.31, c.y1 - 0.31, 180, 0.6, 0.6, 0.85, "#e6e9ec"));
    o.push(S("rad", "Havlu radyatörü", "rect", c.x0 + 0.05, cy + 0.2, 90, 0.5, 0.1, 1.0, "#e9edf0", 1.3));
    if (big) o.push(S("bin", "Çamaşır sepeti", "round", c.x1 - 0.25, c.y1 - 1.2, 0, 0.35, 0.35, 0.55, "#cfc7b4"));
    o.push(S("rug", "Banyo paspası", "rug", c.x1 - 0.95, c.y1 - 0.85, 0, 0.75, 0.55, 0.012, rugCol(c, 4)));
  } else if (kind === "wc") {
    o.push(S("wc", "Klozet", "toilet", cx, c.y0 + 0.37, 0, 0.4, 0.7, 0.8, WHITE));
    // lavabo klozetin önüne değil: karşı duvar, yan duvar ya da klozetin yanı (hangisi sığarsa; zorunlu boşluklar place() içinde denetlenir)
    const sk = (x: number, y: number, r: number, w = 0.4) => S("sinkS", "Küçük lavabo", "sink", x, y, r, w, 0.3, 0.85, WHITE);
    o.push(withAlt(sk(cx, c.y1 - 0.16, 180), sk(c.x1 - 0.16, c.y0 + 1.15, 90), sk(c.x0 + 0.16, c.y0 + 1.15, 270), sk(c.x1 - 0.2, c.y0 + 0.2, 0), sk(c.x0 + 0.2, c.y0 + 0.2, 0), sk(c.x1 - 0.17, c.y0 + 0.17, 0, 0.32), sk(c.x0 + 0.17, c.y0 + 0.17, 0, 0.32), sk(c.x1 - 0.16, c.y1 - 0.6, 90, 0.32), sk(c.x0 + 0.16, c.y1 - 0.6, 270, 0.32)));
  } else if (kind === "calisma") {
    if (cw >= 2.4 && cd >= 2.4) o.push(S("rug", "Halı", "rug", cx, c.y0 + 1.3, 0, Math.min(2.2, cw - 0.6), 1.7, 0.012, rugCol(c, 1)));
    o.push(S("kdesk", "Çalışma masası", "rect", cx, c.y0 + 0.36, 0, 1.4, 0.7, 0.74, "#d8b48a"));
    o.push(S("chair", "Ofis sandalyesi", "chair", cx, c.y0 + 1.1, 180, 0.55, 0.55, 0.95, "#3a3d42"));
    o.push(S("shelf", "Kitaplık", "wardrobe", c.x0 + 0.5, c.y1 - 0.2, 180, 0.9, 0.35, 2.0, "#8a6a4a"));
    o.push(S("shelf", "Kitaplık", "wardrobe", c.x0 + 1.5, c.y1 - 0.2, 180, 0.9, 0.35, 2.0, "#8a6a4a"));
    o.push(S("arm", "Okuma koltuğu", "sofa", c.x1 - 0.6, c.y1 - 0.6, 180, 0.85, 0.85, 0.85, "#a8b89a"));
  } else if (kind === "camasir") {
    o.push(S("washer", "Çamaşır makinesi", "rect", c.x0 + 0.32, c.y0 + 0.32, 0, 0.6, 0.6, 0.85, "#e6e9ec"));
    o.push(S("dryer", "Kurutma makinesi", "rect", c.x0 + 0.95, c.y0 + 0.32, 0, 0.6, 0.6, 0.85, "#e6e9ec"));
    o.push(S("sinkS", "Çamaşır teknesi", "sink", c.x0 + 1.75, c.y0 + 0.3, 0, 0.6, 0.55, 0.85, WHITE));
    o.push(S("shelf", "Raf", "wardrobe", cx, c.y1 - 0.2, 180, Math.min(1.6, cw - 0.2), 0.35, 2.0, "#bfb3a0"));
    o.push(S("bin", "Çamaşır sepeti", "round", c.x1 - 0.3, cy, 0, 0.4, 0.4, 0.6, "#cfc7b4"));
  } else if (kind === "kiler") {
    o.push(S("shelf", "Raf", "wardrobe", cx, c.y0 + 0.22, 0, Math.min(1.8, cw - 0.2), 0.4, 2.0, "#bfb3a0"));
    if (cd >= 2.4) o.push(S("shelf", "Raf", "wardrobe", cx, c.y1 - 0.22, 180, Math.min(1.8, cw - 0.2), 0.4, 2.0, "#bfb3a0"));
  } else if (kind === "hol") {
    // giriş: kapının yanında portmanto (üç mont), ayakkabılık, oturma bankı, ayna ve paspas
    const wallL = cw >= cd ? cw : cd;
    if (cw >= 1.3 || cd >= 1.3) {
      o.push(S("coat", "Portmanto (askılık)", "rect", c.x0 + 0.65, c.y0 + 0.08, 0, 1.2, 0.04, 1.0, "#8a6a4a", 1.1));
      for (let k = 0; k < 3; k++) o.push(S("jacket", "Mont", "rect", c.x0 + 0.3 + k * 0.38, c.y0 + 0.14, 0, 0.34, 0.1, 0.8, ["#3a4a5c", "#8a3b32", "#4d5d48"][k], 1.12));
      o.push(S("hshelf", "Şapka rafı", "rect", c.x0 + 0.65, c.y0 + 0.15, 0, 1.2, 0.28, 0.04, "#8a6a4a", 2.1));
      o.push(S("bench", "Oturma bankı", "rect", c.x0 + 0.65, c.y0 + 0.3, 0, 1.0, 0.38, 0.45, "#a07a52"));
      o.push(S("shoe", "Ayakkabılık", "rect", c.x0 + 1.75, c.y0 + 0.19, 0, 0.9, 0.35, 1.1, "#d6cfc2"));
      o.push(S("mirror", "Boy aynası", "rect", c.x0 + 2.55, c.y0 + 0.05, 0, 0.5, 0.04, 1.5, "#cfe3ee", 0.4));
    }
    if (wallL >= 2.2 && Math.min(cw, cd) >= 1.5) o.push(S("rug", "Koridor halısı", "rug", cx, cy + 0.2, 0, 0.9, 1.6, 0.012, rugCol(c, 2)));
    o.push(S("plant", "Saksı bitkisi", "round", c.x1 - 0.3, c.y1 - 0.3, 0, 0.4, 0.4, 1.1, "#5f8f4e"));
  }
  return o;
}

function turned(specs: Spec[], c: Box, t: number): Spec[] {
  const mx2 = c.x0 + c.x1, my2 = c.y0 + c.y1;
  const one = (s0: Spec): Spec => {
    const s = { ...s0 };
    if (t === 1 || t === 3) { s.x = mx2 - s.x; s.rot = (360 - s.rot) % 360; }
    if (t === 2 || t === 3) { s.y = my2 - s.y; s.rot = (540 - s.rot) % 360; }
    return s;
  };
  return specs.map((s0) => {
    const s = one(s0) as Alt;
    const al = (s0 as Alt).alts;
    if (al) s.alts = al.map(one);
    return s;
  });
}

/** düzeni x/y eksenleri değiştirerek (yatak başı yan duvara gelsin diye) çevirir */
function transposed(kind: string, c: Box): Spec[] {
  const ct: Box = { x0: c.y0, x1: c.y1, y0: c.x0, y1: c.x1 };
  const one = (s: Spec): Spec => ({ ...s, x: s.y, y: s.x, rot: (630 - s.rot) % 360 });
  return layout(kind, ct).map((s0) => { const s = one(s0) as Alt; const al = (s0 as Alt).alts; if (al) s.alts = al.map(one); return s; });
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
    stairs: (fl.stairs ?? []).map((st) => ({ ...st, ...rotP(st, -a), rot: st.rot - (a * 180) / Math.PI })),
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

/** eşyanın önündeki zorunlu boş alan (derinlik, genişlik) — m */
const CLEAR: Record<string, [number, number]> = { wc: [0.55, 0.7], vanity: [0.45, 0.6], sinkS: [0.4, 0.5], shower: [0.45, 0.6], tub: [0.45, 0.6], sinkK: [0.5, 0.8], cooker: [0.5, 0.6], washer: [0.45, 0.6], wardrobe: [0.5, 0.8], dish: [0.45, 0.6] };
function zoneOf(s: { key: string; x: number; y: number; rot: number; w: number; d: number }) {
  const z = CLEAR[s.key];
  if (!z) return null;
  const a = (s.rot * Math.PI) / 180, off = s.d / 2 + z[0] / 2;
  return { x: s.x - Math.sin(a) * off, y: s.y + Math.cos(a) * off, rot: s.rot, w: z[1], d: z[0] };
}
const IMPORTANT = new Set(["sofa3", "bed2", "bed1", "counter120", "cooker", "sinkK", "fridge", "wc", "shower", "vanity", "table6", "table4", "kdesk", "coat", "washer", "bed2", "dish"]);
function place(fl: Floor, reg: Region, kind: string, uid: () => string, onlyTurn?: number): Item[] {
  // bölgenin içindeki en büyük dikdörtgen (L odalarda ana kısım)
  const c = maxRect(reg);
  if (DBG) console.log("box", (c.x1 - c.x0).toFixed(2), (c.y1 - c.y0).toFixed(2));
  // kapı önü serbest bölgeler
  const doorZ: { x: number; y: number; r: number; hw: number }[] = [];
  for (const o of fl.openings) {
    if (o.kind !== "door") continue;
    const w = fl.walls.find((q) => q.id === o.wall);
    if (!w) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    doorZ.push({ x: w.a.x + ((w.b.x - w.a.x) * o.pos) / L, y: w.a.y + ((w.b.y - w.a.y) * o.pos) / L, r: o.w / 2 + 0.4, hw: o.w / 2 });
  }
  const stairObs = (fl.stairs ?? []).map((st) => { const b = stairBox(st, fl.height); return { x: st.x, y: st.y, rot: st.rot, w: b.W + 0.5, d: b.D + 0.5, shape: "rect", elev: 0 }; });
  const existing = [...fl.items.filter((it) => inRegion(reg, it)), ...stairObs] as Item[];
  const ok = (s: Spec, placed: Spec[]) => {
    for (const p of samples(s, -0.08)) {
      if (!inRegion(reg, p)) { if (DBG) console.log(" out", s.name); return false; }
      if (doorZ.some((z) => Math.hypot(p.x - z.x, p.y - z.y) < (s.key === "sinkS" || s.key === "vanity" ? z.hw + 0.08 : z.r))) { if (DBG) console.log(" door", s.name); return false; }
    }
    if (s.shape === "rug") return true;
    const mine = samples(s, -0.1);
    const high = (x: { elev?: number }) => (x.elev ?? 0) > 1;
    const hits = (pts: { x: number; y: number }[], q: { x: number; y: number; rot: number; w: number; d: number }) => {
      const a = (-q.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      return pts.some((p) => { const dx = p.x - q.x, dy = p.y - q.y; return Math.abs(dx * cs - dy * sn) < q.w / 2 && Math.abs(dx * sn + dy * cs) < q.d / 2; });
    };
    // kullanım boşluğu: klozet/lavabo/duş/ocak/gardırop önü kapanmasın (karşılıklı)
    const tight = samples(s, -0.02);
    const myZone = zoneOf(s);
    const myZonePts = myZone ? samples(myZone, -0.04) : [];
    for (const q of placed) {
      if ((q as Spec).shape === "rug" || high(q) || high(s)) continue;
      const qz = zoneOf(q);
      if (qz && hits(tight, qz)) return false;
      if (myZone && myZonePts.length && hits(samples(q, -0.02), myZone)) return false;
    }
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
  for (let variant = 0; variant < (kind === "yatak" ? 2 : 1); variant++) {
  if (variant === 1 && best.some((b) => b.key === "bed2")) break; // yan duvara yatak yalnız baş duvara sığmazsa denenir
  for (let t = 0; t < 4; t++) {
    if (onlyTurn !== undefined && variant === 0 && t !== onlyTurn) continue;
    const placed: Spec[] = [];
    for (const s of [...turned(variant === 1 ? transposed(kind, c) : layout(kind, c), c, t)].sort((a, b) => Number(!IMPORTANT.has(a.key)) - Number(!IMPORTANT.has(b.key)))) {
      const { alts, ...base } = s as Alt;
      let done = false;
      for (const cand of [base as Spec, ...(alts ?? [])]) {
        for (const [dx, dy] of NUDGE) {
          const q = along(cand, dx, dy);
          if (ok(q, placed)) { placed.push(q); done = true; break; }
        }
        if (done) break;
      }
    }
    if (score(placed) > score(best)) best = placed;
  }
  }
  // aynalar lavabonun arkasındaki duvara asılır (lavabo hangi duvara denk geldiyse)
  const mirrors: Spec[] = best.filter((s) => s.key === "vanity" || s.key === "sinkS").map((s) => {
    const a = (s.rot * Math.PI) / 180, ly = -s.d / 2 + 0.02;
    return S("wmirror", s.key === "vanity" ? "Banyo aynası" : "Ayna", "rect", s.x - ly * Math.sin(a), s.y + ly * Math.cos(a), s.rot, Math.min(s.w - 0.1, 0.7), 0.04, s.key === "vanity" ? 0.8 : 0.6, "#cfe3ee", 1.2);
  });
  return [...best, ...mirrors].map((s) => ({ ...s, id: uid(), elev: s.elev ?? 0 }));
}

/** kattaki eşyasız odaları doldur */
export function furnishFloor(fl0: Floor, uid: () => string, turnOf?: Record<string, number | undefined>): { items: Item[]; rooms: number } {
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
    const its = place({ ...fl, items: [...fl.items, ...out] }, reg, kind, uid, turnOf?.[room.id]);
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
  camasir: [["fayans", ["#d9d4ca", "#cfd6d8"]]],
  hol: [["marble", ["#eadfcf", "#ddd3c3"]]],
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
