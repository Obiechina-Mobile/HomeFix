import { Info } from "lucide-react";
import type { ReactNode } from "react";

export function DemoDataNotice({ children }: { children: ReactNode }) {
  return (
    <div
      role="note"
      className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-3 text-xs leading-5 text-blue-900"
    >
      <Info size={16} className="mt-0.5 shrink-0 text-blue-700" />
      <p>{children}</p>
    </div>
  );
}
