import assert from "node:assert/strict";
import test from "node:test";
import {
  isNotificationSubscriptionFailure,
  runNotificationRefresh,
} from "../src/features/notifications/notificationRuntime.ts";

test("notification realtime failures are recognized without rejecting UI callbacks", async () => {
  assert.equal(isNotificationSubscriptionFailure("CHANNEL_ERROR"), true);
  assert.equal(isNotificationSubscriptionFailure("TIMED_OUT"), true);
  assert.equal(isNotificationSubscriptionFailure("CLOSED"), true);
  assert.equal(isNotificationSubscriptionFailure("SUBSCRIBED"), false);

  let surfaced = false;
  await assert.doesNotReject(
    runNotificationRefresh(
      async () => {
        throw new Error("Realtime refresh failed");
      },
      () => {
        surfaced = true;
      },
    ),
  );
  assert.equal(surfaced, true);
});
