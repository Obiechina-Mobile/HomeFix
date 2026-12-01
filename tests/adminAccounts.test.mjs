import assert from "node:assert/strict";
import test from "node:test";
import { matchesAdminCustomerSearch } from "../admin-web/src/lib/adminCustomerSearch.ts";

const customer = {
  full_name: "Customer Example",
  email: "customer@example.test",
  phone: "+1 555 0100",
};

test("admin customer search matches name, registered email, and phone", () => {
  assert.equal(matchesAdminCustomerSearch(customer, "customer example"), true);
  assert.equal(matchesAdminCustomerSearch(customer, "CUSTOMER@EXAMPLE.TEST"), true);
  assert.equal(matchesAdminCustomerSearch(customer, "555 0100"), true);
  assert.equal(matchesAdminCustomerSearch(customer, "unknown"), false);
  assert.equal(matchesAdminCustomerSearch(customer, ""), true);
});
