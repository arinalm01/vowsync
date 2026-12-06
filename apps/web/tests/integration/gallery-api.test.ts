import { describe, it, expect, beforeAll } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as projectsPost } from "@/app/api/projects/route";
import { POST as vendorsPost } from "@/app/api/projects/[id]/vendors/route";
import { GET as galleryMetaGet } from "@/app/api/gallery/[slug]/route";
import { POST as verifyPinPost } from "@/app/api/gallery/[slug]/verify-pin/route";
import { GET as galleryClipsGet } from "@/app/api/gallery/[slug]/clips/route";
import { POST as toggleFavoritePost } from "@/app/api/gallery/[slug]/clips/[clipId]/favorite/route";
import { GET as singleDownloadGet } from "@/app/api/gallery/[slug]/clips/[clipId]/download/route";
import { POST as downloadTokenPost } from "@/app/api/gallery/[slug]/download-token/route";
import { getPool } from "@/lib/db";

function extractCookieHeader(res: Response): string {
  return (res.headers.get("set-cookie") || "").split(";")[0];
}

describe("Client Gallery PIN gate, guest watch-only, favorite, download, and expiry integration", () => {
  beforeAll(async () => {
    await getPool().query("DELETE FROM users WHERE email LIKE 'int-gal-%@vowsync.test'");
  });

  it("enforces Guest Mode read-only vs PIN unlock and expiry 410", async () => {
    const email = `int-gal-${Date.now()}@vowsync.test`;
    const slug = `gal-test-${Date.now()}`;

    const regRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: "password123",
          brandName: "Gallery Studio",
          subscriptionTier: "pro",
        }),
      })
    );
    const wccCookie = extractCookieHeader(regRes);

    const pRes = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: wccCookie },
        body: JSON.stringify({
          coupleNames: "Eka & Maya",
          eventDate: "2026-12-10",
          slug,
          clientPin: "4321",
          guestModeEnabled: true,
        }),
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    await vendorsPost(
      new Request(`http://localhost:3000/api/projects/${project.id}/vendors`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: wccCookie },
        body: JSON.stringify({
          role: "MUA",
          vendorName: "Lina",
          instagramHandle: "@lina_mua",
        }),
      }),
      { params: Promise.resolve({ id: project.id }) }
    );

    const clipInsert = await getPool().query<{ id: string }>(
      `INSERT INTO media_clips (project_id, clip_type, file_name, r2_object_key, hls_playback_url, file_size_bytes, caption_text)
       VALUES ($1, 'edited', 'reel.mp4', 'projects/x/edited/reel.mp4', '/api/media/x/stream', 1024, 'Best day')
       RETURNING id`,
      [project.id]
    );
    const clipId = clipInsert.rows[0].id;

    // Guest metadata + clips allowed
    const metaRes = await galleryMetaGet(
      new Request(`http://localhost:3000/api/gallery/${slug}`),
      { params: Promise.resolve({ slug }) }
    );
    expect(metaRes.status).toBe(200);

    const clipsRes = await galleryClipsGet(
      new Request(`http://localhost:3000/api/gallery/${slug}/clips`),
      { params: Promise.resolve({ slug }) }
    );
    expect(clipsRes.status).toBe(200);
    const clipsJson = (await clipsRes.json()) as {
      pinVerified: boolean;
      clips: Array<{ formatted_caption: string }>;
    };
    expect(clipsJson.pinVerified).toBe(false);
    expect(clipsJson.clips[0].formatted_caption).toContain("@lina_mua");

    // Guest blocked on favorite, single download, download token
    expect(
      (
        await toggleFavoritePost(
          new Request(`http://localhost:3000/api/gallery/${slug}/clips/${clipId}/favorite`, {
            method: "POST",
          }),
          { params: Promise.resolve({ slug, clipId }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await singleDownloadGet(
          new Request(`http://localhost:3000/api/gallery/${slug}/clips/${clipId}/download`),
          { params: Promise.resolve({ slug, clipId }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await downloadTokenPost(
          new Request(`http://localhost:3000/api/gallery/${slug}/download-token`, { method: "POST" }),
          { params: Promise.resolve({ slug }) }
        )
      ).status
    ).toBe(403);

    // Wrong PIN -> 401
    expect(
      (
        await verifyPinPost(
          new Request(`http://localhost:3000/api/gallery/${slug}/verify-pin`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin: "0000" }),
          }),
          { params: Promise.resolve({ slug }) }
        )
      ).status
    ).toBe(401);

    // Correct PIN unlocks actions
    const pinOkRes = await verifyPinPost(
      new Request(`http://localhost:3000/api/gallery/${slug}/verify-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "4321" }),
      }),
      { params: Promise.resolve({ slug }) }
    );
    expect(pinOkRes.status).toBe(200);
    const galCookie = extractCookieHeader(pinOkRes);

    const favRes = await toggleFavoritePost(
      new Request(`http://localhost:3000/api/gallery/${slug}/clips/${clipId}/favorite`, {
        method: "POST",
        headers: { cookie: galCookie },
      }),
      { params: Promise.resolve({ slug, clipId }) }
    );
    expect(favRes.status).toBe(200);
    expect(((await favRes.json()) as { is_favorited: boolean }).is_favorited).toBe(true);

    const dlRes = await singleDownloadGet(
      new Request(`http://localhost:3000/api/gallery/${slug}/clips/${clipId}/download`, {
        headers: { cookie: galCookie },
      }),
      { params: Promise.resolve({ slug, clipId }) }
    );
    expect(dlRes.status).toBe(200);

    const tokRes = await downloadTokenPost(
      new Request(`http://localhost:3000/api/gallery/${slug}/download-token`, {
        method: "POST",
        headers: { cookie: galCookie },
      }),
      { params: Promise.resolve({ slug }) }
    );
    expect(tokRes.status).toBe(200);

    // Expiry enforcement -> 410
    await getPool().query("UPDATE projects SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1", [
      project.id,
    ]);
    const expiredRes = await galleryMetaGet(
      new Request(`http://localhost:3000/api/gallery/${slug}`),
      { params: Promise.resolve({ slug }) }
    );
    expect(expiredRes.status).toBe(410);
  });
});
