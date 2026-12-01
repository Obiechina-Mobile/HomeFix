import type { AccountRole } from "./auth";

export interface DemoAccount {
  role: AccountRole;
  fullName: string;
  email: string;
  phone: string;
  isSampleAccount?: boolean;
}
