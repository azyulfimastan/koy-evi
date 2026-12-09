import { test } from "node:test";
import assert from "node:assert";
import { trimAt, slideWall } from "../../lib/wallops";
import type { Wall, Opening } from "../../lib/types";

const W = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, t: 0.2, color: "#fff" });

test("Kes: tıklanan noktanın iki yanındaki en yakın köşeye kadar siler", () => {
  const walls = [W("h", 0, 0, 10, 0), W("v1", 3, -1, 3, 1), W("v2", 7, 0, 7, 4)];
  let n = 0;
  const op: Opening = { id: "o1", wall: "h", pos: 9, w: 1, h: 2, sill: 0, kind: "door", shape: "rect", flip: false, hinge: false };
  const r = trimAt(walls, [op], "h", { x: 5, y: 0 }, () => "n" + n++)!;
  const hs = r.walls.filter((w) => w.a.y === 0 && w.b.y === 0).map((w) => [w.a.x, w.b.x].sort((a, b) => a - b));
  assert.deepEqual(hs.sort((a, b) => a[0] - b[0]), [[0, 3], [7, 10]]);
  assert.equal(r.removed, 4);
  assert.equal(r.walls.length, 4);
  // kapı sağ parçada kaldı ve konumu parçaya göre yeniden hesaplandı
  assert.equal(r.openings[0].pos, 2);
  assert.notEqual(r.openings[0].wall, "h");
});

test("Kes: başka duvara değmeyen tek çizgi komple silinir", () => {
  const r = trimAt([W("a", 0, 0, 5, 0)], [], "a", { x: 2, y: 0 }, () => "x")!;
  assert.equal(r.walls.length, 0);
});

test("Duvarı kaydır: bağlı uçlar onunla gelir", () => {
  const walls = [W("h", 0, 0, 10, 0), W("l", 0, 0, 0, 5), W("r", 10, 0, 10, 5), W("t", 5, 0, 5, 3)];
  const out = slideWall(walls, "h", 2);
  const g = (id: string) => out.find((w) => w.id === id)!;
  assert.equal(Math.abs(g("h").a.y), 2); assert.equal(g("h").a.y, g("h").b.y);
  assert.equal(g("l").a.y, g("h").a.y); assert.equal(g("l").b.y, 5);
  assert.equal(g("r").a.y, g("h").a.y);
  assert.equal(g("t").a.y, g("h").a.y);
});

import { cornerWindows } from "../../lib/cornerwin";
test("köşe cam: köşeye yakın iki pencere birleşir, uzak olan birleşmez", () => {
  const mk = (pos2: number): any => ({
    walls: [{ id: "a", a: { x: 0, y: 0 }, b: { x: 6, y: 0 }, t: 0.3 }, { id: "b", a: { x: 6, y: 0 }, b: { x: 6, y: 5 }, t: 0.3 }],
    openings: [
      { id: "w1", wall: "a", pos: 4.9, w: 2, h: 1.6, sill: 0.5, kind: "window", shape: "rect" },
      { id: "w2", wall: "b", pos: pos2, w: 2, h: 1.6, sill: 0.5, kind: "window", shape: "rect" },
    ],
  });
  const near = cornerWindows(mk(1.1));
  assert.equal(near.get("w1")?.b, 0.3);
  assert.equal(near.get("w2")?.a, 0.3);
  assert.equal(cornerWindows(mk(3)).size, 0);
  // boydan boya (duvar uzunluğunda) cam da köşe cam olur
  const full = mk(2.5); full.openings[1].w = 5; full.openings[0].w = 6; full.openings[0].pos = 3;
  assert.equal(cornerWindows(full).get("w1")?.b, 0.3);
});
