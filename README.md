# 出会うたび、小説が生まれ変わる

「克×進」Webデザイン学生展示。

For the complete technical architecture, API, database, storage, and story-generation diagrams, see [docs/system-flow.md](docs/system-flow.md).

For the 2026-11-24 live and code-verified working-status audit, see [docs/current-system-status.md](docs/current-system-status.md).

## Run on your Mac

1. Install [Node.js 24 LTS](https://nodejs.org/en/download) for your Mac.
2. Unzip the download and open `Start.command` inside `Novel-for-Mac`. The first run downloads dependencies and creates the local database.
3. Keep Terminal open and go to [http://127.0.0.1:8787](http://127.0.0.1:8787) after the server is ready. The website and Remotion video worker start together. Press **Control-C** in Terminal to stop both.

You can also open Terminal in the extracted folder and run `bash Start.command`. To open the bookshelf, choose **出会いブース**. Choose **学生ブース** to see the QR codes for all 60 student booths.

This copy starts with an empty local bookshelf. Novels and generated videos are stored on this Mac under `.wrangler/state` in the project folder. Keep that directory to retain them across restarts. The server listens on this Mac and lets you try the full novel flow in one browser. A phone needs a shared HTTPS deployment to use its own camera and reach the same app.

## Deploy the website to Vercel

The Vercel deployment runs the Next.js application in Node.js and uses Supabase for persistent visit data and saved media. Cloudflare D1 and R2 bindings are available only in the Cloudflare deployment, so both Supabase settings below are required for the Vercel visitor flow.

Import `HtetAung-2025/Novel-for-Mac` as a Vercel project and use the repository root with the **Next.js** framework preset. The repository's [`vercel.json`](vercel.json) installs the locked dependencies with `npm ci` and builds with `npm run build`.

Add these server-side environment variables in **Vercel → Project Settings → Environment Variables** before deploying:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Yes | Server-side Supabase secret key |
| `GEMINI_API_KEY` | No | Gemini story generation; templates are the fallback |
| `GEMINI_MODEL` | No | Gemini model override |
| `STUDENT_ADMIN_PASSWORD` | For admin use | At least 16 characters |
| `REMOTION_WORKER_SECRET` | For video rendering | Secret shared with the separate Mac renderer |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | For illustrations | Workers AI credentials |
| `AGNES_API_KEY` | For Agnes video | Agnes API credential |

Never add `NEXT_PUBLIC_` to server credentials. Apply the migrations in `supabase/migrations/` and configure the existing public genre bucket and private media buckets in the same Supabase project. The optional integrations remain disabled when their variables are absent.

After deployment, verify `/api/genres` and `/api/students`, then create and finish a test visit. Remotion cannot render inside Vercel's request functions; run the Mac worker separately with `NOVEL_API_URL` pointing to the Vercel URL and the same `REMOTION_WORKER_SECRET`.

## Deploy the website to Cloudflare Workers

The production website uses Supabase for its database and saved media. The Mac Remotion renderer remains a separate process. Use a **Worker** connected to the GitHub repository; the local `wrangler.local.json` is not a production deployment configuration.

Commit and push the production configuration before creating the application. In **Workers & Pages → Create application**, connect GitHub and select `HtetAung-2025/Novel-for-Mac`. Use these settings:

| Setting | Value |
| --- | --- |
| Worker name | `novel-for-mac` |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npm run deploy:cloudflare` |

`.node-version` selects Node.js 22 for Workers Builds, matching the locally tested runtime. The reviewed native install scripts are pinned in `package.json` for npm versions that enforce an install-script allowlist. The production build selects `wrangler.production.json`, excludes preview services and placeholder local bindings, and generates the deployable `dist/server/wrangler.json`. The deployment script refuses a local build. To inspect the upload without publishing, run `npm run build:cloudflare` followed by `npm run deploy:cloudflare:dry-run`.

Configure the following under the deployed Worker's **Settings → Variables & Secrets**, using encrypted secrets for credentials. Build-only variables are not available to the running website. See [Cloudflare build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

| Runtime setting | Purpose |
| --- | --- |
| `SUPABASE_URL` | Existing Supabase project URL; required for this production setup |
| `SUPABASE_SECRET_KEY` | Existing server-side Supabase key; required |
| `GEMINI_API_KEY` | Enables Gemini writing; templates remain the fallback |
| `REMOTION_WORKER_SECRET` | A long private value, identical in Cloudflare and the Mac renderer's `.dev.vars` |
| `STUDENT_ADMIN_PASSWORD` | Enables staff editing; at least 16 characters |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Optional illustration generation |
| `AGNES_API_KEY` | Optional 12-second AI video generation |

Keep the existing Supabase tables and storage buckets. Do not commit `.dev.vars` or put server credentials in `NEXT_PUBLIC_*` settings. After deployment, verify `/api/genres`, `/api/students`, and one full visitor flow before sharing the URL with visitors.

To render videos for the deployed website, stop the local app's automatic renderer, keep the same `REMOTION_WORKER_SECRET` in the Mac's `.dev.vars`, and start a standalone renderer pointed at the actual deployed URL:

```sh
NOVEL_API_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev npm run remotion:worker
```

Keep this Terminal and the Mac running while exports are queued. The cloud website serves previews independently of this Mac process, but MP4 exports require the renderer. This setup does not add cloud rendering or establish capacity for 400 simultaneous visitors; benchmark the event's expected workload separately.

## Optional video setup

The local novel flow runs without an API key. This version uses Agnes Video 2.5 Flash for 12-second AI videos. To enable it, copy `.dev.vars.example` to `.dev.vars` in this folder, set `AGNES_API_KEY` in that file, and restart. Use an Agnes account eligible for the free trial if you want to stay within that offer. Acceptance and generation time depend on Agnes.

## Optional Supabase storage

The app uses local D1 and R2 storage by default. To store student records, visitor records, novels, generated videos, and genre backgrounds in Supabase:

1. In the Supabase project, open **SQL Editor**, run `supabase/migrations/0001_novel.sql`, and wait for it to finish. This creates private tables and a private video bucket.
2. Copy `.dev.vars.example` to `.dev.vars` if you have not already. Set `SUPABASE_URL` to the project URL and `SUPABASE_SECRET_KEY` to a server-side **secret** API key. Keep the secret out of browser code and chat.
3. Restart the app. Preview the local-data migration with `npm run supabase:migrate:dry-run`, then run `npm run supabase:migrate` to copy students, visitors, novels, and videos from `.wrangler/state`.

The migration does not remove or modify local data. Keep `.wrangler/state` until you have verified the Supabase copy. Once both Supabase settings are present, the app reads and writes Supabase; without them it continues using local D1 and R2. Supabase credentials are only used by the server.


To load the 12 genres and their 240 WebP backgrounds from Supabase, run `supabase/migrations/0003_genre_backgrounds.sql` in the SQL Editor, then run `npm run supabase:genres:sync`. This uploads the local backgrounds to a public Supabase Storage bucket; the app fetches the genre metadata through `/api/genres` and uses the public image URLs. Keep the local files as a fallback.

## Optional Gemini story scripts

Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `.dev.vars`. The default model is `gemini-2.5-flash`. Gemini generates the opening at the start action, one high-school-level continuation sentence at each encounter, and the final 起承転結 text at the finish action. The server uses `主人公` instead of the visitor's name and does not send the reception code; it uses the existing rule-based story composer as fallback if Gemini is unset, times out, or returns invalid text.

New Gemini completions keep the opening the visitor actually read and use their accumulated draft as context. The final response must contain four prose paragraphs: 起 (setup and personal stakes), 承 (encounters and development), 転 (a seeded discovery that changes the meaning of an earlier detail), and 結 (a chosen action that resolves the emotional arc). Prompts aim for 感動 through concrete gestures, changed understanding, and a returning motif rather than sudden tragedy or an explained moral. The final manuscript remains 140–300 characters, including punctuation and excluding whitespace/title; the template fallback also separates these four stages. Existing completed novels are unchanged. Narrative and emotional quality still need human review of new generations.

For Vercel, add `GEMINI_API_KEY` as a secret environment variable for Production and redeploy. Without it, or if Gemini fails or returns invalid text, the app uses the rule-based fallback instead of the Gemini prompt. The revised prompt applies to newly generated stories; previously completed novels are not rewritten.

Never expose the Gemini API key in browser code or in `NEXT_PUBLIC_*` variables.

## Optional story illustrations

Completed novels can generate one illustration after someone presses the button. Cloudflare Workers AI's FLUX.1 Schnell is used; its free allocation is 10,000 Neurons per day (about 230 images at four steps). Exceeding it requires Workers Paid (currently a $5/month minimum) plus usage billing. The current model-rate estimate is about ¥77 per 1,000 images beyond the free allocation, excluding the plan fee; prices and exchange rates can change. Generation is never automatic.

To enable it, add `CLOUDFLARE_ACCOUNT_ID` and a server-side `CLOUDFLARE_API_TOKEN` with Workers AI access to `.dev.vars`. Do not put the token in browser code or share it in chat. If using Supabase, run `supabase/migrations/0002_novel_images.sql` in the project's SQL Editor to create the private image bucket. Local mode uses the existing R2 bucket. Only anonymized story text and the selected profile traits are sent to Cloudflare; visitor names and reception codes are not included. Generated images are stored privately with the novel.

Staff can edit student profiles at `/admin/students`. Set `STUDENT_ADMIN_PASSWORD` in `.dev.vars` to a private password of at least 16 characters. The staff page requires this password to view and update student records; it is held in page memory only. Each student can have one selection in each of the four existing categories. Their selections appear on the student ID and shape encounter drafts and completed novels.

The Mac copy uses the current React and TypeScript site. Video generation still requires `AGNES_API_KEY`; Supabase stores completed videos but does not generate them.

## Independent Remotion typography test

The Remotion compositions are separate from the exhibition features. Start the preview with `npm run remotion:studio` and select `VerticalMinimal`, `VerticalCinematic`, or `VerticalEmotional`. All three use the reusable `VerticalTypography` component, Japanese vertical writing, and responsive text sizing to keep long and short lines within the canvas. Render all three 15-second, 1080 × 1920, 30 FPS previews with `npm run remotion:render`; their MP4s are saved as `outputs/remotion-vertical-minimal.mp4`, `outputs/remotion-vertical-cinematic.mp4`, and `outputs/remotion-vertical-emotional.mp4`.

To preview the four-scene, 15-second vertical-typography composition, select `NovelStory` in Remotion Studio. To render a completed novel already saved by the exhibition app, start the app with `npm start`, get its ID from `/api/books`, then run `npm run remotion:render:novel -- --book-id <id>`. The renderer reads only the stored manuscript, opening, encounter motifs, and saved cover through a read-only app API, derives four sections, and passes them as Remotion input props; it does not call Gemini, poll video generation, or alter the novel. Set `NOVEL_API_URL` if the app runs at a different origin. The MP4 is saved to `outputs/remotion-novel-<id-prefix>.mp4` by default; use `--output <path>` to choose another location. Missing cover art is skipped, and incomplete manuscript sections are left empty rather than invented.

`npm run remotion:render:story -- --book-id <id>` is an alias for the saved-novel renderer; no sample visitor or novel text is embedded in the dynamic composition.

Visitor videos select four distinct excerpts from the completed manuscript, in story order. The encounter scene uses the visitor's novel wording rather than a student's shared presentation or profile labels. The 3/4/5/3-second scenes show up to 28/36/42/28 characters; an ellipsis marks an abbreviated quotation. The complete saved novel is unchanged. Existing MP4s retain their original text; the updated selection applies to new renders.

In the bookshelf, select a book and press **小説を開く** to read its complete novel and watch its saved Remotion video directly below it. The player supports playback controls and download. If the video is queued or rendering, this section refreshes its status until it is ready. Books without a saved video show a short availability message. `/api/books/{id}/remotion-video` streams the book's saved private MP4 with range and HEAD support, using the book ID without exposing its visitor reception code. Opening a saved book does not submit or poll AI generation.

On the completed-story page and in the bookshelf, **今すぐ物語動画を見る** opens an interactive browser preview while the downloadable MP4 is being prepared. The preview uses the saved manuscript, the same four excerpts and animation as the renderer, and the saved cover if available. It loads only when requested and does not call an AI or rendering service. A preview is playback, not an MP4 export; the download becomes available after the background worker saves the file. Visitors can leave the page and collect the saved video from the bookshelf later. The Mac and app must remain running for background exports.

Visitor Remotion jobs are queued from the completed-story page. `Start.command`, `npm start`, and `npm run dev` automatically start the website and its Remotion worker together; a second Terminal is no longer needed. The worker connects to the same app port (8787 for `npm start`, 5173 for `npm run dev`) and stops with the app. Restarting the app also picks up existing pending jobs. The worker claims jobs, renders them locally, and uploads MP4s to the existing private `novel-videos` bucket. Requests show pending/rendering/completed/failed status in the UI, duplicate clicks reuse the same pending or active job, and failed jobs have a retry button.

The worker now reuses a single bundle and one warm Chromium instance per render slot. Transient upload failures retry the same completed MP4 up to four times; repeating an upload after a lost success response is safe. Recoverable job failures retry automatically with a delay, and interrupted leases are reclaimed after expiry, up to three total render attempts. Worker process crashes restart with backoff while the website stays available. Worker-only update and upload endpoints require the configured worker secret (or localhost in local mode).

Before taking a job, the worker checks both its project disk and temporary disk for at least 2 GiB free. With less space it pauses, keeps queued jobs, logs an instruction for staff, and resumes when space is available. Each job's new temporary MP4 is removed after its attempt; saved storage objects and older files in `outputs/` are retained. The shared bundle is cleaned up on normal worker shutdown. This reduces repeated setup and disk accumulation; it does not guarantee a fixed render time or eliminate provider, hardware, or network failures.

The worker defaults to one video at a time and up to four parallel frames, based on available CPUs. Invisible story scenes are unmounted outside their transitions to reduce per-frame work while keeping the 1080 × 1920, 30 FPS output. To run a standalone renderer, use `npm run remotion:worker`; set `NOVEL_API_URL` if the app is not at `http://127.0.0.1:8787`. For a separately managed renderer, `npm run remotion:worker -- --workers 2 --render-concurrency 2` enables two videos at a time on a machine with enough CPU and memory. Avoid starting extra standalone workers alongside the automatic worker unless that additional load is intentional. For a deployed app, set a private `REMOTION_WORKER_SECRET` in both the app environment and worker environment; the local worker also reads this setting from `.dev.vars`.

The CLI can also enqueue and wait for one visitor: `npm run remotion:render:visitor -- --visitor-id <visitor-code>`. Add `--retry` to retry a failed render. Keep the app and its automatically started worker running. Completed videos are associated with the visitor's database row using its internal UUID and a job-specific object key. The schema is unchanged; status and key are saved in the existing `final_story` JSON. The app does not send stories to Gemini or Agnes to make these Remotion videos.

Earlier local performance verification, before automatic worker startup and scene pruning, on this 8-core, 16 GB Mac rendered one complete 15-second video in 118 seconds (5.55 MB). Two visitors rendered concurrently with two workers in 161 seconds total; two Remotion render processes overlapped, and each visitor received a distinct private video. Peak summed process-tree RSS was about 2.5 GiB for one render and 3.4 GiB for two; peak summed CPU was 476% and 626%, respectively. Summed RSS can count shared memory more than once. The current render time needs to be measured after restarting the updated app.

Four 90-frame smoke renders also passed: 12 Japanese characters with no cover, 120 characters with a 256 × 256 cover, 900 characters with a 4096 × 4096 cover, and 260 characters with a missing-image URL. Each produced a valid MP4; the missing image did not fail the render. Six simultaneous duplicate requests reused one queued attempt. A forced renderer failure was recorded as failed, and retry attempt two completed successfully. These are local test results, not a production capacity guarantee; rerun load tests on the actual deployment and renderer before raising concurrency.

Remotion currently prints a dependency warning because the app's top-level Zod is 3.25.76 while Remotion expects 4.6.7. The tested renders completed, but do not upgrade the shared Zod dependency without checking the app's existing Zod consumers.

Remotion runs outside Cloudflare Workers because Workers cannot launch Chromium/FFmpeg rendering processes. Local rendering requires the worker machine to remain online. The current Worker API is suitable for local rendering, but does not itself create cloud-rendering capacity. For higher traffic, use Remotion Lambda on AWS (or a persistent container/queue worker) and keep the same claim/complete/fail API contract; provision concurrency based on measured render duration, memory, and cost. Do not assume multiple simultaneous renders are supported unless the target production renderer has been load-tested.

The app has no separate visitor login: the random 10-character visitor QR code is the bearer credential for that visitor's data and video. Keep the code private; anyone who obtains another visitor's code can act as that visitor.

The basic dark Japanese-text composition is `BasicJapaneseText` in Studio. Render its 1080 × 1920, 30 FPS, 15-second MP4 with `npm run remotion:render:basic`; it is saved to `outputs/remotion-basic-japanese.mp4`.

## スマホと大画面で試す

- **受付**で、小説に登場する呼び名と4項目を選んで「このIDにする」を押します。スマホに来場者QRと受付コードが出ます。
- **出会いブースの1回目**では、PCで「来場者のIDを読み取る」を押し、スマホのQRを読むか受付コードを入力します。12種から決まったジャンルが先に発表され、続いてPCとスマホに縦書きの最初の一文が出ます。
- **学生ブース**で発表を聞いたあと、スマホの「学生と出会う」から学生のQRを読みます。学生IDの入力や「デモで読み取る」も使えます。出会うたびに一文ずつ続きます。「読むところ」から、途中までの文章も読み返せます。
- **出会いブースの2回目**では、スマホの「出会いブースで仕上げる」から同じQRを出します。PCで読み取り、スタッフが「この物語を仕上げる」を押します。訪問数を問わず仕上げられます。
- **完成した小説**は縦書きのまま大画面に残ります。完成画面から12秒のAI動画を生成でき、できあがると「動画を見る」「動画を保存」で受け取れます。
- **出会いの本棚**では、完成した小説の縦書きの題名を下にスクロールして探せます。題名を押すと作者とジャンルが表示され、作成時の受付コードで本文が開きます。最初の一冊ができる前は「展示見本を見る」から完成イメージを確認できます。
- 端末が一台なら、QR画面の「この端末で出会いブースを試す」を使います。最初の一文の画面にある「学生と出会う」から、その場で読み取りやデモを試せます。

最初の一文はジャンル発表の後に現れ、出会いブースで小説を開くと題名と本文が順に浮かび上がります。学生との新しい出会いでは、追加された一文が現れます。小説はそのまま縦書きで読め、端末の「視差効果を減らす」設定にも対応します。

学生ブースでは K01〜K60 を選べます。K01〜K03 は発表内容付きのサンプルで、K04〜K60 は番号のブースです。

| ブース | 学生ID | 原典のモチーフ |
| --- | --- | --- |
| 01 三浦 灯 | K01 | 消えかけた看板 |
| 02 瀬戸 雨音 | K02 | 雨音 |
| 03 朝倉 窓 | K03 | 夜明けに開く窓 |

## ジャンル、原典、題名の編集

- `lib/story-data.mjs` に20通りの選択と12ジャンルの対応表、学生の発表内容と原典があります。
- `public/art/genres/Novel-Genre-Backgrounds/` に各ジャンル20枚の背景画像があります。来場者コードに応じて同じ小説では同じ画像を表示し、別の来場者には別の画像を選びます。
- `lib/plots.mjs` で各ジャンルの始まり・転換・結末と、作品の問いを表す題名を編集できます。
- `lib/story.mjs` が、最初の一文を作り、訪ねた学生の原典をもとに一文ずつ続きを足します。仕上げでは、来場者と学生の手がかりをまとめ、結末のある一編に整えます。
- 完成本体は題名と空白を除いて140〜300字です。AI動画では完成稿から取った3場面を架空の役者が演じます。

## Manual startup and tests

```sh
npm ci
npm run build
npm run db:local
npm start
```

`node --test tests/story.test.mjs tests/supabase-rest.test.mjs tests/cloudflare-image.test.mjs tests/genre-background.test.mjs` checks the 12 genres, the 60 student IDs, novel composition, storage helpers, and image handling.
