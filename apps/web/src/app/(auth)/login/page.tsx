"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [brandName, setBrandName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login" ? { email, password } : { email, password, brandName };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-12 text-[#171614]">
      <div className="w-full max-w-md rounded-lg border border-[#E5DFD6] bg-white p-7">
        <div className="flex items-center justify-between">
          <Link href="/" className="font-[family-name:var(--font-display)] text-2xl font-semibold">
            VowSync
          </Link>
          <span className="text-xs font-medium uppercase tracking-wider text-[#8C643B]">
            WCC Studio
          </span>
        </div>

        <h1 className="mt-5 text-xl font-semibold">
          {mode === "login" ? "Sign in to Creator Dashboard" : "Create WCC Studio Account"}
        </h1>
        <p className="mt-1 text-sm text-[#5C574F]">
          Manage wedding rundowns, vendor credits, and 24-hour express galleries.
        </p>

        <div className="mt-5 flex gap-2 border-b border-[#EFECE6] pb-3">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`flex-1 rounded-md py-2 text-xs font-semibold ${
              mode === "login" ? "bg-[#171614] text-white" : "bg-[#F3EFEA] text-[#5C574F]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`flex-1 rounded-md py-2 text-xs font-semibold ${
              mode === "register" ? "bg-[#171614] text-white" : "bg-[#F3EFEA] text-[#5C574F]"
            }`}
          >
            Register Studio
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "register" && (
            <div>
              <label className="block text-xs font-medium text-[#3E3A35]">Brand / Studio Name</label>
              <input
                type="text"
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Atelier Lumiere WCC"
                className="mt-1.5 w-full rounded-md border border-[#D4CCC0] px-3 py-2.5 text-sm focus:border-[#171614] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#3E3A35]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="creator@studio.com"
              className="mt-1.5 w-full rounded-md border border-[#D4CCC0] px-3 py-2.5 text-sm focus:border-[#171614] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3E3A35]">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1.5 w-full rounded-md border border-[#D4CCC0] px-3 py-2.5 text-sm focus:border-[#171614] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-[#B3261E]">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] w-full rounded-md bg-[#171614] px-4 py-2.5 text-sm font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-50"
          >
            {submitting
              ? "Please wait..."
              : mode === "login"
              ? "Sign In"
              : "Create Studio Account"}
          </button>
        </form>
      </div>
    </main>
  );
}
