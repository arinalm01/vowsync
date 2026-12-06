import { describe, it, expect } from "vitest";
import { hashSecret, verifySecret } from "@/lib/auth/crypto";
import { signDownloadJwt, verifyDownloadJwt } from "@/lib/auth/session";

describe("crypto & jwt", () => {
  it("hashes and verifies PINs with scrypt", async () => {
    const hash = await hashSecret("2412");
    expect(hash).not.toBe("2412");
    expect(await verifySecret("2412", hash)).toBe(true);
    expect(await verifySecret("0000", hash)).toBe(false);
  });

  it("signs and verifies short-lived download JWT for Go worker", async () => {
    const secret = "b".repeat(32);
    const token = await signDownloadJwt(
      { projectId: "proj-1", slug: "andi-sinta", scope: "raw" },
      secret
    );
    const claims = await verifyDownloadJwt(token, secret);
    expect(claims.projectId).toBe("proj-1");
    expect(claims.scope).toBe("raw");
  });
});
