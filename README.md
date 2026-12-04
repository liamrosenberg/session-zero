# Session Zero

A personal, local-first D&D 5e character sheet web app supporting both **2014 (`PHB`)** and **2024 (`XPHB`)** rulesets. Built as a pure static SPA for **Cloudflare Pages** with **Supabase** character persistence (and automatic `localStorage` fallback).

## Quick Start

```bash
npm install
npm run dev
```

The app ships with a lightweight core starter dataset in `public/data/` so you can run it immediately.

## Full 5etools Data Ingestion

1. Clone `5etools-src` into the workspace root (already gitignored):
   ```bash
   git clone --depth 1 https://github.com/5etools-mirror-3/5etools-src.git 5etools-src
   ```
2. Run the ingestion script:
   ```bash
   npm run ingest
   ```

`scripts/ingest.ts` resolves `_copy` inheritance (including `_mod` and `_preserve`), strips/converts `{@tag ...}` markup into clean text, tags each record as `2014` or `2024`, and outputs split JSON files into `public/data/` (`classes.json`, `backgrounds.json`, `feats.json`, `spells.json`, `optionalfeatures.json`, and `manifest.json`) well under Cloudflare Pages' 25 MiB per-file limit.

## Supabase Persistence Setup

1. Run [`supabase/schema.sql`](supabase/schema.sql) in your Supabase SQL Editor to create the `characters` table (`id uuid`, `name text`, `data jsonb`, `updated_at timestamptz`).
2. Copy `.env.example` to `.env` and fill in:
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
3. When either env var is omitted, Session Zero automatically uses `localStorage`.

## Cloudflare Pages Deployment

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- SPA fallback is preconfigured via `public/_redirects`.
