import assert from "node:assert/strict";
import test from "node:test";
import { mapHomeFixRolesToAccountRole } from "../src/features/demo-session/authRole.ts";
import { getAuthenticatedHomeRoute } from "../src/utils/auth-navigation.ts";

test("Supabase account roles map only unambiguous customer and provider roles", () => {
  assert.equal(mapHomeFixRolesToAccountRole(["customer"]), "customer");
  assert.equal(mapHomeFixRolesToAccountRole(["provider"]), "worker");
  assert.equal(mapHomeFixRolesToAccountRole([]), null);
  assert.equal(mapHomeFixRolesToAccountRole(["admin"]), null);
  assert.equal(mapHomeFixRolesToAccountRole(["customer", "provider"]), null);
  assert.equal(mapHomeFixRolesToAccountRole(["provider", "provider"]), null);
});

test("restored account roles route to their matching app home", () => {
  assert.equal(
    getAuthenticatedHomeRoute("customer"),
    "/(customer)/(tabs)/home",
  );
  assert.equal(
    getAuthenticatedHomeRoute("worker"),
    "/(provider)/(tabs)/dashboard",
  );
});
