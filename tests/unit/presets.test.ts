import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";

test("20 hazır tasarım (1 ve 11 numara hariç: özel planlar): 2 kat, salon + 3 oda, ayrı banyo/WC, ebeveyn banyosu, 2 balkon, uyarısız", () => {
  assert.equal(PRESETS.length, 20);
  for (const p of PRESETS.filter((q) => q.id !== 1 && q.id !== 11)) {
    const { full, warnings } = buildPreset(p, { rupca: false, w: 30, d: 40 });
    assert.deepEqual(warnings, [], `${p.name}: ${warnings.join(" | ")}`);
    assert.equal(full.floors.length, 2, p.name);
    full.floors.forEach((fl, i) => {
      const names = fl.rooms.map((r) => r.name);
      const has = (n: string) => names.filter((x) => x === n).length;
      assert.equal(has("Salon ve mutfak"), 1, `${p.name} kat ${i}`);
      assert.equal(has("Banyo"), 1, `${p.name} kat ${i}`);
      assert.equal(has("WC"), 1, `${p.name} kat ${i}`);
      assert.equal(has("Ebv. banyo"), 1, `${p.name} kat ${i}`);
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
  assert.equal(keys.size, PRESETS.length);
});

test("serbest tasarımlarda (alan bilgisi olanlar) her kat 120-125 m²", () => {
  PRESETS.filter((q) => q.area && q.id !== 1).forEach((p) => {
    const k = 10;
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

test("122: ortada açık L biçimli hol, 3 yatak odası, ebeveyn banyo + banyo + WC, önde salon + giriş holü + U merdiven, uyarısız", () => {
  const p = PRESETS[0];
  const { full, warnings } = buildPreset(p, { rupca: false, w: 30, d: 40 });
  assert.deepEqual(warnings, []);
  assert.equal(full.floors.length, 2);
  full.floors.forEach((fl, i) => {
    const names = fl.rooms.map((r) => r.name);
    const n = (x: string) => names.filter((q) => q === x).length;
    assert.equal(n("Hol"), 1, `kat ${i}: hol tek oda`);
    assert.equal(n("Salon ve mutfak"), 1);
    assert.equal(n("Banyo"), 1);
    assert.equal(n("WC"), 1);
    assert.equal(n("Ebv. banyo"), 1);
    assert.equal(n("Ebeveyn yatak odası"), 1);
    assert.equal(names.filter((q) => q.startsWith("Yatak odası")).length, 2);
    // salon hem holden hem giriş holünden açılır: x=9,7 hattında salona kapı var
    assert.ok(fl.openings.some((o) => { const w = fl.walls.find((q) => q.id === o.wall); return o.kind === "door" && !!w && Math.abs(w.a.x - 9.7) < 0.02 && Math.abs(w.b.x - 9.7) < 0.02 && Math.min(w.a.y, w.b.y) >= 6.0; }), `kat ${i}: giriş holünden salona kapı`);
    // hol parçaları arasında duvar yok: x=9,7 (3,7-6,1) ve x=11,6 (4,9-6,1) arası açık
    const wallAt = (x: number, y: number) => fl.walls.some((w) => Math.abs(w.a.x - x) < 0.02 && Math.abs(w.b.x - x) < 0.02 && Math.min(w.a.y, w.b.y) < y && Math.max(w.a.y, w.b.y) > y);
    assert.ok(!wallAt(9.7, 4.9) && !wallAt(11.6, 5.5), `kat ${i}: hol açık`);
    assert.ok(wallAt(5.3, 2), `kat ${i}: ebeveyn-yatak duvarı`);
  });
  assert.ok(full.floors[0].stairs.some((q) => !q.ext), "iç merdiven");
  assert.ok(full.floors[0].openings.some((o) => o.kind === "door" && o.style === "steel"), "giriş kapısı");
  assert.equal(full.floors[1].balconies?.length, 2);
});

test("123: 122'nin planı + girişin üstünde dışarı uzanan, direkli balkon (girişe sundurma)", () => {
  const p = PRESETS[0];
  assert.equal(p.id, 1);
  const { full, warnings } = buildPreset(p, { rupca: false, w: 30, d: 40 });
  assert.deepEqual(warnings, []);
  assert.equal(full.floors.reduce((t, fl) => t + fl.items.length, 0), 0, "eşyasız gelir");
  const up = full.floors[1];
  const b = (up.balconies ?? []).find((q) => q.posts);
  assert.ok(b, "direkli balkon var");
  assert.equal(b!.rail, "wood");
  assert.ok(b!.d >= 3.4 && b!.w <= 2.8, "uzun ve dar");
  const w = up.walls.find((q) => q.id === b!.wall)!;
  // güney duvarında (y=10) ve giriş holünün (x 9,7–11,6) tam üstünde
  assert.ok(Math.abs(w.a.y - 10) < 0.05 && Math.abs(w.b.y - 10) < 0.05, "güney duvarı");
  const cx = w.a.x + ((w.b.x - w.a.x) / Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)) * b!.pos;
  assert.ok(cx > 9.7 && cx < 11.6, `balkon giriş holünün üstünde (x=${cx.toFixed(2)})`);
  // balkona açılan kapı
  assert.ok(up.openings.some((o) => o.wall === b!.wall && o.kind === "door" && Math.abs(o.pos - b!.pos) < 0.05), "balkon kapısı");
  // alt katta dış giriş kapısı aynı eksende
  const g0 = full.floors[0];
  const ent = g0.openings.find((o) => o.kind === "door" && o.style === "steel")!;
  const ew = g0.walls.find((q) => q.id === ent.wall)!;
  const ex = ew.a.x + ((ew.b.x - ew.a.x) / Math.hypot(ew.b.x - ew.a.x, ew.b.y - ew.a.y)) * ent.pos;
  assert.ok(Math.abs(ex - cx) < 0.6, "giriş kapısı balkonun altında");
});

test("Tasarım 11: 2 kat, salon-mutfak şeridi, 6x4 yatak, 4,5x4,5 misafir, ebeveyn+çocuk üstte, uyarısız", () => {
  const p = PRESETS[10];
  assert.equal(p.name, "Tasarım 11");
  const { full, warnings } = buildPreset(p, { rupca: false, w: 30, d: 40 });
  assert.deepEqual(warnings, []);
  assert.equal(full.floors.length, 2);
  const names = (i: number) => full.floors[i].rooms.map((r) => r.name);
  for (const n of ["Yatak odası", "Misafir odası", "Banyo", "WC", "Salon ve mutfak"]) assert.ok(names(0).includes(n), `zemin: ${n}`);
  for (const n of ["Ebeveyn yatak odası", "Çocuk odası", "Banyo", "WC"]) assert.ok(names(1).includes(n), `üst: ${n}`);
  assert.ok(full.floors[0].stairs.length >= 1);
});
