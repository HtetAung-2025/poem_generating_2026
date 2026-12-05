# 詩からはじまる、出会い

「克×進」Webデザイン学生展示。

The historical architecture diagrams in [docs/system-flow.md](docs/system-flow.md) describe the retired novel-generation flow.

For the 2026-11-24 live and code-verified working-status audit, see [docs/current-system-status.md](docs/current-system-status.md).

## Run on your Mac

1. Install [Node.js 24 LTS](https://nodejs.org/en/download) for your Mac.
2. Unzip the download and open `Start.command` inside `Novel-for-Mac`. The first run downloads dependencies and creates the local database.
3. Keep Terminal open and go to [http://127.0.0.1:8787](http://127.0.0.1:8787) after the server is ready. Press **Control-C** in Terminal to stop the website.

You can also open Terminal in the extracted folder and run `bash Start.command`. Use **受付・来場者** to create an ID and **第二章** to create a poem with a student.

Next.js uses `.next-native` for generated build files; Vinext uses `.next`. This keeps their incompatible generated route types separate when switching between `npm run build` and `npm run build:cloudflare`.

Saved local visits and poems are stored under `.wrangler/state` in the project folder. Keep that directory to retain them across restarts. A phone needs a shared HTTPS deployment to use its own camera and reach the same app.

## Deploy the website to Vercel

The Vercel deployment runs the Next.js application in Node.js and uses Supabase for persistent visit data and saved media. Cloudflare D1 and R2 bindings are available only in the Cloudflare deployment, so both Supabase settings below are required for the Vercel visitor flow.

Import `HtetAung-2025/Novel-for-Mac` as a Vercel project and use the repository root with the **Next.js** framework preset. The repository's [`vercel.json`](vercel.json) installs the locked dependencies with `npm ci` and builds with `npm run build`.

Add these server-side environment variables in **Vercel → Project Settings → Environment Variables** before deploying:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Yes | Server-side Supabase secret key |
| `GEMINI_API_KEY` | For 第二章 | Gemini poem generation |
| `GEMINI_MODEL` | As needed | Gemini model available to your API key |
| `STUDENT_ADMIN_PASSWORD` | For admin use | At least 16 characters |
| `BOOTH_API_KEY` | For external booth integration | Private random key of at least 32 characters |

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
| `GEMINI_API_KEY` | Required for 第二章 poem generation |
| `GEMINI_MODEL` | Optional model override; use a model available to your API key |
| `STUDENT_ADMIN_PASSWORD` | Enables staff editing; at least 16 characters |
| `BOOTH_API_KEY` | Optional private random key of at least 32 characters for external booth integration |

Keep the existing Supabase tables and storage buckets. Do not commit `.dev.vars` or put server credentials in `NEXT_PUBLIC_*` settings. After deployment, verify `/api/genres`, `/api/students`, and one full visitor flow before sharing the URL with visitors.

## Optional Supabase storage

The app uses local D1 by default. To store student records, visitor records, poems, and genre backgrounds in Supabase:

1. In the Supabase project, apply all SQL files in `supabase/migrations/` in order.
2. Copy `.dev.vars.example` to `.dev.vars` if you have not already. Set `SUPABASE_URL` to the project URL and `SUPABASE_SECRET_KEY` to a server-side **secret** API key. Keep the secret out of browser code and chat.
3. Update the local database with `npm run db:local`. Preview the local-data migration with `npm run supabase:migrate:dry-run`, then run `npm run supabase:migrate` to copy students, visitors and poems from `.wrangler/state`.

The migration does not remove or modify local data. Keep `.wrangler/state` until you have verified the Supabase copy. Once both Supabase settings are present, the app reads and writes Supabase; without them it continues using local D1 and R2. Supabase credentials are only used by the server.


To load the 12 genres and their 240 WebP backgrounds from Supabase, run `supabase/migrations/0003_genre_backgrounds.sql` in the SQL Editor, then run `npm run supabase:genres:sync`. This uploads the local backgrounds to a public Supabase Storage bucket; the app fetches the genre metadata through `/api/genres` and uses the public image URLs. Keep the local files as a fallback.

## Gemini poems

Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `.dev.vars`. The default model is `gemini-3.5-flash-lite`; if it is unavailable to your account, set `GEMINI_MODEL` to an available model supporting structured output. For Vercel, configure these as server-side environment variables and redeploy. If Gemini fails, the flow displays an error and allows a retry.

Never expose the Gemini API key in browser code or in `NEXT_PUBLIC_*` variables.

Staff can edit student profiles at `/admin/students`. Set `STUDENT_ADMIN_PASSWORD` in `.dev.vars` to a private password of at least 16 characters. The staff page requires this password to view and update student records; it is held in page memory only. Student profiles use the four categories and choices in the design PDF; visitor profiles retain their existing choices. Saving a student's actual answers removes their temporary-data marker.

## 第二章：詩のシステム

受付または第二章の「ここでIDをつくる」で呼び名を入力して質問に答えると、回答をもとにGeminiが花言葉を作り、実在する花の候補から花を選んで診断結果に表示します。回答完了時にIDを保存し、生成失敗時は同じIDで再試行します。回答を戻って変更すると、発行前のIDが残ることがあります。QRコードまたは受付コードで「第二章」を開きます。同じ端末ではID画面の「この端末で第二章を開く」も使えます。第二章の共用端末で作成したIDは端末に保存されません。「別のIDを読み取る」で次の来場者に切り替えてください。

説明画面からおすすめ学生3人の名前、花、保存済みの花言葉を表示し、1人を選んで学生時代の思い出を入力します。学生の花は未登録なら推薦時に生成します。花言葉が未生成の場合は「花言葉は準備中です」と表示します。思い出は省略できます。Geminiが来場者と学生の花言葉、および思い出をもとに3〜6行の詩を作ります。未生成の既存IDや学生の花言葉は詩を作るときに生成・保存します。学生の回答を変更した場合は以前の花と花言葉を消し、それぞれ次の推薦時と詩の作成時に再生成します。完成した詩は縦書きで表示され、レシートとして印刷できます。生成に失敗した場合はエラーを表示し、再試行できます。APIキーと利用可能なモデルが必要で、花と花言葉と詩の生成にはそれぞれ利用料金が発生する場合があります。

実際の回答が登録された学生が3人未満の場合は、スタッフが登録するか、テスト時に「デモモード」をオンにしてください。仮プロフィールには表示が付きます。本番では実際の回答を登録し、デモモードをオフにしてください。

花と花言葉の生成には4つの回答、詩の生成には2つの花言葉と思い出がGeminiへ送信されます。名前などの個人情報は思い出に入力しないでください。思い出の入力自体は保存されませんが、保存される詩に内容が含まれることがあります。完成した詩はIDごとに保存され、同じIDで再表示されます。別の詩を作るには別のIDが必要です。完成した詩と来場者の呼び名は、以前の詩も含めて公開ギャラリーに自動的に表示されます。

**データベースの更新（重要）:** [`0006_poem_only.sql`](supabase/migrations/0006_poem_only.sql) とローカルD1の `0004_poem_only.sql` は、以前の第二章に保存された詩を `legacy_poem` に移した後、小説・動画に関する列とそのデータを**永久に削除**します。新旧両方の詩がある場合は両方を残します。小説の閲覧機能は終了し、画像・動画のストレージオブジェクト自体は削除しません。

適用前にSupabaseと `.wrangler/state` をバックアップし、アプリを停止して更新中の書き込みを止めてください。ローカルD1は `npm run db:local` を実行し、Supabaseは対象プロジェクトのSQL Editorで未適用の `supabase/migrations/` を番号順に適用してください。その後、アプリを再ビルド・再デプロイまたは再起動します。マイグレーションと新しいアプリの組み合わせが必要です。実行後はギャラリーで以前の詩と新しい詩を確認してください。

**IDと詩の分離:** 新しい `0007_separate_poems.sql`（Supabase）/ `0005_separate_poems.sql`（D1）はIDを `visits` に残し、詩と更新状態を `poems` に移します。同じIDに新旧両方の詩がある場合も両方を保持します。必ず全アプリを停止し、対象DBをバックアップしてから適用し、新しいアプリをデプロイしてください。旧アプリと新しいDB、または新しいアプリと旧DBを同時に使用しないでください。ID作成、既存QRの読取、詩の再表示とギャラリーを確認してから再開します。ローカルからSupabaseへのコピーで同じコードや詩に異なるデータがある場合は停止します。自動的に上書きしないため、管理者が内容を確認して調整してください。

その後の [`0008_rename_id_and_poems.sql`](supabase/migrations/0008_rename_id_and_poems.sql)（Supabase）/ `0006_rename_id_and_poems.sql`（D1）で、テーブル名を `visits` → `ID`、`poems` → `generated-poems` に変更します。データと関連付けは保持されます。`0007`（D1は `0005`）をまだ適用していない場合は先に適用してください。SQLでこれらの新しい名前を使うときは、大文字とハイフンを保持するため `"ID"`、`"generated-poems"` のように二重引用符で囲みます。

**花言葉:** バックアップ後に [`0009_hanakotaba.sql`](supabase/migrations/0009_hanakotaba.sql)（Supabase）/ `0007_hanakotaba.sql`（D1）を適用し、アプリを再デプロイまたは再起動してください。既存の回答・詩は変更せず、花言葉は必要になるまで空欄です。ローカルD1では学生の花言葉保存用テーブルも作られます。

**花:** バックアップ後に [`0010_flowers.sql`](supabase/migrations/0010_flowers.sql)（Supabase）/ `0008_flowers.sql`（D1）を適用し、アプリを再デプロイまたは再起動してください。既存のSupabaseレコードは `npm run supabase:flowers -- --dry-run` で対象を確認し、`npm run supabase:flowers -- --apply` で未登録の花を生成できます。`.dev.vars` のSupabaseとGeminiの設定が必要です。4つの回答をGeminiへ送信するため料金が発生する場合があります。保存済みの花は上書きせず、途中で失敗した場合は同じコマンドを再実行できます。

### QRと他ブース連携

新しい来場者QRの中身はUTF-8のJSONです：

```json
{"type":"kakushin-visitor","version":1,"code":"AB23456789","name":"呼び名","selections":{"motivation":"...","interest":"...","action":"...","quality":"..."}}
```

`code` が共通ID、`selections` が4項目の保存値です。詩は含みません。QRを見た人は呼び名と回答を読めるため、来場者に注意を伝えてください。古い同一サイトのURL形式QRと受付コードも第二章で引き続き使えます。スキャンした内容は改変できるため、他ブースで正式なデータが必要な場合はQRの `code` でサーバー照会してください。旧URL形式の場合はURLの `code` パラメータを使用してください。スマートフォンや別端末で利用するには全ブースが同じHTTPS上のアプリとDBに接続する必要があります。localhostは他端末から利用できません。

外部ブースのサーバーは `POST /api/booth/visitor` に `Authorization: Bearer <BOOTH_API_KEY>` と `Content-Type: application/json`、本文 `{"code":"AB23456789"}` を送ります。成功時は `{"visitor":{"code":"...","name":"...","selections":{...}}}` を返します。無効なキーは401、入力不正は400、IDなしは404、キー未設定は503です。`BOOTH_API_KEY` は32文字以上のランダムな専用秘密値をサーバー環境と外部ブースのサーバーのみに設定し、ブラウザーやQRに含めないでください。Supabaseのキーは渡さないでください。HTTPSを使い、外部ブース側で適切なアクセス制限とログの機密管理を行ってください。既存のアプリ用ID照会はコードを知る利用者向けの別APIであり、このキーによって保護されるわけではありません。

IDのQRは画面に表示されます。USBへの直接印刷はプリンター機種と対応方法が決まってから追加します。

**以前の詩の題名:** 題名が未保存の詩は「題名を準備中」と表示されます。Supabaseを使用する管理者は、`.dev.vars` の `SUPABASE_URL`、`SUPABASE_SECRET_KEY`、`GEMINI_API_KEY` が対象環境のものか確認してから `npm run supabase:poem-titles` を一度実行してください。保存済みの詩をGeminiに送信するため料金が発生する場合があります。登録済みの来場者・学生の名前は送信前に置換しますが、詩に含まれるその他の個人情報は自動的に除去されません。失敗時はエラーを確認して再実行できます。既に題名がある詩は再生成されません。ローカルD1用の一括処理はありません。

## 以前の体験について

小説の生成と閲覧は終了しました。学生IDは `/?view=students` で確認できます。

## Manual startup and tests

```sh
npm ci
npm run build:local
npm run db:local
npm start
```

`node --test tests/story.test.mjs tests/supabase-rest.test.mjs tests/cloudflare-image.test.mjs tests/genre-background.test.mjs` checks the 12 genres, the 60 student IDs, novel composition, storage helpers, and image handling.
