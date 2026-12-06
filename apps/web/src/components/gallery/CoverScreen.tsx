"use client";

import { Lock, Play } from "lucide-react";

export interface PublicGalleryProject {
  id: string;
  couple_names: string;
  event_date: string;
  timezone: string;
  slug: string;
  guest_mode_enabled: boolean;
  sla_deadline: string;
  expires_at: string;
  total_size_bytes: string;
  status: string;
  brand_name: string;
  brand_logo_url: string | null;
}

interface CoverScreenProps {
  project: PublicGalleryProject;
  onEnterPin: () => void;
  onEnterGuest: () => void;
}

export function CoverScreen({ project, onEnterPin, onEnterGuest }: CoverScreenProps) {
  const formattedDate = new Date(project.event_date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#11100E] px-6 py-10 text-[#FAF8F5]">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          {project.brand_logo_url ? (
            <img
              src={project.brand_logo_url}
              alt={project.brand_name}
              className="h-9 w-9 rounded-md object-cover outline outline-1 -outline-offset-1 outline-white/15"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-white/5 text-xs font-semibold uppercase tracking-wider text-[#D4B48C]">
              {project.brand_name.slice(0, 2)}
            </div>
          )}
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#A89F91]">Curated by</p>
            <p className="text-sm font-medium text-[#FAF8F5]">{project.brand_name}</p>
          </div>
        </div>
        <span className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[#D4B48C]">
          24h Express
        </span>
      </div>

      <div className="mx-auto my-auto max-w-md py-12 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#D4B48C]">
          {formattedDate}
        </p>
        <h1 className="mt-4 font-[family-name:var(--font-display)] text-5xl font-semibold leading-tight text-balance">
          {project.couple_names}
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#B8B0A4]">
          Ready-to-post vertical edits and unedited raw moments preserved in original quality.
        </p>

        <div className="mt-10 flex flex-col gap-3">
          <button
            type="button"
            onClick={onEnterPin}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#FAF8F5] px-5 py-3 text-sm font-semibold text-[#11100E] transition-transform active:scale-[0.97]"
          >
            <Lock className="h-4 w-4" />
            Unlock with Couple PIN
          </button>

          {project.guest_mode_enabled && (
            <button
              type="button"
              onClick={onEnterGuest}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md border border-white/20 bg-transparent px-5 py-3 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-white/5 active:scale-[0.97]"
            >
              <Play className="h-4 w-4" />
              Watch as Guest (Preview Only)
            </button>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-[#7D756A] tabular-nums">
        Gallery active until{" "}
        {new Date(project.expires_at).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        })}
      </p>
    </div>
  );
}
