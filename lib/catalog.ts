/* Gerçek ürün kataloğu: fiyatlar 9 Aralık 2026'da Arçelik, İstikbal ve Koçtaş sitelerinden alındı (TL, KDV dahil, kampanyasız liste fiyatı).
   Fiyatlar değişir; güncel fiyat için bağlantıya bak. Eşya anahtarı → ürün. */
export const CATALOG_DATE = "09.12.2026";
export type Product = { brand: "Arçelik" | "İstikbal" | "Koçtaş"; name: string; model: string; price: number; /** kaç adet birden satılıyor (2'li sandalye = 2) */ pack?: number; url: string; note?: string; /** ürün fotoğrafı (satıcı sitesinden) */ img: string; /** gerçek ölçü: genişlik × derinlik × yükseklik, cm (sitedeki özellikler kısmından) */ dims?: string };

const A = "https://www.arcelik.com.tr";
const AI = (f: string) => `https://www.arcelik.com.tr/media/resize/${f}/265Wx265H/image.png`;
const II = (f: string) => `https://www.istikbal.com.tr/idea/kc/80/myassets/products/${f}`;
const KI = (id: string, f: string) => `https://koctas-img.mncdn.com/mnpadding/300/300/ffffff/productimages/${id}/${id}_1_MC/${f}.jpg`;
const K = (p: string) => `https://www.koctas.com.tr${p}`;
const IU = (p: string) => `https://www.istikbal.com.tr/urun/${p}`;

