"use client";

import { useState } from "react";
import { UploadCloud } from "lucide-react";

interface UploadItemStatus {
  name: string;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

export function MultipartDropzone({
  projectId,
  onUploaded,
}: {
  projectId: string;
  onUploaded: () => void;
}) {
  const [clipType, setClipType] = useState<"raw" | "edited">("raw");
  const [captionText, setCaptionText] = useState("");
  const [items, setItems] = useState<UploadItemStatus[]>([]);

  async function uploadPartWithRetry(url: string, chunk: Blob): Promise<string> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { method: "PUT", body: chunk });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const etag = res.headers.get("etag") || res.headers.get("ETag");
        if (!etag) throw new Error("Missing ETag from storage response");
        return etag;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }

  async function uploadSingleFile(file: File, index: number) {
    const updateItem = (patch: Partial<UploadItemStatus>) =>
      setItems((prev) => prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));

    let uploadId = "";
    let objectKey = "";

    try {
      const recordedAt = new Date(file.lastModified).toISOString();
      const initRes = await fetch("/api/uploads/multipart/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          fileName: file.name,
          contentType: file.type || "video/mp4",
          fileSize: file.size,
          clipType,
          recordedAt,
        }),
      });
      if (!initRes.ok) {
        const d = (await initRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Init failed");
      }

      const initData = (await initRes.json()) as {
        uploadId: string;
        objectKey: string;
        partSizeBytes: number;
        matchedRundownId: string | null;
        parts: Array<{ partNumber: number; presignedUrl: string }>;
      };

      uploadId = initData.uploadId;
      objectKey = initData.objectKey;

      const completedParts: Array<{ partNumber: number; etag: string }> = [];
      for (let i = 0; i < initData.parts.length; i++) {
        const part = initData.parts[i];
        const start = (part.partNumber - 1) * initData.partSizeBytes;
        const end = Math.min(file.size, start + initData.partSizeBytes);
        const chunk = file.slice(start, end);

        const etag = await uploadPartWithRetry(part.presignedUrl, chunk);
        completedParts.push({ partNumber: part.partNumber, etag });
        updateItem({ progress: Math.round(((i + 1) / initData.parts.length) * 90) });
      }

      const completeRes = await fetch("/api/uploads/multipart/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          uploadId,
          objectKey,
          parts: completedParts,
          fileName: file.name,
          fileSize: file.size,
          clipType,
          rundownId: initData.matchedRundownId,
          recordedAt,
          captionText: clipType === "edited" ? captionText : null,
        }),
      });
      if (!completeRes.ok) {
        throw new Error("Complete failed");
      }

      updateItem({ progress: 100, status: "done" });
      onUploaded();
    } catch (err) {
      if (uploadId && objectKey) {
        fetch("/api/uploads/multipart/abort", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, uploadId, objectKey }),
        }).catch(() => {});
      }
      updateItem({
        status: "error",
        error: err instanceof Error ? err.message : "Upload failed",
      });
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const baseOffset = items.length;
    setItems((prev) => [
      ...prev,
      ...list.map((f) => ({ name: f.name, progress: 0, status: "uploading" as const })),
    ]);
    list.forEach((file, i) => {
      void uploadSingleFile(file, baseOffset + i);
    });
  }

  return (
    <section className="rounded-lg border border-[#E5DFD6] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">5 MB Chunked Multipart Uploader</h2>
          <p className="mt-0.5 text-xs text-[#5C574F]">
            Direct-to-storage upload resilient to unstable venue Wi-Fi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setClipType("raw")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              clipType === "raw"
                ? "bg-[#171614] text-white"
                : "border border-[#D4CCC0] text-[#5C574F]"
            }`}
          >
            Raw Moment
          </button>
          <button
            type="button"
            onClick={() => setClipType("edited")}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              clipType === "edited"
                ? "bg-[#171614] text-white"
                : "border border-[#D4CCC0] text-[#5C574F]"
            }`}
          >
            Ready-to-Post (Edited)
          </button>
        </div>
      </div>

      {clipType === "edited" && (
        <textarea
          rows={2}
          value={captionText}
          onChange={(e) => setCaptionText(e.target.value)}
          placeholder="Optional Reel/TikTok caption (vendor tags auto-append)..."
          className="mt-3 w-full rounded-md border border-[#D4CCC0] p-2.5 text-sm"
        />
      )}

      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFiles(e.dataTransfer.files);
        }}
        className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#D4CCC0] bg-[#FAF8F5] px-4 py-8 text-center hover:border-[#8C643B]"
      >
        <UploadCloud className="h-7 w-7 text-[#8C643B]" />
        <p className="mt-2 text-sm font-medium">Drop MP4 / MOV clips here or click to select</p>
        <p className="mt-0.5 text-xs text-[#6B645B]">
          Files are chunked in 5 MB segments with automatic rundown matching
        </p>
        <input
          type="file"
          multiple
          accept="video/*"
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
      </label>

      {items.length > 0 && (
        <ul className="mt-4 space-y-2">
          {items.map((it, idx) => (
            <li key={`${it.name}-${idx}`} className="rounded-md border border-[#EFECE6] p-3">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="truncate">{it.name}</span>
                <span className="tabular-nums">
                  {it.status === "error" ? it.error : `${it.progress}%`}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                <div
                  className={`h-full transition-all ${
                    it.status === "error" ? "bg-[#B3261E]" : "bg-[#171614]"
                  }`}
                  style={{ width: `${it.progress}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
