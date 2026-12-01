import assert from "node:assert/strict";
import test from "node:test";
import { loadServiceCategoryDashboard } from "../admin-web/src/lib/categoryDashboard.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const category = {
  id: "plumber",
  name: "Plumber",
  description: "Plumbing services",
  icon: "P",
  is_active: true,
};

test("categories are published before failed provider and booking statistics settle", async () => {
  const providers = deferred();
  const bookings = deferred();
  const categoriesVisible = deferred();
  let visibleCategories;

  const loading = loadServiceCategoryDashboard({
    loadCategories: async () => [category],
    loadProviderRows: () => providers.promise,
    loadBookingRows: () => bookings.promise,
    onCategoriesLoaded: (rows) => {
      visibleCategories = rows;
      categoriesVisible.resolve();
    },
    onCategoryError: (error) => {
      throw error;
    },
  });

  await categoriesVisible.promise;
  assert.deepEqual(visibleCategories, [category]);

  providers.reject(new Error("provider permission denied"));
  bookings.reject(new Error("bookings unavailable"));
  const result = await loading;

  assert.equal(result.counts.plumber.providers, null);
  assert.equal(result.counts.plumber.bookings, null);
  assert.match(result.statisticsWarnings[0], /Provider statistics could not be loaded/);
  assert.match(result.statisticsWarnings[1], /Booking statistics could not be loaded/);
});

test("a category query failure is reported without showing categories", async () => {
  const providerRows = deferred();
  const bookingRows = deferred();
  const categoryErrorReported = deferred();
  let visibleCategories = null;
  let reportedError;

  const loading = loadServiceCategoryDashboard({
    loadCategories: async () => {
      throw new Error("category query failed");
    },
    loadProviderRows: () => providerRows.promise,
    loadBookingRows: () => bookingRows.promise,
    onCategoriesLoaded: (rows) => {
      visibleCategories = rows;
    },
    onCategoryError: (error) => {
      reportedError = error;
      categoryErrorReported.resolve();
    },
  });

  await categoryErrorReported.promise;
  assert.equal(reportedError.message, "category query failed");
  assert.equal(visibleCategories, null);

  providerRows.resolve([]);
  bookingRows.resolve([]);
  const result = await loading;
  assert.deepEqual(result.counts, {});
});

test("successful statistics count providers and bookings while retaining category data", async () => {
  const displayedCategories = [];
  const result = await loadServiceCategoryDashboard({
    loadCategories: async () => [category],
    loadProviderRows: async () => [{ category_ids: ["plumber"] }],
    loadBookingRows: async () => [{ category_id: "plumber" }],
    onCategoriesLoaded: (rows) => displayedCategories.push(...rows),
    onCategoryError: (error) => {
      throw error;
    },
  });

  assert.deepEqual(displayedCategories, [category]);
  assert.deepEqual(result.counts.plumber, { providers: 1, bookings: 1 });
  assert.deepEqual(result.statisticsWarnings, []);
});
