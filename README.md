# Social + Commerce Platform — Phase 1

A production-grade social + commerce platform ("Instagram + Etsy + Fiverr"). Every profile can post, connect, and transact — without leaving the app.

---

## Quick Start (< 10 minutes, fully offline after first build)

**Prerequisites:** Docker Desktop, Docker Compose v2, Git.

```bash
# 1. Clone and enter the repo
git clone <repo-url>
cd social-commerce-platform

# 2. Configure environment
cp .env.example .env
# (Optional) Edit .env to change ports or secrets

# 3. Build and start all services
docker compose up -d --build

# 4. Wait for all services to be healthy
docker compose ps

# 5. Seed the database with 1,000 users + realistic data
docker compose exec backend npm run seed

# 6. Open the app
open http://localhost:3000
# API docs available at http://localhost:4000/api/docs
```

---

## Architecture

| Service | Image | Port | Description |
|---|---|---|---|
| `frontend` | Node (Vite) | 3000 | React + TypeScript + Tailwind UI |
| `backend` | Node (NestJS) | 4000 | REST API + WebSocket |
| `worker` | Node | — | Background job processor (BullMQ) |
| `postgres` | PostgreSQL 16 | 5432 | Primary database |
| `redis` | Redis 7 | 6379 | Cache, queues, rate limiting |
| `nginx` | Nginx | 80 | Reverse proxy |

**Media storage:** Files are stored on a local Docker named volume (`media_data`) mounted into the backend at `/app/media`. Organized as `/media/users/<id>/` and `/media/posts/<id>/`. No cloud storage — fully offline.

---

## Commands

```bash
# Start (background)
docker compose up -d

# View logs
docker compose logs -f backend
docker compose logs -f frontend

# Seed database (1,000 users + 5,000 posts + 500 businesses + 2,000 transactions)
docker compose exec backend npm run seed

# Integration tests (runs against live containers)
docker compose exec backend npm run test:integration

# Load test (1,000 concurrent users via k6)
docker compose run --rm k6 run /scripts/load-test.js

# Stop
docker compose down

# Full reset (removes DB data and media)
docker compose down -v
```

---

## Environment Variables

See [.env.example](.env.example) for all required variables. Key ones:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | Access token signing secret |
| `JWT_REFRESH_SECRET` | Refresh token signing secret |
| `MEDIA_STORAGE_PATH` | Absolute path inside backend container for media |
| `STRIPE_SECRET_KEY` | Stripe sandbox secret key |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth |

---

## Project Structure

```
social-commerce-platform/
├── backend/            # NestJS REST API + WebSocket server
│   └── src/
│       ├── modules/    # Feature modules (auth, users, posts, etc.)
│       ├── common/     # Shared utilities (audit, storage, guards)
│       └── database/   # Entities, migrations, seeds
├── frontend/           # React + TypeScript + Vite + Tailwind
│   └── src/
│       ├── pages/      # Route-level page components
│       ├── components/ # Reusable UI components
│       ├── api/        # API client (React Query + axios)
│       └── store/      # Zustand state management
├── worker/             # BullMQ job processors
├── nginx/              # Reverse proxy config
├── scripts/            # k6 load tests, DB verify scripts
└── docker-compose.yml
```

---

## Data Model Conventions

Every table includes:
- `id` UUID primary key
- `created_at`, `updated_at` timestamps
- `created_by`, `updated_by` user ID references
- `deleted_at` soft-delete timestamp (never hard-delete user data)
- `version` optimistic lock counter

Every write (create/update/soft-delete) emits an `audit_log` record in the same transaction: `actor_id`, `action`, `entity_type`, `entity_id`, `before_state`, `after_state`, `ip_address`, `timestamp`.

---

## API Documentation

Swagger UI: `http://localhost:4000/api/docs`  
OpenAPI JSON: `http://localhost:4000/api/docs-json`

---

## Roadmap Placeholders (Coming Soon)

- Phase 2 — Marketplace Commission Tools
- Phase 3 — Pro Tier (advanced analytics, no ads)
- Phase 4 — Advertising Manager
- Phase 5 — Trend Insights (B2B data)
