# FishTokri Admin

Operations console for the FishTokri seafood distribution network.

## Stack
- **Frontend:** React 19, Vite 7, TailwindCSS 4, TanStack Query v5, Wouter routing, shadcn/ui (Radix UI)
- **Backend:** Express 5, MongoDB (Mongoose), Zod validation, Pino logging
- **Monorepo:** pnpm workspaces (`pnpm-workspace.yaml`)
- **Shared packages:** `lib/api-client-react`, `lib/api-zod`, `lib/db`

## How to run on Replit

Install dependencies once, then start both workflows:

| Workflow | Command | Port |
|---|---|---|
| **Start API** | `pnpm install --frozen-lockfile && cd artifacts/api-server && pnpm run build && cd ../.. && PORT=8080 node --enable-source-maps scripts/run-api.mjs` | 8080 |
| **Start Frontend** | `pnpm install --frozen-lockfile && cd artifacts/fishtokri-admin && PORT=5000 BASE_PATH=/ pnpm run dev` | 5000 |

The frontend proxies `/api` requests to the API at port 8080 (configured in `vite.config.ts`).

## Required secrets
| Secret | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `SESSION_SECRET` | Express session signing |
| `QZ_CERTIFICATE` | QZ Tray printing |
| `QZ_PRIVATE_KEY` | QZ Tray printing |

`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `WABA_API_KEY`, `WABA_PHONE_ID`, and
`CUSTOMER_EXPORT_PASSWORD` enable their respective integrations and protected export.
`BASE_URL` is optional and controls absolute URLs returned by image uploads.

## Project structure
```
artifacts/
  api-server/       # Express API (build → dist/index.mjs)
  fishtokri-admin/  # React + Vite admin dashboard
  mockup-sandbox/   # Component prototyping (design only)
lib/
  api-client-react/ # Shared React Query hooks
  api-zod/          # Shared Zod schemas
  db/               # DB utilities
scripts/
  dev.sh            # Waits for API health before starting frontend
```

## Notes
- The API has **no watch mode** — after editing `api-server/src/`, restart the `Start API` workflow to rebuild and reload.
- Login requires user accounts seeded in MongoDB (`hub_users` collection).

The login screen is served at `/` with account type selection (Master Admin / Super Hub /
Sub Hub / Delivery Partner). Users must exist in the `hub_users` MongoDB collection.

## User preferences
