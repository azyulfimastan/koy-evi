import test from "node:test";
import assert from "node:assert/strict";
import { GARAGE_ROOFS, customGarageName, customGarageObj, customGarageOpen, customGarageRoof, isCustomGarage, isGarage } from "../../lib/outb";
import { gateKeyOf, gateName, gateOpen, isGate } from "../../lib/land";

test("özel garaj: ad içinde çatı ve kepenk durumu tutulur", () => {
  for (const r of GARAGE_ROOFS) {
    for (const open of [false, true]) {
      const n = customGarageName(r.key, open);
      assert.equal(customGarageRoof(n), r.key);
      assert.equal(customGarageOpen(n), open);
    }
  }
  const o = customGarageObj(1, 2, 90, 3.6, 6, 2.7, "kirma", "x");
  assert.ok(isCustomGarage(o));
  assert.ok(!isGarage(o), "eski sabit garaj sistemiyle karışmaz");
});

test("kumandalı kapı adları", () => {
  for (const k of ["normal", "surgulu", "cift"] as const) {
    const n = gateName(k, true);
    assert.equal(gateKeyOf(n), k);
    assert.ok(isGate({ kind: "fence", name: n }));
    assert.equal(gateOpen(n), k !== "normal");
  }
});
