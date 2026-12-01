import assert from "node:assert/strict";
import test from "node:test";
import {
  applyProviderRatings,
  selectPublicProviders,
} from "../src/features/demo-marketplace/marketplaceDomain.ts";

test("authenticated customers see only published providers", () => {
  const demo = [{ id: "demo-provider" }];
  const published = [{ id: "published-provider" }];

  assert.deepEqual(selectPublicProviders(true, demo, published), published);
});

test("demo sessions continue to see seeded providers", () => {
  const demo = [{ id: "demo-provider" }];
  const published = [{ id: "published-provider" }];

  assert.deepEqual(selectPublicProviders(false, demo, published), demo);
});

test("published provider ratings use visible review averages and counts", () => {
  const providers = [
    { id: "reviewed", rating: 0, reviewCount: 0 },
    { id: "unreviewed", rating: 0, reviewCount: 0 },
  ];

  assert.deepEqual(
    applyProviderRatings(providers, [
      { provider_id: "reviewed", rating: 5 },
      { provider_id: "reviewed", rating: 4 },
    ]),
    [
      { id: "reviewed", rating: 4.5, reviewCount: 2 },
      { id: "unreviewed", rating: 0, reviewCount: 0 },
    ],
  );
});
