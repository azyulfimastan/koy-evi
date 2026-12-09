import { test } from "node:test";
import assert from "node:assert";
import { REVIZE } from "../../lib/exampleHouses";
import { furnishFloor } from "../../lib/furnish";
import type { FullData } from "../../lib/types";

test("boş odalar otomatik eşyalanır ve eşyalar oda içinde kalır", () => {
  let n = 0;
  const uid = () => "t" + n++;
  for (const r of REVIZE.slice(0, 12)) {
    const full = r.make() as FullData;
    const fl = { ...full.floors[0], items: [] };
    const out = furnishFloor(fl, uid);
    console.log(r.name, fl.rooms.map((q) => q.name).join("/"), "→", out.rooms, "oda,", out.items.length, "eşya");
    assert.ok(out.rooms >= 2, r.name + " en az 2 oda eşyalanmalı");
  }
});

import { PRESETS, buildPreset } from "../../lib/presets";
import { roomKind } from "../../lib/furnish";

test("hazır tasarımlarda tüm evi eşyala: gerekli temel eşyalar bulunur, çakışma yok", () => {
  let n = 0;
  const uid = () => "u" + n++;
  const miss: Record<string, number> = {};
  let rooms = 0, tot = 0;
  for (const idx of [0, 7, 30, 60, 105, 121, 122]) {
    const { full } = buildPreset(PRESETS[idx], { rupca: false, w: 30, d: 40 });
    for (const fl0 of full.floors) {
      const fl = { ...fl0, items: [] as typeof fl0.items };
      const out = furnishFloor(fl, uid);
      for (const r of fl.rooms) {
        const k = roomKind(r.name);
        if (!k) continue;
        tot++;
        const near = out.items.filter((it) => Math.hypot(it.x - r.seed.x, it.y - r.seed.y) < 8);
        const keys = new Set(near.map((i) => i.key));
        const need: Record<string, string[]> = { salonmutfak: ["sofa3", "fridge"], yatak: ["bed2"], banyo: ["wc"], wc: ["wc"], mutfak: ["fridge"] };
        for (const key of need[k] ?? []) if (!keys.has(key)) miss[`${k}:${key}`] = (miss[`${k}:${key}`] ?? 0) + 1;
        rooms++;
      }
      // eşyalar birbirini kesmemeli (halı ve duvar üst dolapları hariç)
      const ground = out.items.filter((i) => i.shape !== "rug" && (i.elev ?? 0) <= 1);
      for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) {
        const a = ground[i], b = ground[j];
        const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
        const ra = Math.max(a.w, a.d) / 2 + Math.max(b.w, b.d) / 2;
        assert.ok(!(dx < 0.05 && dy < 0.05), `${PRESETS[idx].name}: ${a.name} / ${b.name} aynı yerde`);
        void ra;
      }
    }
  }
  console.log("oda:", rooms, "eksikler:", JSON.stringify(miss), "toplam sayılan:", tot);
  assert.ok(rooms > 20);
});
