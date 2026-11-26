export class SupabaseRequestError extends Error {
  constructor(status, message) {
    super(`Supabase request failed (${status}): ${message}`);
    this.status = status;
  }
}

export async function fetchSupabase(url, key, path, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  headers.set("Authorization", `Bearer ${key}`);
  return fetch(new URL(path, `${url.replace(/\/+$/, "")}/`), { ...init, headers });
}

export async function supabaseJson(url, key, path, init = {}) {
  const response = await fetchSupabase(url, key, path, init);
  const body = await response.text();
  if (!response.ok) {
    let message = body;
    try {
      const error = JSON.parse(body);
      message = error.message || error.error || error.code || body;
    } catch { /* Keep the provider's plain-text error. */ }
    throw new SupabaseRequestError(response.status, String(message).slice(0, 400));
  }
  return body ? JSON.parse(body) : null;
}

export function encodeStoragePath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}
