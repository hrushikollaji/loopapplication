# Deploying LOOP (Neon + Vercel)

## 1. Create the database (Neon)
1. Sign up / log in at https://neon.tech and create a new project.
2. In the Neon dashboard, copy two connection strings from the "Connection Details" panel:
   - **Pooled connection** (has `-pooler` in the hostname) → this is your `DATABASE_URL`
   - **Direct connection** (no `-pooler`) → this is your `DIRECT_URL`, used by Prisma Migrate
3. Both need `?sslmode=require` appended if Neon doesn't already include it.

## 2. Push the schema
Locally, with `.env` filled in from step 1:
```bash
npm install
npx prisma generate
npx prisma db push      # or: npx prisma migrate dev --name init, if you want tracked migrations
npm run db:seed         # optional: creates demo admin/analyst/viewer users
```

## 3. Get your AI keys
- **Anthropic**: https://console.anthropic.com → API Keys → create a key → `ANTHROPIC_API_KEY`
- **Voyage AI** (embeddings, used by theme clustering + Ask LOOP's semantic search): https://www.voyageai.com → `VOYAGE_API_KEY`

## 4. Deploy to Vercel
1. Push this repo to GitHub.
2. In Vercel: **Add New → Project**, import the repo. `vercel.json` already declares the Next.js framework and build command, so defaults should just work.
3. Under **Settings → Environment Variables**, add for the Production (and Preview) environment:
   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon pooled connection string |
   | `DIRECT_URL` | Neon direct connection string |
   | `NEXTAUTH_URL` | Your production URL, e.g. `https://loop.yourdomain.com` |
   | `NEXTAUTH_SECRET` | Generate with `openssl rand -base64 32` |
   | `ANTHROPIC_API_KEY` | From step 3 |
   | `CLAUDE_MODEL` | `claude-sonnet-4-5` (or your preferred model) |
   | `VOYAGE_API_KEY` | From step 3 |
4. Deploy. Vercel runs `npm run build`, which runs `prisma generate` before `next build` (see `package.json`'s `build` script) — no separate Prisma build step needed.
5. If this is the first deploy and you haven't run `db push`/`migrate` yet, do that once from your local machine pointed at the same `DATABASE_URL` before (or right after) the first deploy, so the tables exist when the app boots.

## 5. Post-deploy checklist
- [ ] Log in with a seeded demo user (or create your first workspace via `/settings` if you skipped seeding)
- [ ] Upload a small CSV on `/feedback` to confirm the DB write path works end-to-end
- [ ] Run AI classification on a few rows to confirm `ANTHROPIC_API_KEY` is wired correctly
- [ ] Run clustering on `/themes` to confirm `VOYAGE_API_KEY` is wired correctly
- [ ] Ask a question on `/ask-loop` and generate a report on `/reports` to exercise the full pipeline
- [ ] Rotate `NEXTAUTH_SECRET` and re-deploy if it was ever committed anywhere, even briefly

## CI
`.github/workflows/ci.yml` runs on every push/PR to `main`: `prisma validate` → `prisma generate` (against placeholder env vars, no real DB needed for this) → unit tests (`npm test`) → `tsc --noEmit` → `next build`. This catches schema errors, type errors, and build breakage before merge — it does not require a live database or real API keys.
