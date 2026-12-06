"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, LogOut } from "lucide-react";
import { CreateProjectForm } from "@/components/dashboard/CreateProjectForm";
import { SlaCountdown } from "@/components/dashboard/SlaCountdown";

interface UserInfo {
  id: string;
  email: string;
  brand_name: string;
  subscription_tier: string;
  credits_remaining: number;
}

interface ProjectRow {
  id: string;
  couple_names: string;
  event_date: string;
  slug: string;
  sla_deadline: string;
  expires_at: string;
  total_size_bytes: string;
  status: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (meRes.status === 401) {
      router.replace("/login");
      return;
    }
    if (meRes.ok) {
      const meData = (await meRes.json()) as { user: UserInfo };
      setUser(meData.user);
    }

    const projRes = await fetch("/api/projects");
    if (projRes.ok) {
      const projData = (await projRes.json()) as { projects: ProjectRow[] };
      setProjects(projData.projects);
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] text-sm text-[#5C574F]">
        Loading creator workspace...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF8F5] text-[#171614]">
      <header className="border-b border-[#E5DFD6] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <span className="font-[family-name:var(--font-display)] text-2xl font-semibold">
              VowSync
            </span>
            {user && (
              <span className="ml-3 text-xs text-[#6B645B]">
                {user.brand_name} · Credits:{" "}
                <strong className="tabular-nums text-[#171614]">{user.credits_remaining}</strong>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D4CCC0] px-3 py-1.5 text-xs font-medium text-[#3E3A35] hover:bg-[#FAF8F5]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <CreateProjectForm onCreated={load} />

        <section>
          <h2 className="text-base font-semibold">Wedding Projects</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {projects.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-lg border border-[#E5DFD6] bg-white p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold">{p.couple_names}</h3>
                    <SlaCountdown deadlineIso={p.sla_deadline} />
                  </div>
                  <p className="mt-1 text-xs text-[#6B645B] tabular-nums">
                    /{p.slug} · {(Number(p.total_size_bytes) / (1024 * 1024)).toFixed(2)} MB ·
                    Status: {p.status}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-3">
                  <Link
                    href={`/dashboard/projects/${p.id}`}
                    className="inline-flex min-h-[40px] items-center rounded-md bg-[#171614] px-4 text-xs font-semibold text-white"
                  >
                    Manage & Upload
                  </Link>
                  <Link
                    href={`/${p.slug}`}
                    target="_blank"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#D4CCC0] px-3 text-xs font-medium text-[#3E3A35]"
                  >
                    Open Gallery
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
            {projects.length === 0 && (
              <p className="text-sm text-[#6B645B]">
                No wedding projects yet. Create your first event above.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
