import assert from "node:assert/strict";
import test from "node:test";
import { getFriendlyBackendError } from "../src/utils/backend-error.ts";

test("database schema errors become actionable without exposing SQL details", () => {
  assert.match(
    getFriendlyBackendError(
      { code: "42P01", message: 'relation "public.bookings" does not exist' },
      "Bookings could not be loaded.",
    ),
    /database setup is incomplete/,
  );
  assert.match(
    getFriendlyBackendError(
      { code: "PGRST202", message: "function public.list_my_conversations not found" },
      "Conversations could not be loaded.",
    ),
    /database setup is incomplete/,
  );
  assert.doesNotMatch(
    getFriendlyBackendError(
      { code: "42P01", message: 'relation "public.bookings" does not exist' },
      "Bookings could not be loaded.",
    ),
    /public\.bookings/,
  );
});

test("permission, network, and unknown errors retain safe user-facing messages", () => {
  assert.match(
    getFriendlyBackendError({ code: "42501" }, "Request failed."),
    /does not have permission/,
  );
  assert.match(
    getFriendlyBackendError(
      new TypeError("Network request failed"),
      "Request failed.",
    ),
    /internet connection/,
  );
  assert.equal(
    getFriendlyBackendError({ message: "private diagnostic" }, "Request failed."),
    "Request failed.",
  );
});
