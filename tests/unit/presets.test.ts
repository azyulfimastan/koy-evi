import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";

test("20 hazır tasarım: 2 kat, salon + 3 oda, ayrı banyo/WC, ebeveyn banyosu, 2 balkon, uyarısız", () => {
  assert.equal(PRESETS.length, 20);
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
  }
});

test("tasarımlar birbirinden farklı", () => {
  const keys = new Set(PRESETS.map((p) => `${p.combo}|${p.ext}|${p.desc}|${JSON.stringify(p.spec.layout)}`));
  assert.equal(keys.size, 20);
});
