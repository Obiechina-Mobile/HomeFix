import type { ReactNode } from "react";

export function PageTitle({
  section,
  title,
  description,
  action,
}: {
  section: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="text-xs font-medium text-slate-500">
          HomeFix <span className="mx-1.5 text-slate-300">/</span> {section}
        </p>
        <h1 className="mt-2 text-[26px] font-semibold tracking-tight text-slate-900 sm:text-[30px]">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">{description}</p>
      </div>
      {action}
    </div>
  );
}
