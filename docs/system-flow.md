# Novel app: system and API flow

This document maps the running application: browser screens, internal API routes, story logic, databases, file storage, and external media services. It focuses on application-flow files and excludes third-party dependencies and generated build output.

## 1. System architecture

```mermaid
flowchart LR
  Visitor["Visitor / student / staff"]

  subgraph Browser["Browser — React and TypeScript"]
    Page["app/page.tsx"]
    Exhibition["app/exhibition.tsx"]
    Experience["app/experience-parts.tsx"]
    Scan["app/scanning.tsx<br/>QR creation and scanning"]
    Shelf["app/bookshelf.tsx"]
    Scene["app/scene.tsx<br/>reading, image, video"]
    Client["app/client.ts<br/>fetches app APIs"]
  end

  subgraph Runtime["Cloudflare Worker runtime"]
    Worker["worker/index.ts<br/>vinext fetch handler"]
    Routes["app/api/**/route.ts"]
    VisitLogic["lib/visits-server.ts"]
    StudentLogic["lib/student-admin.ts"]
    Story["lib/story.mjs + lib/story-data.mjs + lib/plots.mjs"]
    GenreLogic["lib/genre-background.mjs"]
    SupabaseClient["lib/supabase.ts + lib/supabase-rest.mjs"]
  end

  subgraph Local["Local development storage"]
    D1["Cloudflare D1<br/>visits table"]
    R2["Cloudflare R2<br/>private generated media"]
    Static["lib/story-data.mjs<br/>public/art/**"]
  end

  subgraph Supabase["Optional Supabase services"]
    PostgREST["Supabase REST / PostgREST"]
    Tables["students · visits · genres · genre_backgrounds"]
    Storage["Supabase Storage"]
    PublicBucket["genre-backgrounds<br/>public WebP files"]
    PrivateBuckets["novel-images · novel-videos<br/>private generated files"]
  end

  subgraph Providers["Optional external media APIs"]
    CF["Cloudflare Workers AI<br/>FLUX.1 Schnell"]
    Agnes["Agnes API<br/>Agnes Video 2.5 Flash"]
  end

  Visitor --> Page
  Page --> Exhibition
  Exhibition --> Experience
  Exhibition --> Shelf
  Exhibition --> Scene
  Experience --> Scan
  Exhibition --> Client
  Shelf --> Client
  Scene --> Client
  Client -->|HTTP fetch| Worker
  Worker --> Routes
  Routes --> VisitLogic
  Routes --> StudentLogic
  VisitLogic --> Story
  VisitLogic --> GenreLogic
  VisitLogic -->|if Supabase credentials exist| SupabaseClient
  StudentLogic --> SupabaseClient
  SupabaseClient --> PostgREST
  PostgREST --> Tables
  SupabaseClient --> Storage
  Storage --> PublicBucket
  Storage --> PrivateBuckets
  Browser -->|public image URL from /api/genres| PublicBucket
  VisitLogic -->|otherwise| D1
  VisitLogic -->|otherwise| R2
  Story --> Static
  GenreLogic -->|local fallback| Static
  VisitLogic -->|explicit image request| CF
  VisitLogic -->|explicit video request| Agnes
  CF -->|generated image bytes| VisitLogic
  Agnes -->|job status and video URL| VisitLogic
```

The app's own API routes keep database credentials on the server. The browser does not call Supabase with the secret key. `SUPABASE_URL` and `SUPABASE_SECRET_KEY` select Supabase mode; without both, visits use local D1/R2 and students/genres use local data.

## 2. Visitor-to-novel sequence

