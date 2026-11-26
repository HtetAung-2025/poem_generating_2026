import assert from "node:assert/strict";
import test from "node:test";
import { encodeStoragePath, fetchSupabase, supabaseJson, SupabaseRequestError } from "../lib/supabase-rest.mjs";

test("Supabase requests keep the secret key in server-side request headers", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), headers: new Headers(init.headers) };
    return Response.json([{ code: "K01" }]);
  };
  try {
    const response = await fetchSupabase("https://project.supabase.co", "sb_secret_test", "/rest/v1/students");
    assert.equal(response.status, 200);
    assert.equal(captured.url, "https://project.supabase.co/rest/v1/students");
    assert.equal(captured.headers.get("apikey"), "sb_secret_test");
    assert.equal(captured.headers.get("authorization"), "Bearer sb_secret_test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase JSON requests surface provider HTTP errors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ message: "table is unavailable" }, { status: 503 });
  try {
    await assert.rejects(
      supabaseJson("https://project.supabase.co", "sb_secret_test", "/rest/v1/visits"),
      (error) => error instanceof SupabaseRequestError &&
        error.status === 503 && /table is unavailable/.test(error.message)
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("storage paths preserve literal percent-encoded key segments", () => {
  assert.equal(encodeStoragePath("ai-videos/visit/agnes%3Ajob.mp4"),
    "ai-videos/visit/agnes%253Ajob.mp4");
});
