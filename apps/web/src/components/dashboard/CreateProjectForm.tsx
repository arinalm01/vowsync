"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

interface CreateProjectFormProps {
  onCreated: () => void;
}

export function CreateProjectForm({ onCreated }: CreateProjectFormProps) {
  const [coupleNames, setCoupleNames] = useState("");
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [slug, setSlug] = useState("");
  const [clientPin, setClientPin] = useState("");
  const [guestModeEnabled, setGuestModeEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coupleNames,
          eventDate,
          timezone,
          slug: slug || undefined,
          clientPin,
          guestModeEnabled,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to create project");
        return;
      }
      setCoupleNames("");
      setSlug("");
      setClientPin("");
      onCreated();
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-[#E5DFD6] bg-white p-5"
    >
      <h2 className="text-base font-semibold">New Wedding Project</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="block text-xs font-medium text-[#3E3A35]">Couple Names</label>
          <input
            type="text"
            required
            value={coupleNames}
            onChange={(e) => setCoupleNames(e.target.value)}
            placeholder="Andi & Sinta"
            className="mt-1 w-full rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#3E3A35]">Event Date</label>
          <input
            type="date"
            required
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#3E3A35]">Timezone</label>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#D4CCC0] bg-white px-3 py-2 text-sm"
          >
            <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
            <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
            <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
            <option value="UTC">UTC</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#3E3A35]">Gallery Slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="andi-sinta-wedding"
            className="mt-1 w-full rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#3E3A35]">Client PIN (4-6 digits)</label>
          <input
            type="text"
            required
            pattern="\d{4,6}"
            maxLength={6}
            value={clientPin}
            onChange={(e) => setClientPin(e.target.value)}
            placeholder="2412"
            className="mt-1 w-full rounded-md border border-[#D4CCC0] px-3 py-2 text-sm tabular-nums"
          />
        </div>

        <div className="flex items-end">
          <label className="flex min-h-[40px] items-center gap-2 text-sm text-[#3E3A35]">
            <input
              type="checkbox"
              checked={guestModeEnabled}
              onChange={(e) => setGuestModeEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#171614]"
            />
            Allow Guest Watch-Only Mode
          </label>
        </div>
      </div>

      {error && <p className="mt-3 text-xs font-medium text-[#B3261E]">{error}</p>}

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#171614] px-5 py-2.5 text-sm font-semibold text-white active:scale-[0.97] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {submitting ? "Creating..." : "Create Project"}
        </button>
      </div>
    </form>
  );
}