```mermaid
sequenceDiagram
  actor Visitor
  actor Staff
  participant Browser
  participant API as /api/visits
  participant Logic as visits-server.ts
  participant Composer as story.mjs
  participant Data as D1 or Supabase visits

  Visitor->>Browser: Enter a story name and choose four traits
  Browser->>API: POST /api/visits { name, selections, requestKey }
  API->>Logic: createVisit(request)
  Logic->>Data: Save visit, traits, and unique visitor code
  Data-->>Logic: Saved visit
  Logic-->>Browser: Visit code and QR data

  Staff->>Browser: Scan visitor QR at the booth
  Browser->>API: GET /api/visits/{code}
  API->>Logic: readVisit(code)
  Logic->>Data: Load visit
  Data-->>Logic: Visit with no story yet
  Browser->>API: POST /api/visits/{code} { action: "start" }
  API->>Logic: changeVisit → updateStory("start")
  Logic->>Composer: createOriginal(selections), firstDraft(original)
  Composer-->>Logic: Genre, title, scene, opening sentence
  Logic->>Data: Save original and first draft
  Logic-->>Browser: Opening story

  loop Each student encounter
    Visitor->>Browser: Scan student QR or enter student code
    Browser->>API: POST /api/visits/{code} { action: "encounter", studentCode }
    API->>Logic: changeVisit → updateStory("encounter")
    Logic->>Data: Load visit and student profile
    Logic->>Composer: appendDraft(previous, encounters, student)
    Composer-->>Logic: Add one encounter sentence
    Logic->>Data: Save encounter and new draft
    Logic-->>Browser: Updated story
  end

  Staff->>Browser: Select “finish”
  Browser->>API: POST /api/visits/{code} { action: "finish" }
  API->>Logic: changeVisit → updateStory("finish")
  Logic->>Composer: compose(original, encounters, { final: true })
  Composer-->>Logic: Completed story
  Logic->>Data: Save final_story and finished_at
  Logic-->>Browser: Completed novel
```

The app creates the visit record at reception; the story starts when the visitor QR is opened at the booth. Student encounters grow the draft. Finishing composes and saves the completed story.

## 3. Internal API routes

All routes below are app-owned endpoints. They are not third-party APIs.

| Method and route | Purpose | Main implementation | Data or service |
| --- | --- | --- | --- |
| `POST /api/visits` | Create a visit from name and four choices | `createVisit` in `lib/visits-server.ts` | `visits` |
| `GET /api/visits/{code}` | Read the current visit and refresh video job state | `readVisit` in `lib/visits-server.ts` | `visits` |
| `POST /api/visits/{code}` | Start, add an encounter, finish, request image, or request video | `changeVisit` in `lib/visits-server.ts` | `visits`, student data, optional media providers |
| `GET` / `HEAD /api/visits/{code}/image` | Stream the saved private illustration | `readIllustration` in `lib/visits-server.ts` | `novel-images` bucket or R2 |
| `GET` / `HEAD /api/visits/{code}/video` | Stream or download the saved video | `readVideo` in `lib/visits-server.ts` | `novel-videos` bucket or R2 |
| `GET /api/books` | List completed novels for the bookshelf | `readBooks` in `lib/visits-server.ts` | Reads visits with `final_story`; no separate books table |
| `GET /api/students` | Load student booth profiles | `readStudents` in `lib/visits-server.ts` | Supabase `students`, or local `story-data.mjs` |
| `GET /api/genres` | Load genre labels, descriptions, and image URLs | `readGenres` in `lib/visits-server.ts` | Supabase genre tables/Storage, or local data/assets |
| `GET /api/admin/students` | List student profiles for staff | `listAdminStudents` in `lib/student-admin.ts` | Supabase `students`; staff password required |
| `PATCH /api/admin/students/{code}` | Update a student's four traits | `updateStudentSelections` in `lib/student-admin.ts` | Supabase `students`; staff password required |

The route files under [`app/api/`](../app/api/) connect HTTP methods to these server functions. The browser's shared visit client is [`app/client.ts`](../app/client.ts).

## 4. Story composition

```mermaid
flowchart TD
  Picks["Visitor name + four traits"] --> GenreMap["genreFor in story-data.mjs"]
  GenreMap --> Original["createOriginal in story.mjs"]
  Plot["plots.mjs: genre plot, title, opening, choice, ending"] --> Original
  Original --> Draft["firstDraft: opening sentence"]
  Draft --> Encounters["Student QR scans"]
  Student["Student profile and source motif"] --> Append["appendDraft + encounterSentences"]
  Encounters --> Append
  Append --> Draft
  Draft --> Finish["finish / compose(final: true)"]
  Encounters --> Finish
  Original --> Finish
  Finish --> Story["final_story saved in visits"]
```

