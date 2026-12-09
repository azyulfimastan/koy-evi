import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";
import { furnishFloor, dressRooms } from "../../lib/furnish";
import { shoppingList } from "../../lib/shopping";
import { P } from "../../lib/catalog";

const mk = (i: number) => {
  const full = buildPreset(PRESETS[i], { rupca: false, w: 30, d: 40 }).full;
  let n = 0;
  return { ...full, floors: full.floors.map((fl) => { const r = furnishFloor(fl, () => "u" + n++ as never); return { ...fl, rooms: dressRooms(fl.rooms), items: [...fl.items, ...r.items] }; }) };
};

test("katalog: her ürünün fotoğrafı, bağlantısı ve fiyatı var", () => {
  for (const [k, p] of Object.entries(P)) {
    assert.ok(p.img.startsWith("https://"), k + " img");
    assert.ok(p.url.startsWith("https://"), k + " url");
    assert.ok(p.price > 0, k + " fiyat");
  }
});

test("eşya listesi: oda oda ürün, toplam satırların toplamı", () => {
  for (const i of [0, 30, 60, 105]) {
    const sh = shoppingList(mk(i));
    assert.ok(sh.rooms.length > 0);
    const sum = sh.rooms.reduce((a, r) => a + r.total, 0) + Math.round(sh.shared.reduce((a, l) => a + l.total, 0));
    assert.equal(sh.total, sum);
    for (const r of sh.rooms) for (const l of r.lines) assert.ok(l.total >= 0 && Number.isFinite(l.total));
    assert.ok(sh.rooms.some((r) => r.lines.some((l) => l.brand === "Arçelik")), "beyaz eşya");
  }
});

test("her yatak odasında yatak var (ebeveyn odası kapıları karşılıklı olsa da)", () => {
  const sh = shoppingList(mk(0));
  const beds = sh.rooms.filter((r) => /yatak odası/i.test(r.room));
  assert.ok(beds.length >= 3);
  for (const r of beds) assert.ok(r.lines.some((l) => l.model === "Truva" && l.unit > 0), r.room + " yatağı yok");
});
