"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, ExternalLink } from "lucide-react";
import { RundownManager, type RundownRow } from "@/components/dashboard/RundownManager";
import { VendorManager, type VendorRow } from "@/components/dashboard/VendorManager";
import { MultipartDropzone } from "@/components/dashboard/MultipartDropzone";
import { SlaCountdown } from "@/components/dashboard/SlaCountdown";

interface ProjectDetail {
  id: string;
  couple_names: string;
  event_date: string;
  timezone: string;
  slug: string;
  sla_deadline: string;
  expires_at: string;
  total_size_bytes: string;
  status: string;
}

interface ClipRow {
  id: string;
  file_name: string;
  clip_type: string;
  file_size_bytes: string;
  upload_status: string;
  is_favorited: boolean;
}

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [rundowns, setRundowns] = useState<RundownRow[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [clips, setClips] = useState<ClipRow[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (res.status === 401) {
      router.replace("/login");
      return;
    }
    if (!res.ok) return;
    const data = (await res.json()) as {
      project: ProjectDetail;
      rundowns: RundownRow[];
      vendors: VendorRow[];
      clips: ClipRow[];
    };
    setProject(data.project);
    setRundowns(data.rundowns);
    setVendors(data.vendors);
    setClips(data.clips);
  }, [projectId, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function copyGalleryLink() {
    if (!project) return;
    const url = `${window.location.origin}/${project.slug}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  if (!project) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-sm text-[#5C574F]">
        Loading project...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF8F5] text-[#171614]">
      <header className="border-b border-[#E5DFD6] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#D4CCC0] text-[#3E3A35] hover:bg-[#FAF8F5]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="text-lg font-semibold">{project.couple_names}</h1>
              <p className="text-xs text-[#6B645B] tabular-nums">
                /{project.slug} · {project.timezone} ·{" "}
                {(Number(project.total_size_bytes) / (1024 * 1024)).toFixed(2)} MB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SlaCountdown deadlineIso={project.sla_deadline} />
            <button
              type="button"
              onClick={copyGalleryLink}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D4CCC0] px-3 text-xs font-medium"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? "Link Copied" : "Copy Client Link"}
            </button>
            <Link
              href={`/${project.slug}`}
              target="_blank"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#171614] px-3 text-xs font-semibold text-white"
            >
              Preview Gallery
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <MultipartDropzone projectId={project.id} onUploaded={load} />
        <div className="grid gap-6 lg:grid-cols-2">
          <RundownManager projectId={project.id} rundowns={rundowns} onChange={load} />
          <VendorManager projectId={project.id} vendors={vendors} onChange={load} />
        </div>

        <section className="rounded-lg border border-[#E5DFD6] bg-white p-5">
          <h2 className="text-base font-semibold">Uploaded Clips ({clips.length})</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EFECE6] text-xs uppercase text-[#6B645B]">
                <tr>
                  <th className="py-2 pr-4">File</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Size</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Favorite</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {clips.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-medium">{c.file_name}</td>
                    <td className="py-2.5 pr-4 uppercase text-xs">{c.clip_type}</td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {(Number(c.file_size_bytes) / (1024 * 1024)).toFixed(2)} MB
                    </td>
                    <td className="py-2.5 pr-4 text-xs">{c.upload_status}</td>
                    <td className="py-2.5 text-xs">{c.is_favorited ? "Yes" : "—"}</td>
                  </tr>
                ))}
                {clips.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-xs text-[#7D756A]">
                      No clips uploaded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