export const P = {
  fridge: { brand: "Arçelik", name: "No Frost alttan donduruculu buzdolabı", model: "270475 MB", price: 53499, dims: "70 × 75 × 187", img: AI("7202920104_MDM2_LOW_1.png"), url: A + "/alttan-donduruculu-buzdolabi/270475-mb-buzdolabi" },
  washer: { brand: "Arçelik", name: "10 Kg çamaşır makinesi (SuperWash)", model: "10122", price: 42999, dims: "60 × 58 × 85", img: AI("457100070000_MDM2_LOW_1.png"), url: A + "/10-kg-camasir-makinesi/10122-superwash-teknolojili-camasir-makinesi" },
  dryer: { brand: "Arçelik", name: "8 Kg kurutma makinesi", model: "802 KMX", price: 35699, dims: "60 × 55 × 85", img: AI("7184170120_MDM2_LOW_1.png"), url: A + "/8-kg-kurutma-makinesi/802-kmx-kurutma-makinesi" },
  dish: { brand: "Arçelik", name: "Solo bulaşık makinesi (Prestige)", model: "A 710 si", price: 31499, dims: "60 × 60 × 85", img: AI("7638810177_MDM2_LOW_1.png"), url: A + "/prestige-serisi-solo-bulasik-makinesi/a-710-si-bulasik-makinesi" },
  cooker: { brand: "Arçelik", name: "Kuzine fırın (ocak + fırın)", model: "CK 100 S", price: 99999, dims: "100 × 60 × 90", img: AI("7726586415_MDM2_LOW_1.png"), url: A + "/kuzine-firin/ck-100-s-firin" },
  hood: { brand: "Arçelik", name: "Ankastre duvar tipi davlumbaz", model: "ADE 606-2 G", price: 18999, dims: "60 × 42 × 114", img: AI("7704331102_MDM2_LOW_1.png"), url: A + "/ankastre-duvar-tipi-davlumbaz/ade-606-2-g-ankastre-davlumbaz" },
  tvset: { brand: "Arçelik", name: 'Imperium 9 AI QLED 55" 4K Google TV', model: "A 955 C AI", price: 50899, dims: "123 × 37 × 76 (ayaklı)", img: AI("HC7T00_MDM2_LOW_1.png"), url: A + "/smart-tv/a-955-c-ai-smart-tv" },

  tvunit: { brand: "İstikbal", name: "TV ünitesi", model: "Fiona", price: 15187, dims: "183 × 47 × 60", img: II("865/fiona-tv-unitesi001.jpg?revision=1760084882"), url: IU("fiona-tv-unitesi") },
  sofa: { brand: "İstikbal", name: "Koltuk takımı", model: "Alin", price: 37497, dims: "224 × 91 × 84 (3'lü)", note: "3+3+1 takım", img: II("747/alin-koltuk-takimi003.jpg?revision=1768282851"), url: IU("alin-koltuk-takimi") },
  armchair: { brand: "İstikbal", name: "Berjer", model: "Legato", price: 11999, dims: "76 × 88 × 93", img: II("454/legato-koltuk-takimi059.jpg?revision=1795496131"), url: IU("legato-berjer") },
  tableK: { brand: "İstikbal", name: "Mutfak masası", model: "Marconi", price: 11990, dims: "100 × 100 × 76", img: II("352/marconi-mutfak-masa-sandalyesi4.jpg?revision=1787834436"), url: IU("marconi-mutfak-masasi") },
  table6: { brand: "İstikbal", name: "Yemek masası (sabit)", model: "Destina", price: 21935, dims: "200 × 100 × 76", img: II("815/destina-yemek-odasi042.jpg?revision=1772018485"), url: IU("destina-sabit-masa") },
  chairs: { brand: "İstikbal", name: "2'li sandalye", model: "Legato 8250", price: 13768, pack: 2, dims: "41,5 × 52 × 92 (tanesi)", img: II("543/zzz31.jpg?revision=1768462470"), url: IU("legato-8250-2li-sandalye") },
  bedroom: { brand: "İstikbal", name: "Yatak odası takımı (karyola, gardırop, komodin, şifonyer)", model: "Truva", price: 61797, dims: "ana parça 254 × 62 × 210", img: II("083/truva-yatak-odasi001.jpg?revision=1794378161"), url: IU("truva-yatak-odasi-takimi") },
  mattress: { brand: "İstikbal", name: "Yatak", model: "Optimal S", price: 8399, dims: "90 × 190 (ürün kodundan)", img: II("373/alfa-baza-cooler-s-baslik-optimal-s-yatak030.jpg?revision=1793003606"), url: IU("optimal-s-yatak") },
  youth: { brand: "İstikbal", name: "Genç odası takımı (karyola, gardırop, komodin, çalışma masası)", model: "Daisy", price: 36700, dims: "ana parça 139 × 60 × 210", img: II("288/daisy-genc-odasi001.jpg?revision=1791202512"), url: IU("daisy-genc-odasi-takimi") },

  wc: { brand: "Koçtaş", name: "Alttan çıkışlı klozet (Creavit)", model: "Pa300 Pitta", price: 5880, dims: "37 × 70 × 39,5", img: KI("5003551545", "9549892124722_1784278829069"), url: K("/creavit-pa300-pitta-alttan-cikisli-klozet-beyaz/p/5003551545") },
  vanity: { brand: "Koçtaş", name: "80 cm lavabolu banyo dolabı (Karen Banyo)", model: "Ege", price: 4559, dims: "80 × 45 × 50", img: KI("5001347162", "9206569762866_1741705242516"), url: K("/karen-banyo-ege-80-cm-lavabolu-alt-banyo-dolabi-kapakli-banyo-alt-dolabi-seramik-lavabo-dahil/p/5001347162") },
  shower: { brand: "Koçtaş", name: "90x90 kare duş teknesi (panelli)", model: "SHOWER 90x90", price: 6798, dims: "90 × 90", img: KI("5002588617", "9417284223026_1753171239759"), url: K("/shower-shower-90x90-kare-dus-teknesi-panelli/p/5002588617") },
  tub: { brand: "Koçtaş", name: "170x75x55 düz küvet (Sırduş)", model: "170x75x55", price: 32719.9, dims: "170 × 75 × 55", img: KI("5002168840", "9362268520498_1759834828528"), url: K("/sirdus-170x75x55-duz-kuvet/p/5002168840") },
  doorIn: { brand: "Koçtaş", name: "Amerikan panel oda kapısı (Teta Home)", model: "Toros 77x203", price: 7224.92, dims: "77 × 203 (kasa 18)", img: KI("5000477485", "8992095993906_1771063248086"), url: K("/teta-home-toros-amerikan-panel-kapi-77x203-cm-oda-kapisi-gri/p/5000477485") },
  doorOut: { brand: "Koçtaş", name: "Dış iklim çelik kapı (Seka Kapı)", model: "Dış İklim", price: 20500, dims: "95 × 205 (kasa 25)", img: KI("5000423613", "8976502358066_1700146850418"), url: K("/seka-kapi-dis-iklim-celik-kapi/p/5000423613") },
  laminate: { brand: "Koçtaş", name: "Laminat parke 8 mm, Castle Meşe (Stepclick)", model: "2,374 m² paket", price: 830.66, note: "349,90 TL/m²", img: KI("1000391349", "8825822871602_1758885467394"), url: K("/stepclick-castle-mese-derzsiz-8-mm-sinif-31-laminant-parke-2-374-m2/p/1000391349") },
  tile: { brand: "Koçtaş", name: "60x60 seramik karo (Kalebodur)", model: "Code Kemik Mat, 1,75 m² kutu", price: 999.9, dims: "60 × 60", img: KI("1000810326", "9501500997682_1772451106170"), url: K("/kalebodur-60x60-code-kemik-mat-rek-t-1-75-m2/p/1000810326") },
} satisfies Record<string, Product>;

