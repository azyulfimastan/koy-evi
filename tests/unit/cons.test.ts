import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCons, solveWalls, type Con } from "../../lib/cons";
import type { Floor, Wall } from "../../lib/types";

const W = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, t: 0.2, color: "#777" });
const len = (w: Wall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
const ang = (w: Wall) => Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
const box = (): Wall[] => [W("n", 0, 0, 6, 0), W("e", 6, 0, 6, 4), W("s", 6, 4, 0, 4), W("w", 0, 4, 0, 0)];

test("eşit uzunluk: sabit duvar kalır, öbürü ona uyar; bağlı komşular birlikte gelir", () => {
  const ws = box();
  const cons: Con[] = [{ id: "c", k: "eq", r: [{ w: "n" }, { w: "s" }] }];
  // n'nin sağ ucunu 8'e çek (b köşesi sabit)
  const edited = ws.map((w) => (w.id === "n" ? { ...w, b: { x: 8, y: 0 } } : w.id === "e" ? { ...w, a: { x: 8, y: 0 } } : w));
  const prev = { id: "f", name: "Z", height: 2.8, walls: ws, openings: [], rooms: [], stairs: [], items: [], cons } as Floor;
  const r = applyCons(prev, { ...prev, walls: edited }, [{ x: 0, y: 0 }, { x: 8, y: 0 }]);
  assert.ok(r.ok, `hata ${r.err}`);
  const n = r.floor.walls.find((w) => w.id === "n")!, s = r.floor.walls.find((w) => w.id === "s")!;
  assert.ok(Math.abs(len(n) - 8) < 0.01 && Math.abs(len(s) - 8) < 0.01, `n=${len(n)} s=${len(s)}`);
});

test("paralel + yatay + dik bağlar çözülür", () => {
  const ws = [W("a", 0, 0, 5, 0.6), W("b", 0, 3, 5, 3.9), W("c", 5, 0.6, 5.5, 3.9)];
  const r = solveWalls(ws, [{ id: "1", k: "par", r: [{ w: "a" }, { w: "b" }] }, { id: "2", k: "h", r: [{ w: "a" }] }, { id: "3", k: "perp", r: [{ w: "a" }, { w: "c" }] }]);
  assert.ok(r.err < 0.03, `err ${r.err}`);
  const [a, b, c] = r.walls;
  assert.ok(Math.abs(a.b.y - a.a.y) < 0.02, "a yatay");
  assert.ok(Math.abs(Math.sin(ang(a) - ang(b))) < 0.01, "paralel");
  assert.ok(Math.abs(Math.cos(ang(a) - ang(c))) < 0.02, "dik");
});

test("sabit ölçü ve köşe hizası; çelişen bağ reddedilir", () => {
  const ws = box();
  const ok = solveWalls(ws, [{ id: "1", k: "len", r: [{ w: "n" }], v: 5 }, { id: "2", k: "alignV", r: [{ w: "n", e: "a" }, { w: "s", e: "b" }] }]);
  assert.ok(ok.err < 0.03);
  assert.ok(Math.abs(len(ok.walls[0]) - 5) < 0.01);
  const bad = solveWalls(ws, [{ id: "1", k: "len", r: [{ w: "n" }], v: 5 }, { id: "2", k: "len", r: [{ w: "n" }], v: 7 }]);
  assert.ok(bad.err > 0.5, "çelişki görülmeli");
});
