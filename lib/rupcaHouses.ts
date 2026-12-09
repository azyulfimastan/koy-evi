import { steelEntrance } from "./solar";
import { garageObjs, hobiObj } from "./outb";
import { siteEntrance, siteLandscape, solarFit } from "./solar";
/* RUPCA EV SON 1–3: alt 120 m² + üst 120 m² (+2 balkon ≈ 140 m²), önü verande / kış bahçesi.
   Evler "Bizim köy arsası"na, güneye (GGD) bakacak şekilde yerleştirilmiş gelir; konum scripts/place.ts ile hesaplandı. */
import { defaultSpec, generate, newId } from "./wizard";
import { fixRoads } from "./roadfix";
import { PLOT_R_FULL, PLOT_R_MAIN } from "./ourPlot";
import type { RoomType, WRoom, WSpec } from "./wizard";

type RDef = [RoomType, number, number];
const FLAT0: RDef[] = [["salon", 6.5, 4.4], ["mutfak", 4, 3.6], ["yatak", 4, 3.8], ["cocuk", 3.5, 3.2], ["calisma", 3, 2.8], ["banyo", 3, 2.2], ["wc", 1.6, 2], ["depo", 2.5, 2]];
const FLAT1: RDef[] = [["salon", 5.5, 4], ["yatak", 4.2, 4], ["yatak", 4, 3.6], ["yatak", 3.8, 3.4], ["cocuk", 3.5, 3.2], ["calisma", 3.2, 2.8], ["banyo", 3, 2.3], ["wc", 1.6, 2]];
function scaled(list: RDef[], target: number, block?: number): WRoom[] {
  const sum = list.reduce((a, [, w, d]) => a + w * d, 0);
  const k = Math.sqrt(target / sum);
  return list.map(([type, w, d]) => ({ id: newId(), type, w: Math.round(w * k * 10) / 10, d: Math.round(d * k * 10) / 10, block }));
}
const room = (type: RoomType, w: number, d: number, block?: number, band?: "S" | "N"): WRoom => ({ id: newId(), type, w, d, block, band });

export type Pos = { px: number; py: number; hrot: number };
export type RupcaDef = { key: string; name: string; desc: string; variant: 1 | 2 | 3; pos: Pos };

export function buildRupca(variant: 1 | 2 | 3, pos?: Pos): ReturnType<typeof generate> {
  const s: WSpec = { ...defaultSpec(), corridor: false };
  s.floors = 2; s.height = 2.8; s.autoSize = false; s.furnish = false;
  s.plinth = 0.3; s.entryStair = true; s.upperExt = false; s.innerStair = true;
  s.ourPlot = true;
  const f0 = scaled(FLAT0, 118, 0), f1 = scaled(FLAT1, 118, 0);
  if (variant === 1) {
    // dikdörtgen + geniş verande (sundurma) cephede
    s.shape = "rect"; s.houseW = 14; s.houseD = 10.5; s.wings = [];
    f0.unshift(room("sundurma", 8, 3.2, 0, "S"));
    f1.push(room("calisma", 3, 3, 0));
    s.roof = "hip";
    s.balconies = [{ id: newId(), floor: 1, side: "S", w: 4, d: 1.5 }, { id: newId(), floor: 1, side: "E", w: 3, d: 1.4 }];
  } else if (variant === 2) {
    // dikdörtgen + cam kış bahçesi (açılır kapanır cam kapılı)
    s.shape = "rect"; s.houseW = 14; s.houseD = 10.5; s.wings = [];
    f0.unshift(room("kisbahcesi", 5.5, 3.8, 0, "S"));
    f1.push(room("calisma", 3, 3, 0));
    s.roof = "hip";
    s.balconies = [{ id: newId(), floor: 1, side: "S", w: 3.6, d: 1.5 }, { id: newId(), floor: 1, side: "W", w: 2.8, d: 1.4 }];
  } else {
    // L şekilli: yan kanatta kış bahçesi, ön tarafta ayrıca balkonlar
    s.shape = "custom"; s.houseW = 13; s.houseD = 9.5;
    s.wings = [{ id: newId(), to: 0, side: "S", align: 0, w: 5, d: 4 }];
    f0.push(room("kisbahcesi", 5, 4, 1));
    f1.push(room("yatak", 5, 4, 1));
    s.roof = "gable";
    s.balconies = [{ id: newId(), floor: 1, side: "E", w: 3.4, d: 1.5 }, { id: newId(), floor: 1, side: "S", w: 3, d: 1.4 }];
  }
  s.rooms = [f0, f1];
  s.pitch = 30;
  if (pos) { s.px = pos.px; s.py = pos.py; s.hrot = pos.hrot; s.entrySide = "W"; }
  return generate(s);
}

export const RUPCA_POS: Record<1 | 2 | 3, Pos> = {
  1: { px: 24.5, py: 30, hrot: -30 },
  2: { px: 24.5, py: 30, hrot: -30 },
  3: { px: 25, py: 29.5, hrot: -30 },
};
const RN = { 1: "Dikdörtgen · geniş verande", 2: "Dikdörtgen · cam kış bahçesi", 3: "L şekilli · yan kış bahçesi" } as const;
export const RUPCA: { key: string; name: string; desc: string; ask?: "triangle"; make: (opt?: { tri?: boolean }) => unknown }[] = ([1, 2, 3] as const).map((v) => ({
  key: `rupca${v}`,
  name: `RUPCA EV SON ${v}`,
  desc: `${RN[v]} · arsa 1618 m² (+176 m² üçgen seçilebilir) · alt ~120 m² · üst ~120 m² + 2 balkon · hobi yeri + garaj dahil · güneydoğuya bakar`,
  ask: "triangle",
  make: (opt?: { tri?: boolean }) => {
    const full = buildRupca(v, RUPCA_POS[v]).full;
    full.plot.points = (opt?.tri ? PLOT_R_FULL : PLOT_R_MAIN).map((q) => ({ ...q }));
    // hobi yeri (kuzey, evin arkası) + garaj (batı yola yakın, girişte); yerleri ev konumuna göre hesaplandı
    const two = v === 2;
    const gk = two ? "g2" : "g1";
    const garX = two ? 7.5 : 6;
    full.env.objs.push(
      hobiObj(23.5, 8, newId()),
      ...garageObjs(gk, garX, 33.5, true, newId),
    );
    fixRoads(full, newId, full.plot.points);
    steelEntrance(full);
    solarFit(full);
    full.env.objs.push(...siteEntrance(full, newId, { gate: { x: 3.0, y: 38.5 }, garage: { x: garX, y: 33.5, d: 6.3 } }));
    siteLandscape(full, newId, { x: 3.0, y: 38.5 });
    return full;
  },
}));