- [`lib/story-data.mjs`](../lib/story-data.mjs) defines the four choice categories, genre mapping, student profiles, and text details.
- [`lib/plots.mjs`](../lib/plots.mjs) defines the plot pieces and titles for each genre.
- [`lib/story.mjs`](../lib/story.mjs) turns those data into an opening, encounter sentences, drafts, and a final story. This is rule/template-based story writing; it does not call an AI chat API.
- [`lib/legacy-story.mjs`](../lib/legacy-story.mjs) supports older saved story formats.
- [`lib/visit-types.ts`](../lib/visit-types.ts) defines the app's TypeScript data shapes.

## 5. Data tables and file storage

### Supabase tables

Created by [`supabase/migrations/0001_novel.sql`](../supabase/migrations/0001_novel.sql):

- **`visits`** — visitor code, name, selections, genre, original story, encounter list, drafts, `final_story`, finish time, and video job/status fields.
- **`students`** — student code, booth number, and a JSON profile.

Created by [`supabase/migrations/0003_genre_backgrounds.sql`](../supabase/migrations/0003_genre_backgrounds.sql):

- **`genres`** — genre ID, label, and description.
- **`genre_backgrounds`** — genre ID, image number, and Storage object path.

There is **no `books` table**. `GET /api/books` creates a bookshelf list from rows in `visits` where `final_story` is present. Repeated story titles receive natural variations based on encounter motifs or story details; no public code number is displayed.

### Supabase Storage buckets

- **`genre-backgrounds`** — public WebP genre images. The migration creates metadata and paths; [`scripts/sync-supabase-genres.mjs`](../scripts/sync-supabase-genres.mjs) uploads the actual files.
- **`novel-images`** — private generated JPEG illustrations, created by [`0002_novel_images.sql`](../supabase/migrations/0002_novel_images.sql).
- **`novel-videos`** — private generated videos, created by [`0001_novel.sql`](../supabase/migrations/0001_novel.sql).

### Local development storage

- Cloudflare **D1** stores local visits in the `visits` table. Schema files are [`drizzle/0000_visits.sql`](../drizzle/0000_visits.sql) and [`drizzle/0001_booth_books.sql`](../drizzle/0001_booth_books.sql); the latter adds fields to `visits` and does not create a `books` table.
- Cloudflare **R2** stores generated local media.
- Local story/student/genre source data and WebP fallback images stay in the project.
- [`scripts/migrate-local-to-supabase.mjs`](../scripts/migrate-local-to-supabase.mjs) copies local visits, students, and eligible videos to Supabase without deleting local data.

## 6. Optional media-provider flow

```mermaid
flowchart LR
  User["User presses a media button"] --> VisitRoute["POST /api/visits/{code}"]
  VisitRoute --> Server["lib/visits-server.ts"]
  Server -->|generate-image| Prompt["lib/illustration-prompt.mjs"]
  Prompt --> ImageAPI["Cloudflare Workers AI REST API<br/>FLUX.1 Schnell"]
  ImageAPI -->|image bytes| Server
  Server -->|save image| ImageStore["Private novel-images bucket<br/>or local R2"]
  Server -->|generate-video| VideoAPI["Agnes REST API<br/>submit, then poll job"]
  VideoAPI -->|video job/result| Server
  Server -->|save video| VideoStore["Private novel-videos bucket<br/>or local R2"]
  User -->|request image| ImageRoute["GET /api/visits/{code}/image"]
  User -->|request video| VideoRoute["GET /api/visits/{code}/video"]
  ImageRoute --> Server
  VideoRoute --> Server
  Server -->|read private object and stream bytes| User
```

- Image generation code: [`lib/cloudflare-image.mjs`](../lib/cloudflare-image.mjs), [`lib/illustration-prompt.mjs`](../lib/illustration-prompt.mjs), and `generateIllustration` in [`lib/visits-server.ts`](../lib/visits-server.ts).
- Video generation code: [`lib/agnes-video.ts`](../lib/agnes-video.ts) and `generateVideo` in [`lib/visits-server.ts`](../lib/visits-server.ts).
- Both are explicit user actions. Neither service generates the novel text.
- Credentials are server environment variables (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `AGNES_API_KEY`) and must not be sent to browser code.

## 7. Runtime and key file map

