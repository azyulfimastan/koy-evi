import { test } from "node:test";
import assert from "node:assert";
import { moveRoom, neighborRoom, resizeRoom, roomBox, standalone, swapRooms } from "../../lib/roomOps";
import type { Floor } from "../../lib/types";

function rectFloor(): Floor {
  const P = (x: number, y: number) => ({ x, y });
  const pts = [P(0, 0), P(4, 0), P(4, 3), P(0, 3)];
  const walls = pts.map((a, k) => ({ id: "w" + k, a, b: pts[(k + 1) % 4], t: 0.2, color: "#fff" }));
  return { id: "f", name: "Zemin", height: 2.8, walls, rooms: [{ id: "r1", name: "Yatak odası", seed: P(2, 1.5), color: "#ccc" }], openings: [], items: [{ id: "i1", kind: "bed", x: 2, y: 1.5 } as never], stairs: [], balconies: [] } as unknown as Floor;
}

test("oda dikdörtgeni bulunur", () => {
  const b = roomBox(rectFloor(), "r1")!;
  assert.ok(b && b.rect);
  assert.ok(Math.abs(b.x1 - b.x0 - 3.8) < 0.15 && Math.abs(b.y1 - b.y0 - 2.8) < 0.15);
  assert.equal(b.owned.size, 4);
});

test("oda taşınınca duvarlar, ad noktası ve eşya birlikte kayar", () => {
  const f = moveRoom(rectFloor(), "r1", 2, 1);
  assert.equal(f.walls[0].a.x, 2);
  assert.equal(f.walls[0].a.y, 1);
  assert.equal(f.rooms[0].seed.x, 4);
  assert.equal(f.items[0].x, 4);
  const b = roomBox(f, "r1")!;
  assert.ok(b.rect && b.owned.size === 4);
});

test("oda ölçüsü değişir", () => {
  const f = resizeRoom(rectFloor(), "r1", 5, 4);
  const b = roomBox(f, "r1")!;
  assert.ok(b.rect);
  assert.ok(Math.abs(b.x1 - b.x0 - 5) < 0.15 && Math.abs(b.y1 - b.y0 - 4) < 0.15);
});

/* iki oda yan yana (ortak ara duvar), tek dış kabuk: 6 x 3 */
function twoRooms(): Floor {
  const P = (x: number, y: number) => ({ x, y });
  const W = (id: string, a: { x: number; y: number }, b: { x: number; y: number }) => ({ id, a, b, t: 0.2, color: "#fff" });
  const walls = [W("top", P(0, 0), P(6, 0)), W("right", P(6, 0), P(6, 3)), W("bot", P(6, 3), P(0, 3)), W("left", P(0, 3), P(0, 0)), W("mid", P(3, 0), P(3, 3))];
  return { id: "f", name: "Zemin", height: 2.8, walls, rooms: [{ id: "A", name: "Yatak", seed: P(1.5, 1.5), color: "#ccc" }, { id: "B", name: "Banyo", seed: P(4.5, 1.5), color: "#ddd" }], openings: [{ id: "o", wall: "bot", pos: 1, w: 0.9, h: 2.1, sill: 0, kind: "door", shape: "rect", flip: false, hinge: "l" }], items: [{ id: "i", kind: "bed", x: 1.5, y: 1.5 } as never], stairs: [], balconies: [] } as unknown as Floor;
}

test("ortak duvarlı odada en değişir, komşu küçülür, dış duvar bozulmaz", () => {
  const f = resizeRoom(twoRooms(), "A", 3.8, 2.8);
  const a = roomBox(f, "A")!, b = roomBox(f, "B")!;
  assert.ok(Math.abs(a.x1 - a.x0 - 3.8) < 0.15, "A eni " + (a.x1 - a.x0));
  assert.ok(Math.abs(b.x1 - b.x0 - 1.8) < 0.15, "B eni " + (b.x1 - b.x0));
  assert.equal(f.walls.find((w) => w.id === "top")!.b.x, 6);
});

test("dış kenar uzatılınca ev büyür, kapı yerinde kalır", () => {
  const f = resizeRoom(twoRooms(), "A", 3.8, 2.8, "r");
  const bot = f.walls.find((w) => w.id === "bot")!;
  assert.equal(f.walls.find((w) => w.id === "left")!.a.x, -1);
  assert.equal(bot.b.x, -1);
  // kapı dünyada x = 5'teydi (bot a=6'dan 1 m), a ucu kaymadı → pos aynı
  assert.equal(f.openings[0].pos, 1);
});

test("komşu odayla yer değiştirir", () => {
  assert.equal(neighborRoom(twoRooms(), "A", "r"), "B");
  const f = swapRooms(twoRooms(), "A", "B");
  const A = f.rooms.find((r) => r.id === "A")!;
  assert.ok(A.seed.x > 3);
  assert.ok(f.items[0].x > 3);
});

test("tek başına oda serbest, bitişik oda değil", () => {
  assert.equal(standalone(rectFloor(), "r1"), true);
  assert.equal(standalone(twoRooms(), "A"), false);
});

test("döndürülmüş evde de ölçü değişir, yer değişir", () => {
  const th = 0.6;
  const rot = (p: { x: number; y: number }) => ({ x: Math.round((p.x * Math.cos(th) - p.y * Math.sin(th)) * 1000) / 1000, y: Math.round((p.x * Math.sin(th) + p.y * Math.cos(th)) * 1000) / 1000 });
  const f0 = twoRooms();
  const f = { ...f0, walls: f0.walls.map((w) => ({ ...w, a: rot(w.a), b: rot(w.b) })), rooms: f0.rooms.map((r) => ({ ...r, seed: rot(r.seed) })), items: f0.items.map((it) => ({ ...it, ...rot(it) })) } as Floor;
  const b0 = roomBox(f, "A")!;
  assert.ok(b0.rect, "dikdörtgen bulunmalı");
  assert.ok(Math.abs(b0.x1 - b0.x0 - 2.8) < 0.15);
  const g = resizeRoom(f, "A", 3.8, 2.8);
  const b1 = roomBox(g, "A")!, b2 = roomBox(g, "B")!;
  assert.ok(Math.abs(b1.x1 - b1.x0 - 3.8) < 0.15 && Math.abs(b2.x1 - b2.x0 - 1.8) < 0.15);
  // değişmeyen duvar aynen kalır
  assert.deepEqual(g.walls.find((w) => w.id === "left"), f.walls.find((w) => w.id === "left"));
  assert.equal(neighborRoom(f, "A", "r"), "B");
});
