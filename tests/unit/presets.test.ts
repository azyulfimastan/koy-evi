import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";

test("121 hazır tasarım: 2 kat, salon + 3 oda, ayrı banyo/WC, ebeveyn banyosu, 2 balkon, uyarısız", () => {
  assert.equal(PRESETS.length, 121);
  for (const p of PRESETS) {
    const { full, warnings } = buildPreset(p, { rupca: false, w: 30, d: 40 });
    assert.deepEqual(warnings, [], `${p.name}: ${warnings.join(" | ")}`);
    assert.equal(full.floors.length, 2, p.name);
    full.floors.forEach((fl, i) => {
      const names = fl.rooms.map((r) => r.name);
      const has = (n: string) => names.filter((x) => x === n).length;
      assert.equal(has("Salon ve mutfak"), 1, `${p.name} kat ${i}`);
      assert.equal(has("Banyo"), 1, `${p.name} kat ${i}`);
      assert.equal(has("WC"), 1, `${p.name} kat ${i}`);
      assert.equal(has("Ebeveyn banyo"), 1, `${p.name} kat ${i}`);
      assert.equal(has("Ebeveyn yatak odası"), 1, `${p.name} kat ${i}`);
      assert.ok(names.filter((x) => x.startsWith("Yatak odası")).length >= 2, `${p.name} kat ${i}`);
    });
    assert.ok(full.floors[0].stairs.length >= 1, `${p.name}: iç merdiven`);
    assert.equal(full.floors[1].balconies?.length, 2, `${p.name}: 2 balkon`);
    assert.ok(full.floors[0].openings.some((o) => o.kind === "door" && o.style === "steel"), `${p.name}: giriş kapısı`);
    // ayrı daire girişleri: her katta çelik panelli daire kapısı, merdiven ortak holde (girişin yanında)
    full.floors.forEach((fl, i) => assert.equal(fl.openings.filter((o) => o.kind === "door" && o.style === "steel2").length, 1, `${p.name}: kat ${i} daire kapısı`));
    const lobby = full.floors[0].rooms.find((r) => r.name === "Giriş ve merdiven holü");
    const st = full.floors[0].stairs.find((q) => !q.ext);
    assert.ok(lobby && st && Math.hypot(st.x - lobby.seed.x, st.y - lobby.seed.y) < 2.5, `${p.name}: merdiven giriş holünde`);
    assert.ok(Math.min(...p.rooms.map((r) => r.w)) >= 3.3, `${p.name}: oda genişliği`);
  }
});

test("tasarımlar birbirinden farklı", () => {
  const keys = new Set(PRESETS.map((p) => `${p.combo}|${p.ext}|${p.desc}|${JSON.stringify(p.spec.layout)}`));
  assert.equal(keys.size, 121);
});

test("101-110: iki daire, alt ve üst kat aynı ve her kat 120 m²; 111-120: her kat 120-125 m²", () => {
  PRESETS.slice(100).forEach((p, k) => {
    assert.ok(p.area, p.name);
    const { a0, a1 } = p.area!;
    if (k < 10) {
      assert.ok(a0 >= 119.95 && a0 <= 121.6, `${p.name}: ${a0} m²`);
      assert.equal(a0, a1, `${p.name}: alt ve üst kat aynı`);
    } else {
      assert.ok(a0 >= 119.95 && a0 <= 125.05, `${p.name}: zemin ${a0} m²`);
      assert.ok(a1 >= 119.95 && a1 <= 125.05, `${p.name}: üst ${a1} m²`);
    }
    const { full } = buildPreset(p, { rupca: false, w: 30, d: 40 });
    // 3 yatak odası (biri ebeveyn) + salon; üst katta 2 balkon
    full.floors.forEach((fl, i) => {
      const beds = fl.rooms.filter((r) => r.name.startsWith("Yatak odası") || r.name === "Ebeveyn yatak odası").length;
      assert.ok(beds >= 3, `${p.name} kat ${i}: yatak odası ${beds}`);
    });
  });
});
