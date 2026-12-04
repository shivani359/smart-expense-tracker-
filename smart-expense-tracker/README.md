# Smart Expense Tracker Web App

Full-stack personal finance tracker: transactions (manual, CSV, receipt-OCR stub), auto-categorization,
budgets with burn alerts, recurring expenses, multi-currency (static FX stub) and a responsive PWA dashboard.

**Stack:** React (Vite) + Tailwind + Recharts · Node/Express + Prisma + PostgreSQL · JWT · Zod · node-cron · Docker

## Run with Docker (easiest)
```bash
docker compose up --build
# in a 2nd terminal, create tables once:
docker compose exec api npx prisma db push
```
Open http://localhost:5173 and register an account.

## Run locally (no Docker for app code)
```bash
docker compose up db -d
cd apps/api && cp .env.example .env && npm install && npx prisma db push && npm run dev
# new terminal
cd apps/web && cp .env.example .env && npm install && npm run dev
```
Optional recurring/alerts worker: `cd apps/api && npm run worker`
Tests: `cd apps/api && npm test`

## API
| Route | Purpose |
|---|---|
| POST /auth/register, /auth/login | JWT auth |
| GET/POST /categories | categories |
| GET/POST /transactions, DELETE /transactions/:id | paginated list, create (auto-categorize + base currency) |
| GET/POST /budgets | budgets |
| GET/POST /recurring | recurring rules |
| POST /import/csv, /import/ocr | CSV import (columns: date, description, amount, type, currency) / OCR stub |
| GET /reports/summary, /reports/categories, /reports/budgets | dashboard data |
| GET /notifications | budget alerts |

## Folder layout
```
apps/api   Express + Prisma backend
apps/web   React + Tailwind PWA
docker-compose.yml
```
## Notes / next steps
FX rates are a static stub (`apps/api/src/fx.ts`) - swap in a real FX API. OCR is a stub. Add refresh tokens, rate limiting, and more tests.
