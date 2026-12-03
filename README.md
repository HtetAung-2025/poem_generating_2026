# 出会うたび、小説が生まれ変わる

「克×進」Webデザイン学生展示。

For the complete technical architecture, API, database, storage, and story-generation diagrams, see [docs/system-flow.md](docs/system-flow.md).

For the 2026-11-24 live and code-verified working-status audit, see [docs/current-system-status.md](docs/current-system-status.md).

## Run on your Mac

1. Install [Node.js 24 LTS](https://nodejs.org/en/download) for your Mac.
2. Unzip the download and open `Start.command` inside `Novel-for-Mac`. The first run downloads dependencies and creates the local database.
3. Keep Terminal open and go to [http://127.0.0.1:8787](http://127.0.0.1:8787) after the server is ready. Press **Control-C** in Terminal to stop the website.

You can also open Terminal in the extracted folder and run `bash Start.command`. Use **受付・来場者** to create an ID and **第二章** to make a receipt-style novel.

Next.js uses `.next-native` for generated build files; Vinext uses `.next`. This keeps their incompatible generated route types separate when switching between `npm run build` and `npm run build:cloudflare`.

This copy starts with an empty local bookshelf. Novels and generated illustrations are stored on this Mac under `.wrangler/state` in the project folder. Keep that directory to retain them across restarts. The server listens on this Mac and lets you try the full novel flow in one browser. A phone needs a shared HTTPS deployment to use its own camera and reach the same app.

## Deploy the website to Vercel

The Vercel deployment runs the Next.js application in Node.js and uses Supabase for persistent visit data and saved media. Cloudflare D1 and R2 bindings are available only in the Cloudflare deployment, so both Supabase settings below are required for the Vercel visitor flow.

Import `HtetAung-2025/Novel-for-Mac` as a Vercel project and use the repository root with the **Next.js** framework preset. The repository's [`vercel.json`](vercel.json) installs the locked dependencies with `npm ci` and builds with `npm run build`.

Add these server-side environment variables in **Vercel → Project Settings → Environment Variables** before deploying:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Yes | Server-side Supabase secret key |
| `GEMINI_API_KEY` | For 第二章 | Gemini story generation; the older booth uses templates as a fallback |
| `GEMINI_MODEL` | As needed | Gemini model available to your API key |
| `STUDENT_ADMIN_PASSWORD` | For admin use | At least 16 characters |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | For illustrations | Workers AI credentials |

Never add `NEXT_PUBLIC_` to server credentials. Apply the migrations in `supabase/migrations/` and configure the existing public genre bucket and private media buckets in the same Supabase project. The optional integrations remain disabled when their variables are absent.

After deployment, verify `/api/genres` and `/api/students`, then create and finish a test visit.

## Deploy the website to Cloudflare Workers

The production website uses Supabase for its database and saved illustrations. Use a **Worker** connected to the GitHub repository; the local `wrangler.local.json` is not a production deployment configuration.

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
| `GEMINI_API_KEY` | Required for 第二章; enables Gemini writing in the older booth |
| `GEMINI_MODEL` | Optional model override; use a model available to your API key |
| `STUDENT_ADMIN_PASSWORD` | Enables staff editing; at least 16 characters |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Optional illustration generation |

Keep the existing Supabase tables and storage buckets. Do not commit `.dev.vars` or put server credentials in `NEXT_PUBLIC_*` settings. After deployment, verify `/api/genres`, `/api/students`, and one full visitor flow before sharing the URL with visitors.

## Optional Supabase storage

The app uses local D1 and R2 storage by default. To store student records, visitor records, novels, and genre backgrounds in Supabase:

1. In the Supabase project, open **SQL Editor**, run `supabase/migrations/0001_novel.sql`, and wait for it to finish. This creates private tables and a legacy private video bucket.
2. Copy `.dev.vars.example` to `.dev.vars` if you have not already. Set `SUPABASE_URL` to the project URL and `SUPABASE_SECRET_KEY` to a server-side **secret** API key. Keep the secret out of browser code and chat.
3. Restart the app. Preview the local-data migration with `npm run supabase:migrate:dry-run`, then run `npm run supabase:migrate` to copy students, visitors, novels, and videos from `.wrangler/state`.

The migration does not remove or modify local data. Keep `.wrangler/state` until you have verified the Supabase copy. Once both Supabase settings are present, the app reads and writes Supabase; without them it continues using local D1 and R2. Supabase credentials are only used by the server.


To load the 12 genres and their 240 WebP backgrounds from Supabase, run `supabase/migrations/0003_genre_backgrounds.sql` in the SQL Editor, then run `npm run supabase:genres:sync`. This uploads the local backgrounds to a public Supabase Storage bucket; the app fetches the genre metadata through `/api/genres` and uses the public image URLs. Keep the local files as a fallback.

## Optional Gemini story scripts

Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `.dev.vars`. The default model is `gemini-2.5-flash`; if it is unavailable to your account, set `GEMINI_MODEL` to an available model (for example `gemini-3.1-flash-lite`). In the older booth, Gemini generates the opening at the start action, one high-school-level continuation sentence at each encounter, and the final 起承転結 text at the finish action. The server uses `主人公` instead of the visitor's name and does not send the reception code; the older booth uses the existing rule-based story composer as fallback if Gemini is unset, times out, or returns invalid text.

New Gemini completions keep the opening the visitor actually read and use their accumulated draft as context. The final response must contain four prose paragraphs: 起 (setup and personal stakes), 承 (encounters and development), 転 (a seeded discovery that changes the meaning of an earlier detail), and 結 (a chosen action that resolves the emotional arc). Prompts aim for 感動 through concrete gestures, changed understanding, and a returning motif rather than sudden tragedy or an explained moral. The final manuscript remains 140–300 characters, including punctuation and excluding whitespace/title; the template fallback also separates these four stages. Existing completed novels are unchanged. Narrative and emotional quality still need human review of new generations.

For Vercel, add `GEMINI_API_KEY` as a secret environment variable for Production, configure an available `GEMINI_MODEL` if necessary, and redeploy. The older booth uses the rule-based fallback if Gemini fails. 第二章 instead displays an error and does not save a template. Previously completed novels are not rewritten.

Never expose the Gemini API key in browser code or in `NEXT_PUBLIC_*` variables.

## Optional story illustrations

Completed novels can generate one illustration after someone presses the button. Cloudflare Workers AI's FLUX.1 Schnell is used; its free allocation is 10,000 Neurons per day (about 230 images at four steps). Exceeding it requires Workers Paid (currently a $5/month minimum) plus usage billing. The current model-rate estimate is about ¥77 per 1,000 images beyond the free allocation, excluding the plan fee; prices and exchange rates can change. Generation is never automatic.

To enable it, add `CLOUDFLARE_ACCOUNT_ID` and a server-side `CLOUDFLARE_API_TOKEN` with Workers AI access to `.dev.vars`. Do not put the token in browser code or share it in chat. If using Supabase, run `supabase/migrations/0002_novel_images.sql` in the project's SQL Editor to create the private image bucket. Local mode uses the existing R2 bucket. Only anonymized story text and the selected profile traits are sent to Cloudflare; visitor names and reception codes are not included. Generated images are stored privately with the novel.

Staff can edit student profiles at `/admin/students`. Set `STUDENT_ADMIN_PASSWORD` in `.dev.vars` to a private password of at least 16 characters. The staff page requires this password to view and update student records; it is held in page memory only. Student profiles use the four categories and choices in the design PDF; visitor profiles retain their existing choices. Saving a student's actual answers removes their temporary-data marker.

## 第二章：レシート印刷

受付で呼び名と4項目を選んでIDを作成し、表示されたQRコードを撮影するか受付コードを控えます。受付では小説作成に進みません。次の来場者には「別の来場者のIDをつくる」を使います。ナビゲーションの「第二章」でQRコードまたは受付コードを読み取り、12ジャンルから選びます。同じ端末で試す場合はID画面の「この端末で第二章を開く」も使えます。

4項目を登録済みの学生だけを対象に、来場者と学生の異なる選択肢を対応づけた特徴と選択ジャンルをもとに3人を推薦します。候補には学生の名前と推薦理由を表示します。3人に満たない場合は、スタッフが学生情報を登録してください。1人を選ぶと、Geminiが選択した特徴とジャンルに基づき、起承転結と題名のある140字以内の掌編を作成します。改行も字数に含みます。長すぎる場合は一度再生成します。APIキーと利用可能なモデルが必要で、利用料金が発生する場合があります。Geminiにはジャンルと選択肢のラベルのみを送り、来場者や学生の名前、IDは送りません。生成に失敗した場合はエラーを表示し、テンプレートを代わりに保存しません。第二章は来場者IDごとに1作品で、保存済みの作品は変更しないため、新しく試すには別のIDが必要です。

学生60人分の回答は現在すべて仮データです。テスト時は第二章の「デモモード」をオンにすると、仮プロフィールも推薦に含まれます。仮の候補と作品には表示が付きます。1つのIDには1作品が保存されるため、試作用IDを使い、本番では実際の回答を登録してデモモードをオフにしてください。スタッフ用の学生プロフィール画面で実際の回答を保存すると、仮データの表示が解除されます。

完成画面ではジャンルに合わせた色、動き、速度で縦書きの文字が順に現れ、転換部分を強調します。演出後は全文を読み返せ、「もう一度見る」で再生できます。「全文を表示」で演出を省略でき、端末の視差効果を減らす設定では全文を直接表示します。動画の生成や音声はありません。表紙画像は料金の注意を確認してから生成します。印刷には表紙画像が必要です。58 mm幅のレシート用紙に、表紙・題名・横書きの本文を片面で続けて印刷します。ギャラリーからの印刷も同じ用紙向けで、表紙の高さは最大44 mmです。印刷ダイアログでレシートプリンターと58 mmのロール紙を選び、倍率100%、ヘッダー・フッターなしに設定してください。用紙の長さ、余白、画像の濃さ、改ページはプリンターやドライバーにより異なるため、本番前に実機で試し刷りしてください。完成画面には、小説を選んだ学生のところに持っていく案内も表示されます。

第二章の完成画面とレシートには、選んだ学生の名前とブース番号を表示します。過去の作品では保存時にブース番号がないため、学生データから取得します。取得できない場合はスタッフに尋ねる案内を表示します。

第二章の完成画面では、思い出を10個の候補から選ぶか、120文字以内で自由に入力して、選んだ学生のプロフィールと合わせた3〜6行のオリジナルの詩をGeminiで生成できます。入力を省略すると、小説と学生のプロフィールをもとに詩を作ります。思い出の入力自体は保存せず、生成した詩を作品と別に保存します。思い出と学生のプロフィールはGeminiに送信され、生成された詩に内容が含まれることがあります。保存済みの詩は同じIDで再表示でき、生成に失敗しても小説はそのまま残ります。詩は、小説とは別のレシートとして印刷できます。Geminiの利用枠を消費します。

第二章の「みんなの小説」には、以前の完成作品と第二章の作品を合わせて表示します。最新12作品を円形に並べ、新しい作品が完成すると約5秒ごとに更新されます。表紙を選ぶと本文と印刷プレビューを開けます。画像が未生成の場合は「表紙準備中」と表示します。表示変更前に作られた第二章の作品には完成時刻が記録されていないため、Supabaseでは来場者IDの作成時刻を代用し、ローカルD1では時刻不明の作品として並べます。

ローカル環境は `Start.command` が新しいD1マイグレーションを適用します。Supabaseを使用する場合は、アプリの `SUPABASE_URL` と同じプロジェクトのSQL Editorで [`0004_second_chapter.sql`](supabase/migrations/0004_second_chapter.sql) を実行してください。表紙生成用の `0002_novel_images.sql` とCloudflare Workers AIの設定も確認してください。既存の小説や画像は削除されません。

## 以前の体験について

以前の小説は保存されていますが、学生の原典データを学生IDから削除したため、以前の出会いブースで新しい出会いを追加することはできません。学生IDは `/?view=students` で確認できます。

## ジャンル、原典、題名の編集

- `lib/story-data.mjs` に20通りの選択と12ジャンルの対応表、学生の発表内容と原典があります。
- `public/art/genres/Novel-Genre-Backgrounds/` に各ジャンル20枚の背景画像があります。来場者コードに応じて同じ小説では同じ画像を表示し、別の来場者には別の画像を選びます。
- `lib/plots.mjs` で各ジャンルの始まり・転換・結末と、作品の問いを表す題名を編集できます。
- `lib/story.mjs` が、最初の一文を作り、訪ねた学生の原典をもとに一文ずつ続きを足します。仕上げでは、来場者と学生の手がかりをまとめ、結末のある一編に整えます。
- 完成本体は題名と空白を除いて140〜300字です。

## Manual startup and tests

```sh
npm ci
npm run build:local
npm run db:local
npm start
```

`node --test tests/story.test.mjs tests/supabase-rest.test.mjs tests/cloudflare-image.test.mjs tests/genre-background.test.mjs` checks the 12 genres, the 60 student IDs, novel composition, storage helpers, and image handling.
