import { useEffect, useState, type FormEvent } from "react";
import { PageTitle } from "../components/PageTitle";
import {
  loadAdminMarketplaceSettings,
  updateAdminMarketplaceSettings,
  type AdminMarketplaceSettings,
} from "../lib/marketplace";

type SettingsForm = Omit<AdminMarketplaceSettings, "updated_at">;

export function SettingsPage() {
  const [settings, setSettings] = useState<AdminMarketplaceSettings | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loadAdminMarketplaceSettings()
      .then((result) => {
        if (!active) return;
        setSettings(result);
        setForm({
          bookings_enabled: result.bookings_enabled,
          notifications_enabled: result.notifications_enabled,
        });
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Marketplace settings could not be loaded.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshAttempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const disabledFeatures = [
      settings?.bookings_enabled && !form.bookings_enabled
        ? "new booking requests"
        : "",
      settings?.notifications_enabled && !form.notifications_enabled
        ? "new in-app notifications"
        : "",
    ].filter(Boolean);
    if (
      disabledFeatures.length &&
      !window.confirm(
        `Disable ${disabledFeatures.join(" and ")}? Existing records will remain unchanged.`,
      )
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      await updateAdminMarketplaceSettings(form);
      setNotice("Marketplace settings saved.");
      setRefreshAttempt((attempt) => attempt + 1);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Marketplace settings could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        section="Settings"
        title="Marketplace settings"
        description="These controls are enforced by the booking and notification database triggers."
      />
      {notice ? (
        <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          <p>{error}</p>
          {!settings ? (
            <button
              type="button"
              onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
              className="mt-2 font-semibold underline"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {loading ? (
        <p role="status" className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">
          Loading marketplace settings…
        </p>
      ) : form ? (
        <form onSubmit={(event) => void save(event)} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Bookings</h2>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={form.bookings_enabled}
                onChange={(event) =>
                  setForm({ ...form, bookings_enabled: event.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <span className="font-medium text-slate-800">Accept new booking requests</span>
                <span className="mt-1 block text-xs text-slate-500">
                  Existing bookings remain unchanged when new requests are disabled.
                </span>
              </span>
            </label>
          </section>

          <section className="space-y-4 border-t border-slate-100 pt-5">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={form.notifications_enabled}
                onChange={(event) =>
                  setForm({ ...form, notifications_enabled: event.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <span className="font-medium text-slate-800">Create in-app notifications</span>
                <span className="mt-1 block text-xs text-slate-500">
                  Applies to notifications created after this setting is saved. It does not delete existing notifications.
                </span>
              </span>
            </label>
          </section>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-slate-500">
              Last updated {new Date(settings?.updated_at ?? "").toLocaleString()}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save settings"}
            </button>
          </div>

          <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
            Email, SMS, payment, and secret-key configuration are not available here because the current app has no supported marketplace settings implementation for them.
          </p>
        </form>
      ) : null}
    </div>
  );
}
