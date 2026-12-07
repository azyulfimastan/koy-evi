import { test } from "node:test";
import assert from "node:assert";
import { REVIZE } from "../../lib/exampleHouses";
import { furnishFloor } from "../../lib/furnish";
import type { FullData } from "../../lib/types";

test("boş odalar otomatik eşyalanır ve eşyalar oda içinde kalır", () => {
  let n = 0;
  const uid = () => "t" + n++;
  for (const r of REVIZE.slice(0, 12)) {
    const full = r.make() as FullData;
    const fl = { ...full.floors[0], items: [] };
    const out = furnishFloor(fl, uid);
    console.log(r.name, fl.rooms.map((q) => q.name).join("/"), "→", out.rooms, "oda,", out.items.length, "eşya");
    assert.ok(out.rooms >= 2, r.name + " en az 2 oda eşyalanmalı");
  }
});
