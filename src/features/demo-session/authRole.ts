import type { AccountRole } from "../../types/auth";

export function mapHomeFixRolesToAccountRole(
  roles: readonly string[],
): AccountRole | null {
  if (roles.length !== 1) return null;
  if (roles[0] === "customer") return "customer";
  if (roles[0] === "provider") return "worker";
  return null;
}
