"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Lock } from "lucide-react";
import { CoverScreen, type PublicGalleryProject } from "@/components/gallery/CoverScreen";
import { PinModal } from "@/components/gallery/PinModal";
import { CaptionSheet } from "@/components/gallery/CaptionSheet";
import { VerticalSwipePlayer, type GalleryClip } from "@/components/gallery/VerticalSwipePlayer";

interface RundownItem {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  sort_order: number;
}

interface GalleryShellProps {
  slug: string;
}

export function GalleryShell({ slug }: GalleryShellProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [project, setProject] = useState<PublicGalleryProject | null>(null);
  const [pinVerified, setPinVerified] = useState(false);
  const [entered, setEntered] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<"edited" | "raw">("edited");
  const [selectedRundownId, setSelectedRundownId] = useState<string>("all");
  const [rundowns, setRundowns] = useState<RundownItem[]>([]);
  const [clips, setClips] = useState<GalleryClip[]>([]);
  const [captionText, setCaptionText] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const loadMetadata = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(slug)}`);
      if (res.status === 410) {
        setExpired(true);
        return;
      }
      if (!res.ok) {
        setErrorMsg("Gallery not found");
        return;
      }
      const data = (await res.json()) as {
        project: PublicGalleryProject;
        hasPinSession: boolean;
      };
      setProject(data.project);
      setPinVerified(data.hasPinSession);
      if (data.hasPinSession) setEntered(true);
    } catch {
      setErrorMsg("Failed to load gallery");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  const loadClips = useCallback(async () => {
    const res = await fetch(`/api/gallery/${encodeURIComponent(slug)}/clips`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      pinVerified: boolean;
      rundowns: RundownItem[];
      clips: GalleryClip[];
    };
    setPinVerified(data.pinVerified);
    setRundowns(data.rundowns);
    setClips(data.clips);
  }, [slug]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (entered) {
      loadClips();
    }
  }, [entered, pinVerified, loadClips]);

  const filteredClips = useMemo(() => {
    const byType = clips.filter((c) => c.clip_type === activeTab);
    if (activeTab === "edited" || selectedRundownId === "all") return byType;
    if (selectedRundownId === "uncategorized") {
      return byType.filter((c) => !c.rundown_id);
    }
    return byType.filter((c) => c.rundown_id === selectedRundownId);
  }, [clips, activeTab, selectedRundownId]);

  async function handleToggleFavorite(clipId: string) {
    const res = await fetch(
      `/api/gallery/${encodeURIComponent(slug)}/clips/${encodeURIComponent(clipId)}/favorite`,
      { method: "POST" }
    );
    if (res.status === 403) {
      setPinModalOpen(true);
      return;
    }
    if (res.ok) {
      const updated = (await res.json()) as { id: string; is_favorited: boolean };
      setClips((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, is_favorited: updated.is_favorited } : c))
      );
    }
  }

  async function handleDownloadSingle(clipId: string) {
    const res = await fetch(
      `/api/gallery/${encodeURIComponent(slug)}/clips/${encodeURIComponent(clipId)}/download`
    );
    if (res.status === 403) {
      setPinModalOpen(true);
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { downloadUrl: string };
      window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
    }
  }

  async function handleBatchZipDownload() {
    if (!pinVerified) {
      setPinModalOpen(true);
      return;
    }
    setDownloadingZip(true);
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(slug)}/download-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "raw" }),
      });
      if (res.status === 403) {
        setPinModalOpen(true);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { streamUrl: string };
        window.location.href = data.streamUrl;
      }
    } finally {
      setDownloadingZip(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#11100E] text-sm text-[#B8B0A4]">
        Loading gallery...
      </div>
    );
  }

  if (expired) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#11100E] px-6 text-center text-[#FAF8F5]">
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-semibold">
          Gallery Expired
        </h1>
        <p className="mt-2 max-w-sm text-sm text-[#A89F91]">
          The 30-day active delivery window for this wedding gallery has ended. Contact your Wedding
          Content Creator for archive retrieval.
        </p>
      </div>
    );
  }

  if (errorMsg || !project) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#11100E] px-6 text-sm text-[#F28B82]">
        {errorMsg || "Gallery unavailable"}
      </div>
    );
  }

  if (!entered) {
    return (
      <>
        <CoverScreen
          project={project}
          onEnterPin={() => setPinModalOpen(true)}
          onEnterGuest={() => setEntered(true)}
        />
        <PinModal
          slug={slug}
          open={pinModalOpen}
          onClose={() => setPinModalOpen(false)}
          onVerified={() => {
            setPinVerified(true);
            setPinModalOpen(false);
            setEntered(true);
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#0A0A0A] text-[#FAF8F5]">
      <header className="border-b border-white/10 bg-[#141311] px-4 py-2.5">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{project.couple_names}</p>
            <p className="truncate text-[11px] text-[#A89F91]">
              {pinVerified ? "Full Access" : "Guest Preview Mode"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!pinVerified && (
              <button
                type="button"
                onClick={() => setPinModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-white/20 px-3 text-xs font-medium text-[#FAF8F5]"
              >
                <Lock className="h-3.5 w-3.5" />
                Enter PIN
              </button>
            )}
            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleBatchZipDownload}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#FAF8F5] px-3 text-xs font-semibold text-[#11100E] active:scale-[0.97] disabled:opacity-60"
            >
              <Archive className="h-3.5 w-3.5" />
              {downloadingZip ? "Preparing..." : "Download All Raw Clips (ZIP)"}
            </button>
          </div>
        </div>

        <nav className="mx-auto mt-2.5 flex max-w-2xl items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("edited")}
            className={`min-h-[40px] flex-1 rounded-md px-3 text-xs font-semibold transition-colors ${
              activeTab === "edited"
                ? "bg-[#FAF8F5] text-[#11100E]"
                : "border border-white/15 bg-transparent text-[#B8B0A4]"
            }`}
          >
            Ready-to-Post
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("raw")}
            className={`min-h-[40px] flex-1 rounded-md px-3 text-xs font-semibold transition-colors ${
              activeTab === "raw"
                ? "bg-[#FAF8F5] text-[#11100E]"
                : "border border-white/15 bg-transparent text-[#B8B0A4]"
            }`}
          >
            Raw Moments
          </button>
        </nav>

        {activeTab === "raw" && (
          <div className="mx-auto mt-2 flex max-w-2xl gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedRundownId("all")}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium ${
                selectedRundownId === "all"
                  ? "bg-[#A67C52] text-white"
                  : "border border-white/15 text-[#B8B0A4]"
              }`}
            >
              All
            </button>
            {rundowns.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRundownId(r.id)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium ${
                  selectedRundownId === r.id
                    ? "bg-[#A67C52] text-white"
                    : "border border-white/15 text-[#B8B0A4]"
                }`}
              >
                {r.title}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedRundownId("uncategorized")}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium ${
                selectedRundownId === "uncategorized"
                  ? "bg-[#A67C52] text-white"
                  : "border border-white/15 text-[#B8B0A4]"
              }`}
            >
              BTS / Uncategorized
            </button>
          </div>
        )}
      </header>

      <VerticalSwipePlayer
        clips={filteredClips}
        pinVerified={pinVerified}
        onRequirePin={() => setPinModalOpen(true)}
        onToggleFavorite={handleToggleFavorite}
        onDownloadSingle={handleDownloadSingle}
        onOpenCaption={(c) => setCaptionText(c)}
      />

      <PinModal
        slug={slug}
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onVerified={() => {
          setPinVerified(true);
          setPinModalOpen(false);
        }}
      />

      <CaptionSheet
        open={captionText !== null}
        caption={captionText || ""}
        onClose={() => setCaptionText(null)}
      />
    </div>
  );
}
