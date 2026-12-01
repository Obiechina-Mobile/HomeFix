import assert from "node:assert/strict";
import test from "node:test";
import {
  collectProviderServicePriceDrafts,
} from "../src/features/catalog/providerServiceDomain.ts";

test("provider service drafts require at least one saved starting price", () => {
  assert.throws(
    () => collectProviderServicePriceDrafts(["plumber"], {}, {}),
    /Customers can only book services with a saved price/,
  );
});

test("provider service drafts include only selected categories with valid real prices", () => {
  assert.deepEqual(
    collectProviderServicePriceDrafts(
      ["plumber", "electrician"],
      { plumber: "12500", electrician: " " },
      { plumber: "Inspection fee" },
    ),
    [
      {
        categoryId: "plumber",
        description: "Inspection fee",
        priceAmount: 12500,
      },
    ],
  );
});

test("provider service drafts reject invalid or out-of-range prices", () => {
  for (const price of ["not-a-price", "-1", "10000000000"]) {
    assert.throws(
      () =>
        collectProviderServicePriceDrafts(
          ["plumber"],
          { plumber: price },
          {},
        ),
      /valid non-negative starting price/,
    );
  }
});
