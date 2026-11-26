# Current system status

Status checked on 2026-11-24 using the running local app and repository tests.

## What is working

| Feature | Current status | API, database, or storage | Evidence |
| --- | --- | --- | --- |
| Visitor ID creation | Working in code; live app verified with existing visits | `/api/visits`, Supabase `visits` table | `POST /api/visits` creates a unique temporary reception ID and visit record |
| Opening story | Working with Gemini when configured; template fallback is working | Gemini Generative Language API at `start`; otherwise `lib/story.mjs` | 21 visits exist and start logic is implemented |
| Student encounter | Working with Gemini when configured; template fallback is working | Gemini API at `encounter`; otherwise `appendDraft()` | Student API returned HTTP 200 and 60 student profiles are available |
| Finished novel | Working | Gemini at `finish`; otherwise `compose(..., final: true)`; Supabase `visits.final_story` | `/api/books` returned 21 completed books |
| Finished-book popup | Working | `/api/books/{id}/edition` loads `final_story` directly | No reception code is required |
| Generated cover in popup | Working | `/api/books/{id}/cover` streams private saved JPEG | One live cover returned HTTP 200, `image/jpeg`, 705973 bytes |
| Book cover list | Working | `/api/books` adds `coverUrl` for ready illustrations | 11 of 21 live books currently expose a generated cover |
| Genre metadata | Working | `/api/genres` → Supabase `genres` and `genre_backgrounds` | Live API returned HTTP 200 and all 12 genres |
| Genre images | Working | Public Supabase Storage bucket `genre-backgrounds` | Live API returned 12 Supabase-backed genre lists |
| QR creation | Working | Browser library `qrcode`; no external QR API | Generates visitor and student URLs locally |
| QR camera scanning | Working | Browser camera + `jsqr`; no external QR API | `/api/visits/{code}` and `/api/students` provide matching records |
| Supabase visit/books data | Working | Supabase REST + `visits` table | Live `/api/books` returned HTTP 200 |
| Supabase student data | Working | Supabase REST + `students` table | Live `/api/students` returned HTTP 200 |
| Local data fallback | Implemented and build-tested | D1 `visits`, R2 media, local story/student data | Used when Supabase credentials are absent |

## APIs and services

| Service | Purpose | Configuration | Trigger |
| --- | --- | --- | --- |
| App `/api/visits` routes | Create visits and start/continue/finish stories | Server code | Visitor start, student QR scan, finish button |
| App `/api/books` routes | List, stream covers, and open completed novels | Server code | Bookshelf |
| Supabase REST | Read/write students and visits | `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | All visit/student database operations in Supabase mode |
| Supabase Storage | Genre WebP, private novel JPEG, private MP4 | Public/private buckets | Genre display and saved generated media |
| Gemini Generative Language API | Opening, encounter sentence, and final story script | `GEMINI_API_KEY`, `GEMINI_MODEL` | Automatic during start, encounter, and finish actions |
| Cloudflare Workers AI, FLUX.1 Schnell | Generate one novel illustration | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Only after pressing the image-generation button |
| Agnes API | Submit and poll a 12-second novel video | `AGNES_API_KEY` | Only after pressing the video-generation button |
| QR code libraries | Create and decode QR values in the browser | `qrcode`, `jsqr` dependencies | Student/visitor QR display and camera scan |

No browser code contains the Gemini, Supabase secret, Cloudflare, or Agnes credentials. Browser requests go through the app's server routes.

## Data flow

```text
Visitor choices
  -> POST /api/visits
  -> Supabase visits row or local D1 visit
  -> start action
  -> Gemini opening or template opening

Student QR
  -> POST /api/visits/{code} { action: "encounter", studentCode }
  -> Gemini continuation or template appendDraft()
  -> update visits.encounters, visits.current, and visits.drafts

Finish button
  -> POST /api/visits/{code} { action: "finish" }
  -> Gemini 起承転結 or template compose()
  -> visits.final_story

Bookshelf
  -> GET /api/books
  -> GET /api/books/{id}/cover
  -> GET /api/books/{id}/edition
  -> complete reading screen
```

## Gemini status

- `GEMINI_API_KEY` is present in `.dev.vars`.
- `GEMINI_MODEL` is present in `.dev.vars`.
- Gemini integration is implemented for the start, encounter, and finish actions.
- Gemini calls have a timeout and 140–300-character checks for the final text.
- Invalid responses and API failures fall back to the existing template writer.
- A real Gemini text generation was not performed during this audit, so current provider availability, quota, billing, and generated-text quality remain to be verified during an actual novel action.
- Gemini does not generate genre images or videos.

## Image-generation status

- The Cloudflare account ID and API token are present.
- The app uses Cloudflare Workers AI FLUX.1 Schnell with an explicit button action.
- Previous completed illustration coverage is confirmed: 11 of 21 live books have a ready cover.
- The exact current free-neuron balance, account permission, and next-generation success cannot be verified without submitting a paid or free provider request.

## Video-generation status

- `AGNES_API_KEY` is present.
- The app submits a job with the completed story scenes, polls status, and then stores/downloads the private MP4.
- Video generation is explicit-button-only.
- Provider readiness was not verified by a live submission during this audit. Current allowance, account access, queue status, quota, and successful MP4 delivery require an actual generated-video request.

## Supabase status

Live checks confirmed:

- `/api/books` — HTTP 200, 21 completed books
- `/api/genres` — HTTP 200, 12 genres
- `/api/students` — HTTP 200
- A generated cover — HTTP 200, JPEG, over 700 KB

The Supabase secret was not printed or included in this document.

## Not implemented or not currently confirmed

- Gemini story generation has not been live-tested by creating a new story.
- Agnes video generation has not been live-tested during this audit.
- The live Cloudflare image quota and next request have not been tested during this audit.
- Real Google or Gemini billing status is controlled by the external account and cannot be determined from this app.
- QR scanning requires camera permission and secure context on a phone. Local `127.0.0.1` scanning works for the Mac; a phone generally needs HTTPS and network access.
- An external hosting URL and production Cloudflare/Supabase environment variables are separate from local `.dev.vars`.

## Repository validation

The project build completed successfully. The focused test suite passed 21 tests, covering:

- story composition
- 12 genres
- 60 student IDs
- Gemini key/fallback module
- genre background selection
- unique natural titles
- Supabase request headers and storage paths
- Cloudflare image request validation

Main implementation files:

- [`lib/story.mjs`](../lib/story.mjs) — template-based rule generation
- [`lib/story-data.mjs`](../lib/story-data.mjs) — choices, genres, and students
- [`lib/gemini-story.mjs`](../lib/gemini-story.mjs) — Gemini opening, encounter, and finish
- [`lib/visits-server.ts`](../lib/visits-server.ts) — visit, story, media, and Supabase logic
- [`lib/agnes-video.ts`](../lib/agnes-video.ts) — Agnes submit/poll API
- [`lib/cloudflare-image.mjs`](../lib/cloudflare-image.mjs) — FLUX image API
- [`lib/supabase.ts`](../lib/supabase.ts) and [`lib/supabase-rest.mjs`](../lib/supabase-rest.mjs) — server credentials and REST/Storage
- [`app/api/`](../app/api/) — app-owned HTTP API routes
- [`app/bookshelf.tsx`](../app/bookshelf.tsx) — completed-book popup and direct reading
- [`app/scene.tsx`](../app/scene.tsx) — reading, cover, and media screen