| Area | Files | Responsibility |
| --- | --- | --- |
| Entry and screen selection | [`app/page.tsx`](../app/page.tsx), [`app/exhibition.tsx`](../app/exhibition.tsx), [`app/layout.tsx`](../app/layout.tsx) | Select visitor, student, or booth screen and compose the UI |
| Visitor creation, QR, and scanning | [`app/experience-parts.tsx`](../app/experience-parts.tsx), [`app/scanning.tsx`](../app/scanning.tsx), [`app/client.ts`](../app/client.ts) | Collect traits, make/read QR codes, and call visit APIs |
| Story display and bookshelf | [`app/scene.tsx`](../app/scene.tsx), [`app/bookshelf.tsx`](../app/bookshelf.tsx) | Render drafts/final story, optional media, and completed-book list |
| Visual components and styling | [`app/visual.tsx`](../app/visual.tsx), [`app/globals.css`](../app/globals.css) | Shared visuals, artwork layers, and responsive layout |
| Client data loading | [`app/use-students.ts`](../app/use-students.ts), [`app/use-genres.ts`](../app/use-genres.ts) | Fetch student and genre data from internal routes |
| HTTP route adapters | [`app/api/`](../app/api/) | Map HTTP paths/methods to server functions |
| Visit and book operations | [`lib/visits-server.ts`](../lib/visits-server.ts) | Validate requests, compose/update visits, persist records, generate/serve media |
| Student administration | [`lib/student-admin.ts`](../lib/student-admin.ts), [`app/admin/students/`](../app/admin/students/) | Password-protected student profile editing |
| Story rules and data | [`lib/story.mjs`](../lib/story.mjs), [`lib/story-data.mjs`](../lib/story-data.mjs), [`lib/plots.mjs`](../lib/plots.mjs), [`lib/legacy-story.mjs`](../lib/legacy-story.mjs) | Genre rules, source data, drafts, and final composition |
| Genre artwork | [`lib/genre-background.mjs`](../lib/genre-background.mjs), [`lib/genre-artwork.ts`](../lib/genre-artwork.ts), [`public/art/genres/`](../public/art/genres/) | Choose a stable background and apply it to the UI |
| Supabase access | [`lib/supabase.ts`](../lib/supabase.ts), [`lib/supabase-rest.mjs`](../lib/supabase-rest.mjs) | Validate server config and make authenticated REST/Storage requests |
| Media providers | [`lib/cloudflare-image.mjs`](../lib/cloudflare-image.mjs), [`lib/illustration-prompt.mjs`](../lib/illustration-prompt.mjs), [`lib/agnes-video.ts`](../lib/agnes-video.ts) | Call the optional image and video APIs |
| Hosting/runtime | [`vite.config.ts`](../vite.config.ts), [`worker/index.ts`](../worker/index.ts), [`.openai/hosting.json`](../.openai/hosting.json), [`package.json`](../package.json) | Vite + vinext build, Cloudflare Worker bindings, and run commands |
| Database setup and upload | [`drizzle/`](../drizzle/), [`supabase/migrations/`](../supabase/migrations/), [`scripts/migrate-local-to-supabase.mjs`](../scripts/migrate-local-to-supabase.mjs), [`scripts/sync-supabase-genres.mjs`](../scripts/sync-supabase-genres.mjs) | Local schema, remote schema, data migration, and genre image upload |

QR creation/decoding uses the `qrcode` and `jsqr` packages listed in [`package.json`](../package.json); it does not call a QR-provider API.

## 8. Configuration and run modes

- **Local mode:** Wrangler/Cloudflare Worker runs locally with D1 and R2. Static project data and local artwork are available without Supabase.
- **Supabase mode:** set both `SUPABASE_URL` and `SUPABASE_SECRET_KEY` on the server. Run the required SQL migrations first. Genre image files additionally require `npm run supabase:genres:sync`.
- **Image generation:** set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.
- **Video generation:** set `AGNES_API_KEY`.
- **Staff editing:** set `STUDENT_ADMIN_PASSWORD`.

The build and Worker integration are configured in [`vite.config.ts`](../vite.config.ts); the Worker delegates requests to vinext in [`worker/index.ts`](../worker/index.ts). Local database/storage bindings are named in [`.openai/hosting.json`](../.openai/hosting.json).
