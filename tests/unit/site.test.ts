import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";
import { SITE0, applySite, type SiteSpec } from "../../lib/siteComplete";
import { isCustomGarage, isGarage, isHobi, roofOfName } from "../../lib/outb";
import { isPerimeterFence, isGate } from "../../lib/land";

const mk = () => buildPreset(PRESETS[0], { rupca: false, w: 30, d: 40 }).full;
let n = 0; const id = () => "t" + n++;

test("arsa yapıları: garaj + hobi + çit seçimleri uygulanır", () => {
  const f = mk();
  const site: SiteSpec = { ...SITE0, touched: true, fence: "tas", gate: "cift",
    garage: { ...SITE0.garage, on: true, kind: "g2", roof: "kirma", color: "#d3b896" }, hobi: { ...SITE0.hobi, on: true, roof: "tek", color: "same", w: 5, d: 6 } };
  applySite(f, site, id, false);
  const gar = f.env.objs.filter(isGarage);
  assert.equal(gar.length, 1);
  assert.equal(roofOfName(gar[0].name), "kirma");
  assert.equal(gar[0].color, "#d3b896");
  assert.equal(f.env.objs.filter((o) => o.kind === "car").length, 2, "2 araçlı garajda 2 araba");
  const hb = f.env.objs.filter(isHobi);
  assert.equal(hb.length, 1);
  assert.equal(roofOfName(hb[0].name), "tek");
  assert.equal(hb[0].color, f.fin.extColor, "hobi yeri ev sıvası renginde");
  assert.ok(f.env.objs.some(isPerimeterFence), "çit var");
  assert.ok(f.env.objs.some(isGate), "kapı var");
  // hobi evin içine girmesin
  const pts = f.floors.flatMap((fl) => fl.walls.flatMap((w) => [w.a, w.b]));
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const h = hb[0];
  assert.ok(h.x + h.w / 2 < x0 || h.x - h.w / 2 > x1 || h.y + h.d / 2 < y0 || h.y - h.d / 2 > y1, "hobi evle çakışmaz");
});

test("arsa yapıları: elle konum, özel garaj, çitsiz, tekrar uygulama kopya üretmez", () => {
  const f = mk();
  const site: SiteSpec = { ...SITE0, touched: true, fence: "yok",
    garage: { ...SITE0.garage, on: true, kind: "ozel", roof: "besik", w: 4.5, d: 7, h: 3, x: 5, y: 30 }, hobi: { ...SITE0.hobi, on: true, x: 24, y: 8 } };
  applySite(f, site, id, false); applySite(f, site, id, false);
  const cg = f.env.objs.filter(isCustomGarage);
  assert.equal(cg.length, 1);
  assert.ok(Math.abs(cg[0].x - 5) < 1e-6 && Math.abs(cg[0].y - 30) < 1e-6 && cg[0].w === 4.5);
  assert.equal(f.env.objs.filter(isHobi).length, 1);
  const hb = f.env.objs.find(isHobi)!;
  assert.ok(hb.x === 24 && hb.y === 8);
  assert.ok(!f.env.objs.some((o) => o.kind === "fence"), "çit yok → kapı da yok");
  applySite(f, { ...site, garage: { ...site.garage, on: false }, hobi: { ...site.hobi, on: false } }, id, false);
  assert.equal(f.env.objs.filter((o) => isGarage(o) || isCustomGarage(o) || isHobi(o)).length, 0, "kapatınca kalkar");
});

test("garaj ve hobi yeri döndürülebilir ve taşınabilir; yerleştirilen konum bildirilir", async () => {
  const { buildPreset, PRESETS } = await import("../../lib/presets");
  const { SITE0, applySite } = await import("../../lib/siteComplete");
  const { full } = buildPreset(PRESETS[0], { rupca: false, w: 30, d: 40 });
  let n = 0; const id = () => "r" + n++;
  const site = { ...SITE0, touched: true, garage: { ...SITE0.garage, on: true, x: 8, y: 30, rot: 90 }, hobi: { ...SITE0.hobi, on: true, x: 20, y: 6, rot: 180 } };
  const f = JSON.parse(JSON.stringify(full));
  const r = applySite(f, site, id, false);
  assert.deepEqual(r.placed?.garage, { x: 8, y: 30 });
  assert.deepEqual(r.placed?.hobi, { x: 20, y: 6 });
  const gar = f.env.objs.find((o: { name: string; kind: string }) => o.kind === "building" && /^Garaj/.test(o.name));
  const hob = f.env.objs.find((o: { name: string }) => o.name.startsWith("Hobi yeri"));
  assert.equal(gar.rot, 90);
  assert.equal(hob.rot, 180);
});

test("ev taşınınca/dönünce giriş yolu yeni ev kapısına uzanır", async () => {
  const { buildPreset, PRESETS } = await import("../../lib/presets");
  const { SITE0, applySite, moveHouse, rewalkPath } = await import("../../lib/siteComplete");
  const { entranceDoor } = await import("../../lib/solar");
  const base = buildPreset(PRESETS[0], { rupca: false, w: 30, d: 40 }).full;
  const full = JSON.parse(JSON.stringify(base)) as typeof base;
  let m = 0; applySite(full, { ...SITE0, touched: true, fence: "tas", gate: "cift" }, () => "w" + m++, false);
  const walk = (f: typeof full) => f.env.objs.filter((o) => o.name === "Kaldırım taşı · Yürüme yolu");
  assert.ok(walk(full).length > 0, "başlangıçta yol var");
  for (const [hx, hy, hr] of [[0, 0, 0], [4, -3, 0], [0, 0, 30], [-3, 2, 90]] as const) {
    const f = JSON.parse(JSON.stringify(full)) as typeof full;
    moveHouse(f, hx, hy, hr);
    let n = 0; rewalkPath(f, () => "x" + n++);
    const d = entranceDoor(f)!;
    const w = walk(f);
    assert.ok(w.length > 0);
    const near = Math.min(...w.flatMap((o) => { const a = (o.rot * Math.PI) / 180, h = o.w / 2; return [-h, h].map((t) => Math.hypot(o.x + Math.cos(a) * t - d.x, o.y + Math.sin(a) * t - d.y)); }));
    assert.ok(near < 2.2, `yol kapıya ulaşmalı (${hx},${hy},${hr}) uzaklık ${near.toFixed(2)}`);
  }
});
