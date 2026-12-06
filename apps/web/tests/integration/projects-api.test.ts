import { describe, it, expect, beforeAll } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as projectsGet, POST as projectsPost } from "@/app/api/projects/route";
import { POST as rundownsPost } from "@/app/api/projects/[id]/rundowns/route";
import { POST as vendorsPost } from "@/app/api/projects/[id]/vendors/route";
import { getPool } from "@/lib/db";

function extractCookieHeader(res: Response): string {
  const raw = res.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

describe("WCC auth, projects, rundowns, and vendors API integration", () => {
  beforeAll(async () => {
    await getPool().query("DELETE FROM users WHERE email LIKE 'int-proj-%@vowsync.test'");
  });

  it("enforces credit deduction, reserved slugs, and rundown/vendor creation", async () => {
    const email = `int-proj-${Date.now()}@vowsync.test`;

    const regRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: "password123",
          brandName: "Int Studio",
          subscriptionTier: "pay_per_event",
        }),
      })
    );
    expect(regRes.status).toBe(201);

    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "password123" }),
      })
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractCookieHeader(loginRes);

    // Reserved slug rejected
    const reservedRes = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          coupleNames: "Test",
          eventDate: "2026-12-10",
          slug: "dashboard",
          clientPin: "2412",
        }),
      })
    );
    expect(reservedRes.status).toBe(400);

    // Project 1 consumes 1 credit (2 -> 1)
    const p1Res = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          coupleNames: "Andi & Sinta",
          eventDate: "2026-12-10",
          slug: `andi-sinta-${Date.now()}`,
          clientPin: "2412",
        }),
      })
    );
    expect(p1Res.status).toBe(201);
    const p1Body = (await p1Res.json()) as { project: { id: string; client_pin_hash?: string } };
    expect(p1Body.project.client_pin_hash).toBeUndefined();

    // Rundown & Vendor
    const rRes = await rundownsPost(
      new Request(`http://localhost:3000/api/projects/${p1Body.project.id}/rundowns`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          title: "Morning Prep",
          startTime: "06:00",
          endTime: "09:00",
          sortOrder: 1,
        }),
      }),
      { params: Promise.resolve({ id: p1Body.project.id }) }
    );
    expect(rRes.status).toBe(201);

    const vRes = await vendorsPost(
      new Request(`http://localhost:3000/api/projects/${p1Body.project.id}/vendors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          role: "MUA",
          vendorName: "Rani",
          instagramHandle: "@mua_rani",
        }),
      }),
      { params: Promise.resolve({ id: p1Body.project.id }) }
    );
    expect(vRes.status).toBe(201);

    // Project 2 consumes last credit (1 -> 0)
    const p2Res = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          coupleNames: "Budi & Ani",
          eventDate: "2026-12-11",
          slug: `budi-ani-${Date.now()}`,
          clientPin: "1234",
        }),
      })
    );
    expect(p2Res.status).toBe(201);

    // Project 3 fails with 402 Insufficient event credits
    const p3Res = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          coupleNames: "Cici & Dedi",
          eventDate: "2026-12-12",
          slug: `cici-dedi-${Date.now()}`,
          clientPin: "5678",
        }),
      })
    );
    expect(p3Res.status).toBe(402);

    const listRes = await projectsGet(
      new Request("http://localhost:3000/api/projects", { headers: { cookie } })
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { projects: unknown[] };
    expect(listBody.projects.length).toBe(2);
  });
});
