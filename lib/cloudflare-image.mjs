const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export class CloudflareImageError extends Error {
  constructor(status) {
    super(`Cloudflare Workers AI returned HTTP ${status}.`);
    this.status = status;
  }
}

export async function generateNovelImage(accountId, apiToken, prompt) {
  if (!/^[\da-f]{32}$/i.test(accountId)) throw new Error("Invalid Cloudflare account ID.");
  if (!apiToken) throw new Error("Cloudflare API token is missing.");
  if (typeof prompt !== "string" || prompt.length < 1 || prompt.length > 2048) {
    throw new Error("Image prompt must contain between 1 and 2048 characters.");
  }

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, steps: 4 }),
      signal: AbortSignal.timeout(90_000)
    }
  );
  if (!response.ok) throw new CloudflareImageError(response.status);

  const payload = await response.json().catch(() => null);
  const image = payload?.result?.image;
  if (typeof image !== "string" || image.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8) {
    throw new CloudflareImageError(502);
  }

  let binary;
  try {
    binary = atob(image);
  } catch {
    throw new CloudflareImageError(502);
  }
  if (binary.length < 3 || binary.length > MAX_IMAGE_BYTES ||
      binary.charCodeAt(0) !== 0xff || binary.charCodeAt(1) !== 0xd8 || binary.charCodeAt(2) !== 0xff) {
    throw new CloudflareImageError(502);
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
