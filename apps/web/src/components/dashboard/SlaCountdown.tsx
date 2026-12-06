"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

export function SlaCountdown({ deadlineIso }: { deadlineIso: string }) {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    new Date(deadlineIso).getTime() - Date.now()
  );

  useEffect(() => {
    const id = setInterval(() => {
      setRemainingMs(new Date(deadlineIso).getTime() - Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [deadlineIso]);

  const overdue = remainingMs <= 0;
  const absSec = Math.floor(Math.abs(remainingMs) / 1000);
  const hours = Math.floor(absSec / 3600);
  const minutes = Math.floor((absSec % 3600) / 60);
  const seconds = absSec % 60;

  const formatted = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0"
  )}:${String(seconds).padStart(2, "0")}`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums ${
        overdue
          ? "border-[#E5B8B4] bg-[#FDF2F2] text-[#B3261E]"
          : "border-[#DFD4C3] bg-[#FAF5EE] text-[#78532E]"
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {overdue ? `SLA Overdue -${formatted}` : `24h SLA ${formatted}`}
    </span>
  );
}
