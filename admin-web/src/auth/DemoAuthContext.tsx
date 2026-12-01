import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

type AdminUser = {
  id: string;
  email: string;
};

type AuthStatus = "loading" | "checking" | "signedOut" | "admin";
type AuthResult = { ok: true } | { ok: false; message: string };

type AdminAuthContextValue = {
  admin: AdminUser | null;
  status: AuthStatus;
  authMessage: string | null;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<boolean>;
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const authCheckId = useRef(0);

  const verifySession = useCallback(
    async (session: Session, checkId: number): Promise<AuthResult> => {
      let role: string | null = null;
      let roleLookupFailed = false;

      try {
        const { data, error } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", session.user.id)
          .eq("role", "admin")
          .maybeSingle();

        if (error) {
          roleLookupFailed = true;
        } else {
          role = data?.role ?? null;
        }
      } catch {
        roleLookupFailed = true;
      }

      if (checkId !== authCheckId.current) {
        return {
          ok: false,
          message: "Your session changed. Please try again.",
        };
      }

      if (roleLookupFailed || role !== "admin") {
        const message = roleLookupFailed
          ? "Unable to verify admin access. Please try again."
          : "Your account is not authorized to access the admin dashboard.";
        setAdmin(null);
        setStatus("signedOut");
        setAuthMessage(message);

        try {
          const { error } = await supabase.auth.signOut();
          if (error && checkId === authCheckId.current) {
            setAuthMessage(`${message} Please sign out and try again.`);
          }
        } catch {
          if (checkId === authCheckId.current) {
            setAuthMessage(`${message} Please sign out and try again.`);
          }
        }

        return { ok: false, message };
      }

      setAdmin({
        id: session.user.id,
        email: session.user.email ?? "",
      });
      setStatus("admin");
      setAuthMessage(null);
      return { ok: true };
    },
    [],
  );

  const applySession = useCallback(
    (session: Session | null) => {
      const checkId = ++authCheckId.current;
      if (!session) {
        setAdmin(null);
        setStatus("signedOut");
        return;
      }

      setAdmin(null);
      setStatus("checking");
      void Promise.resolve().then(() => verifySession(session, checkId));
    },
    [verifySession],
  );

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void Promise.resolve().then(() => {
        if (active) {
          applySession(session);
        }
      });
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) {
          return;
        }
        if (error) {
          authCheckId.current += 1;
          setAdmin(null);
          setStatus("signedOut");
          setAuthMessage("Unable to restore your session. Please sign in again.");
          return;
        }
        applySession(data.session);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        authCheckId.current += 1;
        setAdmin(null);
        setStatus("signedOut");
        setAuthMessage("Unable to restore your session. Please sign in again.");
      });

    return () => {
      active = false;
      authCheckId.current += 1;
      subscription.unsubscribe();
    };
  }, [applySession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const requestId = ++authCheckId.current;
      setAdmin(null);
      setStatus("checking");
      setAuthMessage(null);

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error || !data.session) {
          if (requestId === authCheckId.current) {
            setStatus("signedOut");
          }
          return {
            ok: false,
            message: "Unable to sign in. Check your email and password.",
          };
        }

        return verifySession(data.session, ++authCheckId.current);
      } catch {
        if (requestId === authCheckId.current) {
          setAdmin(null);
          setStatus("signedOut");
        }
        return {
          ok: false,
          message: "Unable to sign in. Please try again.",
        };
      }
    },
    [verifySession],
  );

  const signOut = useCallback(async (): Promise<boolean> => {
    const requestId = ++authCheckId.current;
    const currentAdmin = admin;
    setStatus("checking");
    setAuthMessage(null);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        if (requestId === authCheckId.current) {
          setAdmin(currentAdmin);
          setStatus(currentAdmin ? "admin" : "signedOut");
          setAuthMessage("Unable to sign out. Please try again.");
        }
        return false;
      }

      setAdmin(null);
      setStatus("signedOut");
      return true;
    } catch {
      if (requestId === authCheckId.current) {
        setAdmin(currentAdmin);
        setStatus(currentAdmin ? "admin" : "signedOut");
        setAuthMessage("Unable to sign out. Please try again.");
      }
      return false;
    }
  }, [admin]);

  const value = useMemo(
    () => ({ admin, status, authMessage, signIn, signOut }),
    [admin, status, authMessage, signIn, signOut],
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error("useAdminAuth must be used within AdminAuthProvider.");
  }
  return context;
}
