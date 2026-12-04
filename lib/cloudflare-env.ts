export const env = process.env as unknown as {
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  STUDENT_ADMIN_PASSWORD?: string;
  BOOTH_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  DB?: D1Database;
  BUCKET?: R2Bucket;
};
