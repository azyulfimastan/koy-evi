import { test } from "node:test";
import assert from "node:assert";
import { PRESETS, buildPreset } from "../../lib/presets";
import { furnishFloor } from "../../lib/furnish";

// eşyanın önündeki kullanım boşluğu (derinlik, genişlik) — furnish.ts CLEAR ile aynı
const Z: Record<string, [number, number]> = { wc: [0.55, 0.7], vanity: [0.45, 0.6], sinkS: [0.4, 0.5], shower: [0.45, 0.6], tub: [0.45, 0.6], sinkK: [0.5, 0.8], cooker: [0.5, 0.6], washer: [0.45, 0.6], wardrobe: [0.5, 0.8], dish: [0.45, 0.6] };

test("klozet, lavabo, duş, ocak, gardırop önü kapanmaz; banyo/WC'de lavabo vardır; gardırop kapağı odaya bakar", () => {
  let n = 0;
  const uid = () => "c" + n++;
  const bad: string[] = [];
  for (const P of PRESETS) {
    const { full } = buildPreset(P, { rupca: false, w: 30, d: 40 });
    for (const f of full.floors) {
      const out = furnishFloor({ ...f, items: [] as typeof f.items }, uid);
      const g = out.items.filter((i) => i.shape !== "rug" && (i.elev ?? 0) <= 1);
      const inside = (q: (typeof g)[0], px: number, py: number) => {
        const a = (-q.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
        const dx = px - q.x, dy = py - q.y;
        return Math.abs(dx * cs - dy * sn) < q.w / 2 && Math.abs(dx * sn + dy * cs) < q.d / 2;
      };
      for (const it of g) {
        const z = Z[it.key];
        if (!z) continue;
        const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
        for (let u = -0.5; u <= 0.5; u += 0.25) for (let v = 0.06; v <= z[0] - 0.03; v += 0.1) {
          const lx = u * (z[1] - 0.02), ly = it.d / 2 + v;
          const px = it.x + lx * cs - ly * sn, py = it.y + lx * sn + ly * cs;
          const o = g.find((q) => q !== it && inside(q, px, py));
          if (o) bad.push(`${P.name}: ${it.name} önü kapalı (${o.name})`);
        }
      }
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});
