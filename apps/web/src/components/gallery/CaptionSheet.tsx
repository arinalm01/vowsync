"use client";

import { useState } from "react";
import { Check, Copy, X } from "lucide-react";

interface CaptionSheetProps {
  open: boolean;
  caption: string;
  onClose: () => void;
}

export function CaptionSheet({ open, caption, onClose }: CaptionSheetProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  async function handleCopy() {
    await navigator.clipboard.writeText(caption);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-lg border border-white/15 bg-[#181614] p-5 text-[#FAF8F5] sm:rounded-lg">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-sm font-semibold">Caption & Vendor Tags</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close caption sheet"
            className="flex h-10 w-10 items-center justify-center rounded-md text-[#A89F91] hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <pre className="mt-4 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-md border border-white/10 bg-[#0F0E0D] p-3.5 font-sans text-sm leading-relaxed text-[#E7E2D9]">
          {caption || "No caption or vendor tags configured for this clip."}
        </pre>

        <button
          type="button"
          onClick={handleCopy}
          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#11100E] transition-transform active:scale-[0.97]"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied to Clipboard" : "Copy Caption & Vendor Tags"}
        </button>
      </div>
    </div>
  );
}
