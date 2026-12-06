import { describe, it, expect } from "vitest";
import { parseEnv } from "@/lib/config/env";

describe("parseEnv", () => {
  it("parses valid local mode env", () => {
    const env = parseEnv({
      VOWSYNC_MODE: "local",
      DATABASE_URL: "postgres://u:p@localhost:5432/vowsync",
      S3_ENDPOINT: "http://localhost:9000",
      S3_BUCKET: "vowsync-media",
      S3_ACCESS_KEY_ID: "minioadmin",
      S3_SECRET_ACCESS_KEY: "minioadmin123",
      AUTH_JWT_SECRET: "a".repeat(32),
      ZIP_JWT_SECRET: "b".repeat(32),
    });
    expect(env.mode).toBe("local");
    expect(env.s3ForcePathStyle).toBe(true);
  });

  it("throws when cloud mode lacks Cloudflare Stream credentials", () => {
    expect(() =>
      parseEnv({
        VOWSYNC_MODE: "cloud",
        DATABASE_URL: "postgres://u:p@db.supabase.co:5432/postgres",
        S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
        S3_BUCKET: "vowsync-media",
        S3_ACCESS_KEY_ID: "key",
        S3_SECRET_ACCESS_KEY: "secret",
        AUTH_JWT_SECRET: "a".repeat(32),
        ZIP_JWT_SECRET: "b".repeat(32),
      })
    ).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
  });
});
