export type VowSyncMode = "local" | "cloud";

export interface AppEnv {
  mode: VowSyncMode;
  databaseUrl: string;
  s3Endpoint: string;
  s3Region: string;
  s3Bucket: string;
  s3AccessKeyId: string;
  s3SecretAccessKey: string;
  s3ForcePathStyle: boolean;
  cloudflareAccountId: string;
  cloudflareStreamApiToken: string;
  cloudflareStreamWebhookSecret: string;
  authJwtSecret: string;
  zipJwtSecret: string;
  zipWorkerUrl: string;
  appUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
}

function requireVar(raw: Record<string, string | undefined>, key: string): string {
  const val = raw[key]?.trim();
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
}

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const mode = (raw.VOWSYNC_MODE?.trim() || "local") as VowSyncMode;
  if (mode !== "local" && mode !== "cloud") {
    throw new Error(`Invalid VOWSYNC_MODE: ${mode}`);
  }

  const env: AppEnv = {
    mode,
    databaseUrl: requireVar(raw, "DATABASE_URL"),
    s3Endpoint: requireVar(raw, "S3_ENDPOINT"),
    s3Region: raw.S3_REGION?.trim() || "auto",
    s3Bucket: requireVar(raw, "S3_BUCKET"),
    s3AccessKeyId: requireVar(raw, "S3_ACCESS_KEY_ID"),
    s3SecretAccessKey: requireVar(raw, "S3_SECRET_ACCESS_KEY"),
    s3ForcePathStyle: raw.S3_FORCE_PATH_STYLE ? raw.S3_FORCE_PATH_STYLE === "true" : mode === "local",
    cloudflareAccountId: raw.CLOUDFLARE_ACCOUNT_ID?.trim() || "",
    cloudflareStreamApiToken: raw.CLOUDFLARE_STREAM_API_TOKEN?.trim() || "",
    cloudflareStreamWebhookSecret: raw.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim() || "",
    authJwtSecret: requireVar(raw, "AUTH_JWT_SECRET"),
    zipJwtSecret: requireVar(raw, "ZIP_JWT_SECRET"),
    zipWorkerUrl: raw.NEXT_PUBLIC_ZIP_WORKER_URL?.trim() || "http://localhost:8080",
    appUrl: raw.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
    supabaseUrl: raw.NEXT_PUBLIC_SUPABASE_URL?.trim() || "",
    supabaseAnonKey: raw.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "",
    supabaseServiceRoleKey: raw.SUPABASE_SERVICE_ROLE_KEY?.trim() || "",
  };

  if (mode === "cloud") {
    if (!env.cloudflareAccountId) throw new Error("Missing required environment variable: CLOUDFLARE_ACCOUNT_ID");
    if (!env.cloudflareStreamApiToken) throw new Error("Missing required environment variable: CLOUDFLARE_STREAM_API_TOKEN");
    if (!env.cloudflareStreamWebhookSecret) throw new Error("Missing required environment variable: CLOUDFLARE_STREAM_WEBHOOK_SECRET");
  }

  return env;
}

let cachedEnv: AppEnv | null = null;
export function getEnv(): AppEnv {
  if (!cachedEnv) cachedEnv = parseEnv(process.env);
  return cachedEnv;
}
