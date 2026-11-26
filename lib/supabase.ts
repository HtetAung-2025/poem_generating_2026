import { env } from "cloudflare:workers";

export type SupabaseConfig = { url: string; key: string };

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SECRET_KEY?.trim();
  if (!url && !key) return null;
  if (!url || !key) throw new Error("Both SUPABASE_URL and SUPABASE_SECRET_KEY must be configured.");

  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("SUPABASE_URL must use HTTPS.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("SUPABASE_URL must be a project URL without credentials or query parameters.");
  }
  return { url: parsed.origin, key };
}
