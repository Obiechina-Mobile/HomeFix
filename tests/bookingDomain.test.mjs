import assert from "node:assert/strict";
import test from "node:test";
import {
  formatBookingTime,
  formatBookingCategoryId,
  isDatabaseBookingStatus,
  isValidBookingDate,
  toAppBookingStatus,
  toDatabaseTime,
  toProviderJobStatus,
  createBookingRequestId,
} from "../src/features/bookings/bookingDomain.ts";

test("booking statuses map consistently between Supabase and mobile views", () => {
  assert.equal(toAppBookingStatus("accepted"), "Accepted");
  assert.equal(toAppBookingStatus("in_progress"), "In Progress");
  assert.equal(toProviderJobStatus("pending"), "New request");
  assert.equal(toProviderJobStatus("cancelled"), "Cancelled");
  assert.equal(isDatabaseBookingStatus("rejected"), true);
  assert.equal(isDatabaseBookingStatus("confirmed"), false);
  assert.throws(() => toAppBookingStatus("confirmed"), /Unsupported booking status/);
});

test("booking times normalize both 12-hour and 24-hour input", () => {
  assert.equal(toDatabaseTime("09:00 AM"), "09:00:00");
  assert.equal(toDatabaseTime("12:30 AM"), "00:30:00");
  assert.equal(toDatabaseTime("12:30 PM"), "12:30:00");
  assert.equal(toDatabaseTime("23:45"), "23:45:00");
  assert.equal(toDatabaseTime("13:90 PM"), null);
  assert.equal(formatBookingTime("15:05:00"), "03:05 PM");
  assert.equal(formatBookingCategoryId("air-conditioner_install"), "Air Conditioner Install");
});

test("booking dates must be real ISO dates and not be in the past", () => {
  const today = new Date("2026-11-22T12:00:00Z");
  assert.equal(isValidBookingDate("2026-11-22", today), true);
  assert.equal(isValidBookingDate("2024-02-29", today), false);
  assert.equal(isValidBookingDate("2026-02-30", today), false);
  assert.equal(isValidBookingDate("2026-11-2", today), false);
});

test("booking request IDs are UUIDs suitable for server-side idempotency", () => {
  assert.match(
    createBookingRequestId(),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});
