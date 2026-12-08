import { test } from "node:test";
import assert from "node:assert";
import { moveRoom, resizeRoom, roomBox } from "../../lib/roomOps";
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
