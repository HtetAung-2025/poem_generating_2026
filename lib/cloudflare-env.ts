export const env = process.env as unknown as {
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  STUDENT_ADMIN_PASSWORD?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  AGNES_API_KEY?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  REMOTION_WORKER_SECRET?: string;
  DB?: D1Database;
  BUCKET?: R2Bucket;
};
