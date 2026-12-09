import { PRESETS, buildPreset } from "../lib/presets";
import { furnishFloor, roomKind } from "../lib/furnish";
const FRONT: Record<string, number> = { toilet: 0.55, sink: 0.5, shower: 0.5, tub: 0.5, sofa: 0.0 };
const KEYS_OLD: Record<string, number> = { wc: 0.55, vanity: 0.5, sinkS: 0.45, shower: 0.5, tub: 0.5, sinkK: 0.6, cooker: 0.6, fridge: 0.6, dish: 0.5, washer: 0.5, wardrobe: 0.6 };
const KEYS: Record<string, number> = { wc: 0.55, vanity: 0.45, sinkS: 0.4, shower: 0.45, tub: 0.45, sinkK: 0.5, cooker: 0.5, washer: 0.45, wardrobe: 0.5, dish: 0.45 };
let n = 0; const uid = () => "u" + n++;
const bad: string[] = [];
const cnt: Record<string, number> = {};
for (const P of PRESETS) {
  const { full } = buildPreset(P, { rupca: false, w: 30, d: 40 });
  full.floors.forEach((fl0, fi) => {
    const fl = { ...fl0, items: [] as typeof fl0.items };
    const out = furnishFloor(fl, uid);
    const g = out.items.filter((i) => i.shape !== "rug" && (i.elev ?? 0) <= 1);
    const inside = (it: any, px: number, py: number, pad = 0) => { const a = (-it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a); const dx = px - it.x, dy = py - it.y; return Math.abs(dx * cs - dy * sn) < it.w / 2 + pad && Math.abs(dx * sn + dy * cs) < it.d / 2 + pad; };
    for (const it of g) {
      const fr = KEYS[it.key]; if (!fr) continue;
      const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      let blocked = "";
      for (let u = -0.5; u <= 0.5 && !blocked; u += 0.25) for (let v = 0.06; v <= fr - 0.01 && !blocked; v += 0.1) {
        const lx = u * (({wc:0.7,vanity:0.6,sinkS:0.5,shower:0.6,tub:0.6,sinkK:0.8,cooker:0.6,washer:0.6,wardrobe:0.8,dish:0.6} as any)[it.key] - 0.02), ly = it.d / 2 + v;
        const px = it.x + lx * cs - ly * sn, py = it.y + lx * sn + ly * cs;
        const o = g.find((q) => q !== it && inside(q, px, py));
        if (o) blocked = o.name;
        else if (!out.items.length) blocked = "";
      }
      if (blocked) { bad.push(`${P.name} k${fi} ${it.name}(${it.key}) önü kapalı: ${blocked}`); cnt[it.key] = (cnt[it.key] ?? 0) + 1; }
    }
    // yan yana duvar dışına taşma / çakışma
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const A = g[i], B = g[j];
      const pts = (it: any) => { const r: any[] = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) r.push({ x: it.x + 0, y: it.y + 0, lx: u * it.w * 0.45, ly: v * it.d * 0.45 }); return r; };
      for (const p of pts(A)) { const a = (A.rot * Math.PI) / 180; const px = A.x + p.lx * Math.cos(a) - p.ly * Math.sin(a), py = A.y + p.lx * Math.sin(a) + p.ly * Math.cos(a); if (inside(B, px, py, -0.04)) { bad.push(`${P.name} k${fi} ÇAKIŞMA ${A.name}/${B.name}`); break; } }
    }
  });
}
console.log(bad.length, JSON.stringify(cnt)); console.log([...new Set(bad)].slice(0, 60).join("\n"));