export const LAMINATE_M2 = 2.374, TILE_M2 = 1.75;

/** eşya anahtarı (+ oda türü) → alınacak ürünler; kaç adet eşya o kadar ürün (sandalye hariç, pack ile) */
export function productsFor(key: string, kind: string | null): { p: Product; included?: string }[] {
  const inc = (what: string) => [{ p: { ...P.bedroom, price: 0 }, included: what }];
  switch (key) {
    case "fridge": return [{ p: P.fridge }];
    case "washer": return [{ p: P.washer }];
    case "dryer": return [{ p: P.dryer }];
    case "dish": return [{ p: P.dish }];
    case "cooker": return [{ p: P.cooker }];
    case "hood": return [{ p: P.hood }];
    case "tv": return [{ p: P.tvunit }, { p: P.tvset }];
    case "sofa3": return [{ p: P.sofa }];
    case "arm": return [{ p: P.armchair }];
    case "table4": return [{ p: P.tableK }];
    case "table6": return [{ p: P.table6 }];
    case "chair": return kind === "calisma" || kind === "cocuk" ? [] : [{ p: P.chairs }];
    case "bed2": return [{ p: P.bedroom }, { p: P.mattress }];
    case "bed1": return [{ p: P.youth }, { p: P.mattress }];
    case "night": case "wardrobe": case "dresser": case "kdesk":
      return kind === "cocuk" ? [{ p: { ...P.youth, price: 0 }, included: "Genç odası takımına dahil" }] : kind === "yatak" ? inc("Yatak odası takımına dahil") : [];
    case "wc": return [{ p: P.wc }];
    case "vanity": return [{ p: P.vanity }];
    case "shower": return [{ p: P.shower }];
    case "tub": return [{ p: P.tub }];
    default: return [];
  }
}

/** 3D'de eşyanın önüne kaplanan gerçek ürün fotoğrafı (Next görsel hizmeti üzerinden küçültülür, aynı kökenden gelir) */
const FRONT: Record<string, Product> = { fridge: P.fridge, washer: P.washer, dish: P.dish, cooker: P.cooker };
export const photoKeys = Object.keys(FRONT);
export function productPhotoUrl(key: string): string | null {
  const p = FRONT[key];
  return p ? `/_next/image?url=${encodeURIComponent(p.img)}&w=384&q=85` : null;
}
