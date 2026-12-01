import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { demoCustomer } from "../../data/customer-demo";
import { demoProviderAccount } from "../../data/provider-demo";
import type { DemoAccount } from "../../types/demo-session";
import type { AccountRole } from "../../types/auth";
import { supabase } from "../../lib/supabase";
import { mapHomeFixRolesToAccountRole } from "./authRole";

type DemoSessionContextValue = {
  account: DemoAccount | null;
  authenticatedAccount: DemoAccount | null;
  authenticatedRole: AccountRole | null;
  authRoleError: string | null;
  isAuthReady: boolean;
  isSupabaseAuthenticated: boolean;
  setAccount: (account: DemoAccount | null) => void;
  clearAccount: () => void;
  signInAsDemo: (role: AccountRole) => DemoAccount;
};

const DemoSessionContext = createContext<DemoSessionContextValue | null>(null);

const authRoleLookupTimeoutMs = 15_000;

function withAuthRoleLookupTimeout<T>(request: () => Promise<T>): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => {
        reject(new Error("Account role lookup timed out."));
      },
      authRoleLookupTimeoutMs,
    );
  });

  return Promise.race([
    Promise.resolve().then(request),
    timeout,
  ]).finally(() => clearTimeout(timeoutId));
}

export async function getAuthenticatedAccountRole(
  userId: string,
): Promise<AccountRole | null> {
  const { data, error } = await withAuthRoleLookupTimeout(
    async () =>
      await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .in("role", ["customer", "provider"])
        .limit(2),
  );

  if (error) {
    throw error;
  }

  return mapHomeFixRolesToAccountRole(
    (data ?? []).map((row) => row.role),
  );
}

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<DemoAccount | null>(null);
  const [authenticatedAccount, setAuthenticatedAccount] =
    useState<DemoAccount | null>(null);
  const [authenticatedRole, setAuthenticatedRole] =
    useState<AccountRole | null>(null);
  const [authRoleError, setAuthRoleError] = useState<string | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSupabaseAuthenticated, setIsSupabaseAuthenticated] = useState(false);
  const roleCheckId = useRef(0);
  const authenticatedUserId = useRef<string | null>(null);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setIsSupabaseAuthenticated(Boolean(session?.user));

      if (event === "SIGNED_OUT" || !session?.user) {
        roleCheckId.current += 1;
        authenticatedUserId.current = null;
        setAuthenticatedAccount(null);
        setAuthenticatedRole(null);
        setAuthRoleError(null);
        setAccount((current) => (event === "SIGNED_OUT" ? null : current));
        setIsAuthReady(true);
        return;
      }

      if (
        event === "TOKEN_REFRESHED" &&
        authenticatedUserId.current === session.user.id
      ) {
        setIsAuthReady(true);
        return;
      }

      const currentRoleCheckId = ++roleCheckId.current;
      setIsAuthReady(false);
      setAuthenticatedAccount(null);
      setAuthenticatedRole(null);
      setAuthRoleError(null);

      void Promise.resolve().then(async () => {
        try {
          const role = await getAuthenticatedAccountRole(session.user.id);
          if (currentRoleCheckId !== roleCheckId.current) {
            return;
          }
          if (!role) {
            authenticatedUserId.current = null;
            setAccount(null);
            setIsAuthReady(true);
            return;
          }

          const fullName = session.user.user_metadata.full_name;
          const phone = session.user.user_metadata.phone;
          const nextAuthenticatedAccount: DemoAccount = {
            role,
            fullName: typeof fullName === "string" ? fullName : "",
            email: session.user.email ?? "",
            phone: typeof phone === "string" ? phone : "",
          };
          authenticatedUserId.current = session.user.id;
          setAuthenticatedRole(role);
          setAuthenticatedAccount(nextAuthenticatedAccount);
          setAccount(nextAuthenticatedAccount);
        } catch (error) {
          if (currentRoleCheckId !== roleCheckId.current) {
            return;
          }
          authenticatedUserId.current = null;
          setAuthRoleError(
            error instanceof Error
              ? `Unable to verify your account type: ${error.message}`
              : "Unable to verify your account type. Please try again.",
          );
        } finally {
          if (currentRoleCheckId === roleCheckId.current) {
            setIsAuthReady(true);
          }
        }
      });
    });

    return () => subscription.unsubscribe();
  }, []);

  const value = useMemo<DemoSessionContextValue>(
    () => ({
      account,
      authenticatedAccount,
      authenticatedRole,
      authRoleError,
      isAuthReady,
      isSupabaseAuthenticated,
      setAccount,
      clearAccount: () => setAccount(null),
      signInAsDemo: (role) => {
        if (role === "customer" && authenticatedAccount) {
          setAccount(authenticatedAccount);
          return authenticatedAccount;
        }

        const demoAccount =
          role === "customer"
            ? {
                role,
                fullName: demoCustomer.fullName,
                email: demoCustomer.email,
                phone: demoCustomer.phone,
              }
            : {
                role,
                fullName: demoProviderAccount.fullName,
                email: demoProviderAccount.email,
                phone: demoProviderAccount.phone,
                isSampleAccount: true,
              };
        setAccount(demoAccount);
        return demoAccount;
      },
    }),
    [
      account,
      authenticatedAccount,
      authenticatedRole,
      authRoleError,
      isAuthReady,
      isSupabaseAuthenticated,
    ],
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}

export function useDemoSession() {
  const context = useContext(DemoSessionContext);
  if (!context) {
    throw new Error("useDemoSession must be used within DemoSessionProvider.");
  }
  return context;
}
