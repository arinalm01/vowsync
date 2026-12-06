"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";

export interface RundownRow {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  sort_order: number;
}

export function RundownManager({
  projectId,
  rundowns,
  onChange,
}: {
  projectId: string;
  rundowns: RundownRow[];
  onChange: () => void;
}) {
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("10:00");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await fetch(`/api/projects/${projectId}/rundowns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        startTime,
        endTime,
        sortOrder: rundowns.length + 1,
      }),
    });
    if (res.ok) {
      setTitle("");
      onChange();
    }
  }

  async function handleDelete(rundownId: string) {
    const res = await fetch(
      `/api/projects/${projectId}/rundowns?rundownId=${encodeURIComponent(rundownId)}`,
      { method: "DELETE" }
    );
    if (res.ok) onChange();
  }

  return (
    <section className="rounded-lg border border-[#E5DFD6] bg-white p-5">
      <h2 className="text-base font-semibold">Event Rundowns (Auto-Grouping)</h2>
      <p className="mt-1 text-xs text-[#5C574F]">
        Clips uploaded with a recorded timestamp are automatically matched to these windows.
      </p>

      <form onSubmit={handleAdd} className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Morning Prep"
          className="min-w-[160px] flex-1 rounded-md border border-[#D4CCC0] px-3 py-2 text-sm"
        />
        <input
          type="time"
          required
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm tabular-nums"
        />
        <input
          type="time"
          required
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          className="rounded-md border border-[#D4CCC0] px-3 py-2 text-sm tabular-nums"
        />
        <button
          type="submit"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#171614] px-4 text-xs font-semibold text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Slot
        </button>
      </form>

      <ul className="mt-4 divide-y divide-[#EFECE6]">
        {rundowns.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2.5 text-sm">
            <div>
              <span className="font-medium">{r.title}</span>
              <span className="ml-3 text-xs text-[#6B645B] tabular-nums">
                {r.start_time.slice(0, 5)} – {r.end_time.slice(0, 5)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(r.id)}
              aria-label={`Delete ${r.title}`}
              className="rounded-md p-2 text-[#7D756A] hover:bg-[#F5F2ED] hover:text-[#B3261E]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
        {rundowns.length === 0 && (
          <li className="py-3 text-xs text-[#7D756A]">No rundowns added yet.</li>
        )}
      </ul>
    </section>
  );
}
