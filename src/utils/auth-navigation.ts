import type { AccountRole } from "../types/auth";

export function getAuthenticatedHomeRoute(
  role: AccountRole,
): "/(customer)/(tabs)/home" | "/(provider)/(tabs)/dashboard" {
  return role === "customer"
    ? "/(customer)/(tabs)/home"
    : "/(provider)/(tabs)/dashboard";
}
