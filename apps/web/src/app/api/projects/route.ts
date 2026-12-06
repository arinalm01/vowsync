import { NextResponse } from "next/server";
import { getPool, withTransaction } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";
import { hashSecret } from "@/lib/auth/crypto";
import {
  computeDefaultSlaDeadline,
  isReservedSlug,
  isValidPin,
  normalizeSlug,
} from "@/lib/domain/project-rules";

export async function GET(req: Request) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const resDb = await getPool().query(
    `SELECT id, user_id, couple_names, event_date, timezone, slug,
            guest_mode_enabled, sla_deadline, expires_at, total_size_bytes,
            status, created_at
     FROM projects
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [auth.session.userId]
  );

  return NextResponse.json({ projects: resDb.rows });
}

export async function POST(req: Request) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      coupleNames?: string;
      eventDate?: string;
      timezone?: string;
      slug?: string;
      clientPin?: string;
      guestModeEnabled?: boolean;
      slaDeadline?: string;
    };

    const coupleNames = body.coupleNames?.trim();
    const eventDate = body.eventDate?.trim();
    const timezone = body.timezone?.trim() || "Asia/Jakarta";
    const slug = normalizeSlug(body.slug || coupleNames || "");
    const clientPin = body.clientPin?.trim() || "";
    const guestModeEnabled = body.guestModeEnabled ?? true;

    if (!coupleNames || !eventDate) {
      return NextResponse.json({ error: "coupleNames and eventDate are required" }, { status: 400 });
    }
    if (!slug || isReservedSlug(slug)) {
      return NextResponse.json({ error: "Invalid or reserved project slug" }, { status: 400 });
    }
    if (!isValidPin(clientPin)) {
      return NextResponse.json({ error: "clientPin must be 4-6 digits" }, { status: 400 });
    }

    const slaDeadline = body.slaDeadline
      ? new Date(body.slaDeadline)
      : computeDefaultSlaDeadline(eventDate, timezone);

    const pinHash = await hashSecret(clientPin);

    const result = await withTransaction(async (client) => {
      const userRes = await client.query<{
        id: string;
        subscription_tier: string;
        credits_remaining: number;
      }>("SELECT id, subscription_tier, credits_remaining FROM users WHERE id = $1 FOR UPDATE", [
        auth.session.userId,
      ]);

      const user = userRes.rows[0];
      if (!user) return { status: 404 as const, error: "User not found" };

      if (user.subscription_tier === "pay_per_event") {
        if (user.credits_remaining <= 0) {
          return { status: 402 as const, error: "Insufficient event credits" };
        }
        await client.query(
          "UPDATE users SET credits_remaining = credits_remaining - 1 WHERE id = $1",
          [user.id]
        );
      } else if (user.subscription_tier === "free") {
        const activeCount = await client.query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM projects WHERE user_id = $1 AND status <> 'expired' AND expires_at > NOW()",
          [user.id]
        );
        if (Number.parseInt(activeCount.rows[0]?.cnt || "0", 10) >= 1) {
          return { status: 402 as const, error: "Free tier limited to 1 active project" };
        }
      }

      const existingSlug = await client.query("SELECT id FROM projects WHERE slug = $1", [slug]);
      if (existingSlug.rowCount && existingSlug.rowCount > 0) {
        return { status: 409 as const, error: "Slug already exists" };
      }

      const inserted = await client.query(
        `INSERT INTO projects (
          user_id, couple_names, event_date, timezone, slug,
          client_pin_hash, guest_mode_enabled, sla_deadline
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, user_id, couple_names, event_date, timezone, slug,
                  guest_mode_enabled, sla_deadline, expires_at, total_size_bytes,
                  status, created_at`,
        [
          user.id,
          coupleNames,
          eventDate,
          timezone,
          slug,
          pinHash,
          guestModeEnabled,
          slaDeadline.toISOString(),
        ]
      );

      return { status: 201 as const, project: inserted.rows[0] };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ project: result.project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 500 }
    );
  }
}
