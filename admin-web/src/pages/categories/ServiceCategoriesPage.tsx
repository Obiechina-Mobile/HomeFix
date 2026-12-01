import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { PageTitle } from "../../components/PageTitle";
import {
  listServiceCategories,
  saveServiceCategory,
  setServiceCategoryActive,
  type ServiceCategory,
} from "../../lib/marketplace";
import {
  loadServiceCategoryDashboard,
  type CategoryDashboardCounts,
} from "../../lib/categoryDashboard";
import { supabase } from "../../lib/supabase";

type CategoryForm = { id: string; name: string; description: string; icon: string };
const emptyForm: CategoryForm = { id: "", name: "", description: "", icon: "✦" };

function categorySlug(name: string) {
  return name.trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function ServiceCategoriesPage() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [counts, setCounts] = useState<CategoryDashboardCounts>({});
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [form, setForm] = useState<CategoryForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [statisticsWarning, setStatisticsWarning] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setStatisticsWarning("");
    try {
      const result = await loadServiceCategoryDashboard({
        loadCategories: listServiceCategories,
        loadProviderRows: async () => {
          const { data, error } = await supabase
            .from("provider_profiles")
            .select("category_ids");
          if (error) throw error;
          return data ?? [];
        },
        loadBookingRows: async () => {
          const { data, error } = await supabase
            .from("bookings")
            .select("category_id");
          if (error) throw error;
          return data ?? [];
        },
        onCategoriesLoaded: (categoryRows) => {
          setCategories(categoryRows);
          setCounts(
            Object.fromEntries(
              categoryRows.map((category) => [
                category.id,
                { providers: null, bookings: null },
              ]),
            ),
          );
          setLoading(false);
        },
        onCategoryError: (loadError) => {
          setCategories([]);
          setCounts({});
          setError(
            `Service categories could not be loaded. ${
              loadError instanceof Error ? loadError.message : "Please try again."
            }`,
          );
          setLoading(false);
        },
      });
      setCounts(result.counts);
      setStatisticsWarning(result.statisticsWarnings.join(" "));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load service category data.",
      );
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => categories.filter((category) => {
    const matchesQuery = `${category.name} ${category.description}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    const matchesStatus = activeFilter === "all" || (activeFilter === "active" ? category.is_active : !category.is_active);
    return matchesQuery && matchesStatus;
  }), [activeFilter, categories, query]);

  function openForm(category?: ServiceCategory) {
    setNotice("");
    setError("");
    setEditingId(category?.id ?? null);
    setForm(category
      ? { id: category.id, name: category.name, description: category.description, icon: category.icon }
      : emptyForm);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const id = editingId ?? categorySlug(form.name);
      if (!id) throw new Error("Enter a category name containing letters or numbers.");
      await saveServiceCategory({ ...form, id });
      setForm(null);
      setNotice("Category saved to Supabase.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this category.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(category: ServiceCategory) {
    if (
      category.is_active &&
      !window.confirm(
        `Deactivate ${category.name}? Existing provider and booking records will remain; new bookings in this category will be blocked.`,
      )
    ) {
      return;
    }
    setError("");
    setNotice("");
    try {
      await setServiceCategoryActive(category.id, !category.is_active);
      setNotice(`${category.name} is now ${category.is_active ? "inactive" : "active"}.`);
      await load();
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : "Could not update category status.");
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        section="Service categories"
        title="Service categories"
        description="Manage the real marketplace catalog. Inactive categories remain attached to existing providers and bookings."
        action={<button type="button" onClick={() => openForm()} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Add category</button>}
      />
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {statisticsWarning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{statisticsWarning} Categories remain available; affected counts are shown as unavailable.</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <input aria-label="Search categories" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search categories" className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
          <select aria-label="Filter by status" value={activeFilter} onChange={(event) => setActiveFilter(event.target.value)} className="h-10 rounded-lg border border-slate-200 px-3 text-sm">
            <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
          </select>
        </div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading categories…</p> : filtered.length === 0 ? <p className="p-6 text-sm text-slate-500">No service categories found.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Category</th><th className="px-5 py-3">Providers</th><th className="px-5 py-3">Bookings</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((category) => <tr key={category.id}>
                  <td className="px-5 py-4"><div className="font-semibold text-slate-900">{category.icon} {category.name}</div><div className="mt-1 text-xs text-slate-500">{category.description || "No description"} · {category.id}</div></td>
                  <td className="px-5 py-4">{counts[category.id]?.providers ?? "—"}</td><td className="px-5 py-4">{counts[category.id]?.bookings ?? "—"}</td>
                  <td className="px-5 py-4"><span className={category.is_active ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700" : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"}>{category.is_active ? "Active" : "Inactive"}</span></td>
                  <td className="px-5 py-4"><div className="flex gap-2"><button type="button" onClick={() => openForm(category)} className="text-xs font-semibold text-blue-700 hover:underline">Edit</button><button type="button" onClick={() => void toggleActive(category)} className="text-xs font-semibold text-slate-600 hover:underline">{category.is_active ? "Deactivate" : "Activate"}</button></div></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {form && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
        <form onSubmit={(event) => void submit(event)} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
          <h2 className="text-lg font-semibold">{editingId ? "Edit category" : "Add category"}</h2>
          {!editingId && <p className="text-xs text-slate-500">The ID is generated from the category name and becomes permanent once referenced.</p>}
          <label className="block text-sm">Name<input required minLength={2} maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3" /></label>
          <label className="block text-sm">Description<textarea maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-3" rows={3} /></label>
          <label className="block text-sm">Icon (emoji or short symbol)<input maxLength={16} value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3" /></label>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">Cancel</button><button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save category"}</button></div>
        </form>
      </div>}
    </div>
  );
}
