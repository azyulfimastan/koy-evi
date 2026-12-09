import { test } from "node:test";
import assert from "node:assert/strict";
import { filletCorner } from "../../lib/fillet";
import type { Opening, Wall } from "../../lib/types";

const W = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, t: 0.3, color: "#777" });

test("90° köşe yuvarlanır: uçlar kısalır, yay teğet ve doğru yarıçapta", () => {
  const walls = [W("a", 0, 0, 10, 0), W("b", 10, 0, 10, 8)];
  const win: Opening = { id: "o", wall: "a", pos: 5, w: 1, h: 1.2, sill: 0.9, kind: "window", shape: "rect", flip: false, hinge: false };
  const r = filletCorner(walls, [win], { x: 10, y: 0 }, 1);
  assert.ok(!("error" in r));
  if ("error" in r) return;
  const a = r.walls.find((w) => w.id === "a")!, b = r.walls.find((w) => w.id === "b")!;
  assert.deepEqual(a.b, { x: 9, y: 0 });
  assert.deepEqual(b.a, { x: 10, y: 1 });
  const arc = r.walls.filter((w) => w.id !== "a" && w.id !== "b");
  assert.ok(arc.length >= 3);
  // yay noktaları merkeze (9,1) 1 m uzaklıkta, duvarlar zincir
  for (const w of arc) for (const p of [w.a, w.b]) assert.ok(Math.abs(Math.hypot(p.x - 9, p.y - 1) - 1) < 0.01);
  assert.deepEqual(arc[0].a, a.b);
  assert.deepEqual(arc[arc.length - 1].b, b.a);
  assert.equal(r.openings.length, 1);
});

test("çok büyük radius ve üç duvarlı köşe hata verir", () => {
  const walls = [W("a", 0, 0, 3, 0), W("b", 3, 0, 3, 3)];
  assert.ok("error" in filletCorner(walls, [], { x: 3, y: 0 }, 5));
  assert.ok("error" in filletCorner([...walls, W("c", 3, 0, 5, -2)], [], { x: 3, y: 0 }, 0.5));
});

test("açıklık b ucundaki kısalmada kalır, kesilen kısımdakiler silinir", () => {
  const walls = [W("a", 0, 0, 10, 0), W("b", 10, 0, 10, 8)];
  const op = (id: string, wall: string, pos: number): Opening => ({ id, wall, pos, w: 0.9, h: 2.1, sill: 0, kind: "door", shape: "rect", flip: false, hinge: false });
  const r = filletCorner(walls, [op("1", "a", 9.7), op("2", "b", 0.5), op("3", "b", 4)], { x: 10, y: 0 }, 1);
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.deepEqual(r.openings.map((o) => o.id).sort(), ["3"]);
  assert.ok(Math.abs(r.openings[0].pos - 3) < 1e-9); // b duvarı a ucundan 1 m kısaldı
});
