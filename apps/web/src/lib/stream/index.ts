import { getEnv, type AppEnv } from "@/lib/config/env";
import { createStorageProvider } from "@/lib/storage/s3-provider";
import { CloudflareStreamProvider } from "@/lib/stream/cloudflare-stream";
import { LocalStreamProvider } from "@/lib/stream/local-stream";
import type { StreamProvider } from "@/lib/stream/types";

export function createStreamProvider(env: AppEnv = getEnv()): StreamProvider {
  if (env.mode === "cloud") {
    return new CloudflareStreamProvider(env, createStorageProvider(env));
  }
  return new LocalStreamProvider();
}
