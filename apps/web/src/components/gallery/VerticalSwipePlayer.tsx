"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import { Download, Heart, MessageSquareText, Volume2, VolumeX } from "lucide-react";
import { computePlayerWindow } from "@/lib/domain/player-window";

export interface GalleryClip {
  id: string;
  rundown_id: string | null;
  clip_type: "raw" | "edited";
  file_name: string;
  hls_playback_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  file_size_bytes: string;
  recorded_at: string | null;
  is_favorited: boolean;
  caption_text: string | null;
  formatted_caption: string;
  upload_status: string;
}

interface SlideVideoProps {
  clip: GalleryClip;
  active: boolean;
  prebuffer: boolean;
  muted: boolean;
}

function SlideVideo({ clip, active, prebuffer, muted }: SlideVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    const src = clip.hls_playback_url;
    if (!video || !src) return;

    const isHlsSource = src.includes(".m3u8");
    if (isHlsSource && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        maxBufferLength: active ? 15 : prebuffer ? 3 : 1,
        maxMaxBufferLength: active ? 30 : 6,
        autoStartLoad: active || prebuffer,
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hlsRef.current = hls;
      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    video.src = src;
    return () => {
      video.removeAttribute("src");
      video.load();
    };
  }, [clip.hls_playback_url, active, prebuffer]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (active) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [active, muted]);

  return (
    <video
      ref={videoRef}
      playsInline
      loop
      muted={muted}
      preload={active || prebuffer ? "auto" : "metadata"}
      poster={clip.thumbnail_url || undefined}
      onClick={(e) => {
        const v = e.currentTarget;
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      }}
      className="h-full w-full bg-black object-contain"
    />
  );
}

interface VerticalSwipePlayerProps {
  clips: GalleryClip[];
  pinVerified: boolean;
  onRequirePin: () => void;
  onToggleFavorite: (clipId: string) => void;
  onDownloadSingle: (clipId: string) => void;
  onOpenCaption: (caption: string) => void;
}

export function VerticalSwipePlayer({
  clips,
  pinVerified,
  onRequirePin,
  onToggleFavorite,
  onDownloadSingle,
  onOpenCaption,
}: VerticalSwipePlayerProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    if (containerRef.current) containerRef.current.scrollTop = 0;
  }, [clips.length]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.index || "0");
            setActiveIndex(idx);
          }
        }
      },
      { root, threshold: [0.6] }
    );

    const nodes = root.querySelectorAll("[data-clip-slide]");
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [clips]);

  const windowPlan = useMemo(
    () => computePlayerWindow(activeIndex, clips.length),
    [activeIndex, clips.length]
  );

  // Prefetch N+2 manifest cleanly in background when HLS URL
  useEffect(() => {
    if (windowPlan.manifestPrefetchIndex === null) return;
    const nextClip = clips[windowPlan.manifestPrefetchIndex];
    if (nextClip?.hls_playback_url?.includes(".m3u8")) {
      fetch(nextClip.hls_playback_url, { method: "GET" }).catch(() => {});
    }
  }, [windowPlan.manifestPrefetchIndex, clips]);

  if (clips.length === 0) {
    return (
      <div className="flex h-[calc(100dvh-112px)] items-center justify-center bg-[#0A0A0A] px-6 text-center text-sm text-[#A89F91]">
        No clips in this category yet.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-[calc(100dvh-112px)] w-full snap-y snap-mandatory overflow-y-scroll bg-[#0A0A0A]"
    >
      {clips.map((clip, idx) => {
        const shouldMount = windowPlan.mountedIndices.includes(idx);
        const isActive = idx === activeIndex;
        const isPrebuffer = idx === windowPlan.prebufferIndex;

        return (
          <section
            key={clip.id}
            data-clip-slide
            data-index={idx}
            className="relative flex h-[calc(100dvh-112px)] w-full snap-start items-center justify-center overflow-hidden bg-black"
          >
            {shouldMount && clip.hls_playback_url ? (
              <SlideVideo clip={clip} active={isActive} prebuffer={isPrebuffer} muted={muted} />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#121110] text-xs text-[#8E867B]">
                {clip.upload_status === "processing" ? "Transcoding HLS..." : clip.file_name}
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-4 pt-16 text-white">
              <div className="flex items-end justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{clip.file_name}</p>
                  <p className="mt-0.5 text-xs text-white/75 tabular-nums">
                    {(Number(clip.file_size_bytes) / (1024 * 1024)).toFixed(1)} MB ·{" "}
                    {idx + 1} / {clips.length}
                  </p>
                  {clip.clip_type === "edited" && (
                    <button
                      type="button"
                      onClick={() => onOpenCaption(clip.formatted_caption)}
                      className="pointer-events-auto mt-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-white/25 bg-black/60 px-3 py-1.5 text-xs font-medium text-white active:scale-[0.97]"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                      Copy Caption & Vendor Tags
                    </button>
                  )}
                </div>

                <div className="pointer-events-auto flex flex-col items-center gap-3">
                  <button
                    type="button"
                    aria-label={muted ? "Unmute video" : "Mute video"}
                    onClick={() => setMuted((m) => !m)}
                    className="flex h-11 w-11 items-center justify-center rounded-md border border-white/20 bg-black/65 text-white active:scale-[0.97]"
                  >
                    {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                  </button>

                  <button
                    type="button"
                    aria-label="Favorite clip"
                    onClick={() => (pinVerified ? onToggleFavorite(clip.id) : onRequirePin())}
                    className="flex h-11 w-11 items-center justify-center rounded-md border border-white/20 bg-black/65 text-white active:scale-[0.97]"
                  >
                    <Heart
                      className={`h-5 w-5 ${
                        clip.is_favorited ? "fill-[#E05260] text-[#E05260]" : "text-white"
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    aria-label="Download clip"
                    onClick={() => (pinVerified ? onDownloadSingle(clip.id) : onRequirePin())}
                    className="flex h-11 w-11 items-center justify-center rounded-md border border-white/20 bg-black/65 text-white active:scale-[0.97]"
                  >
                    <Download className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
