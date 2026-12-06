import Link from "next/link";
import { ArrowRight, Clock, Film, ShieldCheck, Smartphone } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#FAF8F5] text-[#171614]">
      <header className="border-b border-[#E5DFD6] bg-[#FAF8F5]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">
            VowSync
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-md border border-[#D4CCC0] px-4 py-2 text-sm font-medium text-[#171614] transition-colors hover:bg-[#EFECE6]"
            >
              Creator Login
            </Link>
            <Link
              href="/dashboard"
              className="rounded-md bg-[#171614] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-transform active:scale-[0.97]"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8C643B]">
          Wedding Content Creator Platform
        </p>
        <h1 className="mt-4 max-w-2xl font-[family-name:var(--font-display)] text-5xl font-semibold leading-[1.08] tracking-tight text-balance">
          H+1 express vertical wedding galleries with zero quality loss.
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-[#524E48]">
          Deliver edited Reels alongside hundreds of unedited raw moments grouped by event rundown.
          Original 4K/60fps files stream directly as a single ZIP without server compression.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#171614] px-6 py-3 text-sm font-semibold text-[#FAF8F5] transition-transform active:scale-[0.97]"
          >
            Open Creator Workspace
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Clock,
              title: "24h Express SLA",
              desc: "Live H+1 countdown per wedding project with automatic 30-day gallery expiry.",
            },
            {
              icon: Smartphone,
              title: "9:16 Swipe Feed",
              desc: "Mobile-first vertical player with N+1 pre-buffering for instant clip transitions.",
            },
            {
              icon: Film,
              title: "Rundown Sync",
              desc: "5 MB multipart uploads auto-grouped into Morning Prep, Akad, and Reception.",
            },
            {
              icon: ShieldCheck,
              title: "PIN & Go ZIP Stream",
              desc: "Guest watch-only mode plus PIN-unlocked zero-temp-disk Go ZIP batch downloads.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-lg border border-[#E5DFD6] bg-white p-5"
            >
              <item.icon className="h-5 w-5 text-[#8C643B]" />
              <h2 className="mt-3 text-base font-semibold">{item.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5C574F]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
