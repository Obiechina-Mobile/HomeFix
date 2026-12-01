import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAdminAuth } from "../auth/DemoAuthContext";

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function LoginPage() {
  const { admin, authMessage, signIn } = useAdminAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  if (admin) {
    return <Navigate to="/admin" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const trimmedEmail = email.trim();
    const nextEmailError = isValidEmail(trimmedEmail)
      ? ""
      : "Enter a valid email address.";
    const nextPasswordError = password.trim()
      ? ""
      : "Enter your password.";
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    if (nextEmailError || nextPasswordError) {
      setFormError("Please correct the highlighted fields to continue.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await signIn(trimmedEmail, password);
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      navigate("/admin", { replace: true });
    } catch {
      setFormError("Unable to sign in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f2f5fa] px-4 py-8 sm:px-6">
      <div className="grid w-full max-w-[1020px] overflow-hidden rounded-[26px] bg-white shadow-[0_24px_70px_-28px_rgba(15,35,65,0.28)] lg:min-h-[640px] lg:grid-cols-[0.94fr_1.06fr]">
        <section className="relative hidden flex-col justify-between overflow-hidden bg-[#101d32] p-10 text-white lg:flex xl:p-12">
          <div className="absolute -right-28 -top-20 h-80 w-80 rounded-full border border-white/10" />
          <div className="absolute -right-12 -top-4 h-48 w-48 rounded-full border border-white/10" />
          <div className="absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-blue-500/10 blur-2xl" />

          <div className="relative">
            <img
              src="/brand/homefix-logo.png"
              alt="HomeFix"
              className="h-[136px] w-[234px] rounded-xl bg-white p-2 object-contain"
            />
          </div>

          <div className="relative py-10">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-300/20 bg-blue-300/10 px-3 py-1.5 text-xs font-medium text-blue-100">
              <ShieldCheck size={15} />
              Marketplace operations
            </div>
            <h1 className="max-w-md text-4xl font-semibold leading-[1.16] tracking-tight xl:text-[42px]">
              A clearer view of every home service.
            </h1>
            <p className="mt-5 max-w-sm text-sm leading-6 text-slate-300">
              The workspace for keeping your HomeFix marketplace organized.
            </p>
            <div className="mt-10 flex items-center gap-3">
              <div className="flex -space-x-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#101d32] bg-blue-200 text-[10px] font-bold text-blue-900">
                  H
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#101d32] bg-teal-200 text-[10px] font-bold text-teal-900">
                  F
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#101d32] bg-amber-200 text-[10px] font-bold text-amber-900">
                  X
                </span>
              </div>
              <p className="text-xs text-slate-300">
                One workspace, thoughtfully organized
              </p>
            </div>
          </div>

          <p className="relative text-[11px] text-slate-500">
            HomeFix Admin · Authorized access only
          </p>
        </section>

        <section className="flex items-center justify-center px-6 py-10 sm:px-12 lg:px-12 xl:px-[72px]">
          <div className="w-full max-w-[390px]">
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <img
                src="/brand/homefix-compact.png"
                alt="HomeFix"
                className="h-[72px] w-[132px] object-contain"
              />
              <div>
                <p className="font-bold text-slate-900">Admin</p>
                <p className="text-xs text-slate-500">Administration portal</p>
              </div>
            </div>

            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-blue-700">
                Welcome
              </p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-slate-900">
                Sign in to your workspace
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Sign in with an authorized HomeFix administrator account.
              </p>
            </div>

            <div
              role="note"
              className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3"
            >
              <ShieldCheck
                size={17}
                className="mt-0.5 shrink-0 text-amber-700"
              />
              <p className="text-xs leading-5 text-amber-900">
                <span className="font-semibold">Admin access only.</span> Your
                account must have the administrator role.
              </p>
            </div>

            {formError || authMessage ? (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
              >
                {formError || authMessage}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-xs font-semibold text-slate-700"
                >
                  Email address
                </label>
                <div
                  className={`flex h-12 items-center gap-3 rounded-xl border bg-white px-3.5 transition focus-within:ring-4 ${
                    emailError
                      ? "border-red-300 focus-within:border-red-400 focus-within:ring-red-100"
                      : "border-slate-200 focus-within:border-blue-400 focus-within:ring-blue-50"
                  }`}
                >
                  <Mail size={17} className="shrink-0 text-slate-400" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@homefix.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setEmailError("");
                      setFormError("");
                    }}
                    aria-invalid={Boolean(emailError)}
                    aria-describedby={emailError ? "email-error" : undefined}
                    className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
                {emailError ? (
                  <p id="email-error" className="mt-1.5 text-xs text-red-700">
                    {emailError}
                  </p>
                ) : null}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Password
                  </label>
                  <span className="text-[10px] font-medium text-slate-400">
                    Admin account
                  </span>
                </div>
                <div
                  className={`flex h-12 items-center gap-3 rounded-xl border bg-white px-3.5 transition focus-within:ring-4 ${
                    passwordError
                      ? "border-red-300 focus-within:border-red-400 focus-within:ring-red-100"
                      : "border-slate-200 focus-within:border-blue-400 focus-within:ring-blue-50"
                  }`}
                >
                  <LockKeyhole size={17} className="shrink-0 text-slate-400" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setPasswordError("");
                      setFormError("");
                    }}
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby={
                      passwordError ? "password-error" : undefined
                    }
                    className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="rounded-md p-1 text-slate-400 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {passwordError ? (
                  <p
                    id="password-error"
                    className="mt-1.5 text-xs text-red-700"
                  >
                    {passwordError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-70"
              >
                {isLoading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <p className="mt-7 text-center text-[11px] leading-5 text-slate-400">
              Your administrator session is securely managed by Supabase.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
