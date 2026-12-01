export function isNotificationSubscriptionFailure(status: string) {
  return (
    status === "CHANNEL_ERROR" ||
    status === "TIMED_OUT" ||
    status === "CLOSED"
  );
}

export async function runNotificationRefresh(
  refresh: () => Promise<void>,
  onError: () => void,
) {
  try {
    await refresh();
  } catch {
    onError();
  }
}
