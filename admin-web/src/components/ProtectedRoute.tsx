import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAdminAuth } from "../auth/DemoAuthContext";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { admin, status } = useAdminAuth();
  const location = useLocation();

  if (status === "loading" || status === "checking") {
    return (
      <main
        role="status"
        className="grid min-h-screen place-items-center bg-[#f2f5fa] px-4 text-sm text-slate-600"
      >
        Checking administrator access...
      </main>
    );
  }

  if (status !== "admin" || !admin) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return children;
}
