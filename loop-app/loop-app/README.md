# LOOP – AI Customer Feedback Intelligence Platform

An enterprise-grade customer feedback platform built with modern web technologies.

**Tech Stack:** Next.js 14 (App Router) + TypeScript + Tailwind CSS + Prisma + PostgreSQL + NextAuth.js + Anthropic Claude API

See **ROADMAP.md** for the day-by-day build log and **DEPLOYMENT.md** for complete Neon + Vercel deployment guide.

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Set up environment
cp .env.example .env.local
# Edit .env.local with your credentials:
#   - DATABASE_URL (Neon Postgres or Supabase)
#   - NEXTAUTH_URL (http://localhost:3000 for dev)
#   - NEXTAUTH_SECRET (generate with: openssl rand -base64 32)
#   - ANTHROPIC_API_KEY (from console.anthropic.com)
#   - VOYAGE_API_KEY (from voyageai.com) — OR —
#   - PG_VECTOR (if using pgvector instead)

# Initialize database
npx prisma generate
npm run db:push          # or `npm run db:migrate` for dev migrations
npm run db:seed          # optional: seed demo data

# Start development server
npm run dev              # http://localhost:3000
```

## 🧪 Testing & Quality

```bash
npm test                    # Vitest — run all unit tests
npx tsc --noEmit           # TypeScript type-checking
npm run build              # Full Next.js + Prisma build
npm run lint               # ESLint
```

CI/CD pipeline (`.github/workflows/ci.yml`):
- Runs tests, type-check, Prisma validation, and production build on every push to `main`
- Blocks merge if any check fails

## 📚 Architecture & Core Components

### Tech Stack Overview

| Layer | Tech | Purpose |
|-------|------|---------|
| **Frontend** | Next.js 14 App Router | Server & client components, routing, SSR |
| **Language** | TypeScript | Type safety across full stack |
| **Styling** | Tailwind CSS | Utility-first, responsive UI |
| **Backend** | Next.js API Routes | Serverless REST endpoints |
| **Database** | PostgreSQL | Relational, multi-tenant data integrity |
| **ORM** | Prisma | Type-safe queries, migrations, schema |
| **Auth** | NextAuth.js (Auth.js) | Sessions, JWT, Prisma adapter, RBAC |
| **AI/LLM** | Anthropic Claude API<br>(claude-sonnet-4-6) | Classification, summarization, Q&A (RAG) |
| **Embeddings** | Voyage AI *or* pgvector | Semantic search, theme clustering |
| **Viz** | Recharts | Dashboard charts & analytics |
| **Validation** | Zod | Runtime schema validation (API boundary) |
| **Testing** | Vitest | Unit tests, role/permissions tests |
| **Deployment** | Vercel + Neon/Supabase | One-command deploys, managed Postgres |

### Core Schema
Located in `prisma/schema.prisma`:
- **Workspace** – multi-tenant root entity
- **User** – accounts with workspace memberships
- **Membership** – join table with per-workspace roles (Admin, Analyst, Viewer)
- **Feedback** – customer feedback with AI classification (sentiment, theme, feature area)
- **Theme** – customer-facing themes/topics (e.g., "Pricing", "UX")
- **FeedbackTheme** – many-to-many with relevance scores (clustering results)
- **Embedding** – vector storage for each feedback item
- **Report** – Voice of Customer reports with PDF export

NextAuth models (Account, Session, VerificationToken) auto-created via Prisma adapter.

### Authentication & Authorization
- **Login:** Email + password (credentials provider) or OAuth
- **Session Strategy:** JWT (stateless, scales with Vercel)
- **Per-Workspace RBAC:**
  - **Admin** – manage workspace, members, delete feedback
  - **Analyst** – full feedback CRUD, CSV upload, AI operations, report generation
  - **Viewer** – read-only: dashboard, search, Ask LOOP
- **Enforcement:** `requireWorkspaceAccess(workspaceId, role)` guard on every API route

### AI Capabilities
**Claude API** (claude-sonnet-4-6):
1. **Classify Feedback** – structured JSON output (sentiment, theme, feature area, summary)
2. **Ask LOOP** – RAG query over feedback (grounded, never hallucinates)
3. **Generate Reports** – Voice of Customer insights, PDF export

**Embeddings & Search:**
- Primary: **Voyage AI** (fast, cost-effective, recommended by Anthropic)
- Alternative: **pgvector** (self-hosted PostgreSQL extension)
- Used for: theme clustering, semantic similarity, Ask LOOP retrieval

### Project Structure
```
loop-app/
├── app/                          # Next.js App Router
│   ├── (auth)/                   # Public route group
│   │   ├── login/page.tsx
│   │   └── signup/page.tsx
│   ├── (dashboard)/              # Protected route group (requires auth)
│   │   ├── layout.tsx            # Main dashboard layout + nav
│   │   ├── dashboard/page.tsx    # Overview, sentiment charts
│   │   ├── ask-loop/page.tsx     # RAG Q&A interface
│   │   ├── feedback/page.tsx     # Feedback explorer
│   │   ├── reports/page.tsx      # Voice of Customer reports
│   │   ├── settings/page.tsx     # Workspace + user settings
│   │   └── themes/page.tsx       # Theme management
│   ├── api/                      # Serverless API routes
│   │   ├── auth/[...nextauth]/   # NextAuth.js endpoints
│   │   ├── feedback/             # Feedback CRUD + AI ops
│   │   ├── themes/               # Theme clustering
│   │   ├── reports/              # Report generation
│   │   ├── workspaces/           # Workspace CRUD
│   │   └── ask-loop/             # RAG endpoint
│   ├── layout.tsx                # Root layout (providers, fonts)
│   ├── page.tsx                  # Home/landing
│   └── global-error.tsx          # Error boundary
├── components/
│   ├── ui/                       # Reusable UI (Spinner, Toast, etc.)
│   ├── dashboard/                # Dashboard-specific components
│   ├── feedback/                 # Feedback explorer components
│   ├── nav/                      # Navigation + workspace switcher
│   ├── reports/                  # Report components
│   ├── settings/                 # Settings forms
│   ├── themes/                   # Theme explorer
│   └── ask-loop/                 # Chat interface components
├── lib/
│   ├── auth.ts                   # NextAuth config + JWT callbacks
│   ├── rbac.ts                   # Role-based access control
│   ├── prisma.ts                 # Prisma client (singleton)
│   ├── claude.ts                 # Claude API wrappers
│   ├── embeddings.ts             # Voyage AI + pgvector support
│   ├── search.ts                 # Semantic search + clustering
│   └── pdf.ts                    # Report PDF generation
├── prisma/
│   ├── schema.prisma             # Full data model
│   └── seed.ts                   # Demo data seeder
├── types/
│   └── next-auth.d.ts            # NextAuth type augmentations
├── tests/
│   ├── rbac.test.ts              # Permission tests
│   ├── embeddings.test.ts        # Cosine similarity tests
│   └── pdf.test.ts               # PDF rendering tests
├── .env.example                  # Environment template
├── .github/workflows/ci.yml      # GitHub Actions (test, build, deploy)
├── tailwind.config.ts            # Tailwind CSS config
├── tsconfig.json                 # TypeScript config
├── next.config.js                # Next.js config
├── vercel.json                   # Vercel deployment config
├── package.json
└── README.md                     # This file
```

## 🚢 Deployment

### Prerequisites
- **Hosting:** Vercel account
- **Database:** Neon or Supabase PostgreSQL (free tier available)
- **Secrets:** ANTHROPIC_API_KEY, VOYAGE_API_KEY (if using), NEXTAUTH_SECRET

### Quick Deploy to Vercel
1. Push to GitHub
2. Import project in Vercel dashboard
3. Set environment variables (DATABASE_URL, DIRECT_URL, NEXTAUTH_URL, NEXTAUTH_SECRET, ANTHROPIC_API_KEY, VOYAGE_API_KEY)
4. Deploy!

See **DEPLOYMENT.md** for detailed walkthrough with screenshots.
