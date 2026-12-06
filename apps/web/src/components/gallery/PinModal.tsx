"use client";

import { useState } from "react";
import { Lock, X } from "lucide-react";

interface PinModalProps {
  slug: string;
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
}

export function PinModal({ slug, open, onClose, onVerified }: PinModalProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(slug)}/verify-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Invalid PIN");
        return;
      }
      setPin("");
      onVerified();
    } catch {
      setError("Network error while verifying PIN");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-sm rounded-lg border border-white/15 bg-[#181614] p-6 text-[#FAF8F5]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Lock className="h-4 w-4 text-[#D4B48C]" />
            Enter Couple PIN
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN modal"
            className="flex h-10 w-10 items-center justify-center rounded-md text-[#A89F91] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#A89F91]">
          Unlock favorite selection, original file downloads, and full ZIP archive access.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <input
            type="password"
            inputMode="numeric"
            pattern="\d{4,6}"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="4-6 digit PIN"
            autoFocus
            className="w-full rounded-md border border-white/20 bg-[#0F0E0D] px-4 py-3 text-center text-lg tracking-[0.35em] text-[#FAF8F5] tabular-nums focus:border-[#D4B48C] focus:outline-none"
          />

          {error && <p className="text-xs text-[#F28B82]">{error}</p>}

          <button
            type="submit"
            disabled={submitting || pin.length < 4}
            className="min-h-[44px] w-full rounded-md bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#11100E] transition-transform active:scale-[0.97] disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Unlock Gallery"}
          </button>
        </form>
      </div>
    </div>
  );
}
