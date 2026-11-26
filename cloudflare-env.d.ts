declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    AGNES_API_KEY?: string;
    GEMINI_API_KEY?: string;
    GEMINI_MODEL?: string;
    CLOUDFLARE_ACCOUNT_ID?: string;
    CLOUDFLARE_API_TOKEN?: string;
    SUPABASE_URL?: string;
    SUPABASE_SECRET_KEY?: string;
    STUDENT_ADMIN_PASSWORD?: string;
    REMOTION_WORKER_SECRET?: string;
  }
}
