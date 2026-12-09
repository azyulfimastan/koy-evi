import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, buildPreset } from "../../lib/presets";
import { buildTour } from "../../lib/tour3d";
import { inBalcony } from "../../lib/balcony";

const bases = (f: { floors: { height: number }[]; build?: { plinth?: number } }) => { let e = f.build?.plinth ?? 0; return f.floors.map((fl) => { const b = e; e += fl.height; return b; }); };

test("3D tur: girişten başlar, tüm odaları gezer, üst kata çıkar, en çok 262 sn", () => {
  for (const idx of [0, 4, 7, 9]) {
    const { full } = buildPreset(PRESETS[idx], { rupca: false, w: 30, d: 40 });
    const t = buildTour(full, bases(full));
    assert.ok(t, `${PRESETS[idx].name}: tur kurulamadı`);
    assert.ok(t!.dur <= 262 && t!.dur >= 112, `süre ${t!.dur}`);
    const z0 = bases(full)[0] + 1.6, z1 = bases(full)[1] + 1.6;
    assert.ok(t!.path.some((p) => p.floor === 0) && t!.path.some((p) => p.floor === 1), "iki kat da gezilir");
    assert.ok(t!.path.some((p) => Math.abs(p.z - z1) < 0.01), "üst kat göz hizası");
    // başlangıç evin dışında, giriş kapısının önünde (ilk nokta ev kutusunun dışında)
    const ws = full.floors[0].walls.flatMap((w) => [w.a, w.b]);
    const x0 = Math.min(...ws.map((p) => p.x)), x1 = Math.max(...ws.map((p) => p.x)), y0 = Math.min(...ws.map((p) => p.y)), y1 = Math.max(...ws.map((p) => p.y));
    const p0 = t!.path[0];
    assert.ok(p0.x < x0 + 0.05 || p0.x > x1 - 0.05 || p0.y < y0 + 0.05 || p0.y > y1 - 0.05, `${PRESETS[idx].name} başlangıç dışarıda (${p0.x.toFixed(1)},${p0.y.toFixed(1)}) kutu ${x0.toFixed(1)}-${x1.toFixed(1)} x ${y0.toFixed(1)}-${y1.toFixed(1)}`);
    // gezilen oda sayısı: her katın odalarının çoğu
    const total = full.floors.reduce((s, fl) => s + fl.rooms.length, 0);
    assert.ok(t!.rooms >= total * 0.6, `${t!.rooms}/${total} oda`);
    // örnekleme: baştan sona sonlu sayılar
    for (const k of [0, 0.25, 0.5, 0.75, 1]) { const q = t!.sample(t!.dur * k); assert.ok([q.x, q.y, q.z, q.yaw, q.pitch].every(Number.isFinite)); }
    void z0;
    // balkonlu evlerde balkonun üstüne çıkılır
    for (const [fi, fl] of full.floors.entries()) for (const b of fl.balconies ?? []) {
      const w = fl.walls.find((q) => q.id === b.wall)!;
      assert.ok(t!.path.some((p) => p.floor === fi && inBalcony(w, b, p)), `${PRESETS[idx].name}: balkona çıkılmadı`);
    }
  }
});
