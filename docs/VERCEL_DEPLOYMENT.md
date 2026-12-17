# Deploying CareerSync Backend on Vercel

This guide documents how the CareerSync Express + TypeScript + Prisma backend is prepared for **Vercel Serverless Functions**, **which components were detached** (left intact in code without being invoked at runtime), and **how to deploy or re-attach them later**.

---

## 1. What Was Detached (Code Preserved, Not Invoked)

Per your request, no source files were deleted. The following modules remain in the repository so you can re-attach them later (e.g. for Docker, a VPS, or once external stores like Redis are added), while their runtime invocations were detached for Vercel compatibility:

| Component                                                                                                       | Preserved Source File(s)                                                        | Detached From                                                                                                                                                                                                                                   | Why Detached on Vercel                                                                                                                                                                            | Current Runtime Fallback                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HTTP Request Logger (`createHttpLogger`)**                                                                    | [requestContext.middleware.ts](../src/middlewares/requestContext.middleware.ts) | [app.ts](../src/app.ts)                                                                                                                                                                                                                         | `pino-http` / `pino` uses `worker_threads` / `thread-stream` internals and buffered async stdout that can fail in serverless bundles or drop logs when a function freezes right after responding. | `attachRequestId` was split into [requestId.middleware.ts](../src/middlewares/requestId.middleware.ts) (zero Pino dependency; `X-Request-Id` header on every request/response). |
| **Pino Logger (`getLogger`) & Prisma Event Hooks**                                                              | [logger.ts](../src/utils/logger.ts)                                             | [error.middleware.ts](../src/middlewares/error.middleware.ts), [database.ts](../src/config/database.ts), [email.provider.ts](../src/modules/auth/providers/email.provider.ts), [sms.provider.ts](../src/modules/auth/providers/sms.provider.ts) | Avoids bundling/spawning Pino transports inside serverless lambdas; ensures error logs flush synchronously before the lambda suspends.                                                            | Uses standard `console.error` / `console.warn`, which Vercel captures directly in Runtime Logs. (`prisma.$on('error' \| 'warn')` event listeners are also detached.)            |
| **In-Memory Rate Limiters (`apiRateLimiter`, `authRateLimiter`, `otpSendRateLimiter`, `otpVerifyRateLimiter`)** | [rateLimit.middleware.ts](../src/middlewares/rateLimit.middleware.ts)           | [app.ts](../src/app.ts), [auth.routes.ts](../src/modules/auth/auth.routes.ts)                                                                                                                                                                   | `express-rate-limit` defaults to an in-memory `MemoryStore` tied to a single process, which resets on cold starts and is not shared across concurrent serverless invocations.                     | **Database-backed OTP cooldown & sliding-window limits remain active** in `AuthService` (`careersync_auth.otp_verifications` in PostgreSQL).                                    |
| **Long-Lived Server Bootstrap (`app.listen`, `SIGTERM`/`SIGINT` handlers)**                                     | [server.ts](../src/server.ts)                                                   | Vercel runs [app.ts](../src/app.ts) (`export default app`) instead of `server.ts`                                                                                                                                                               | Vercel manages HTTP sockets, scaling, and container shutdown itself; calling `app.listen()` or `process.exit()` in a serverless entrypoint breaks deployments.                                    | Local/VPS workflows (`npm run dev`, `npm start`) still use `src/server.ts` unchanged.                                                                                           |

---

## 2. Vercel-Specific Adjustments Kept Active

- **Default Express Export ([src/app.ts](../src/app.ts)):** Exports the Express `app` instance as `export default` (when `NODE_ENV !== 'test'`) alongside the named `createApp()` factory for tests and `src/server.ts`. Vercel's Express preset automatically detects `src/app.ts`.
- **Serverless-Friendly Pool Sizing ([src/config/database.ts](../src/config/database.ts)):** Caches the `pg.Pool` + `PrismaClient` singleton on `globalThis` and lowers `max` pool connections (`5` when `process.env.VERCEL` is set, `20` otherwise) with `10s` idle/connect timeouts so concurrent serverless functions do not exhaust Supabase's pooler.
- **Prisma Build Hooks ([package.json](../package.json) & [prisma.config.ts](../prisma.config.ts)):**
  - `postinstall` runs `prisma generate`.
  - `build` runs `prisma generate && tsc -p tsconfig.build.json`.
  - `prisma.config.ts` only attaches `datasource` when `DIRECT_URL` or `DATABASE_URL` is defined, so `prisma generate` succeeds during `npm install` even before runtime database env vars are evaluated.
- **Minimal [vercel.json](../vercel.json):** Included at `backend/vercel.json` with schema validation and zero-config Express routing.

---

## 3. Step-by-Step Vercel Deployment

### Step 1: Run Prisma Migrations First (Locally or CI)

Vercel's runtime builds the Prisma Client (`prisma generate`), while schema migrations should be applied against Supabase's **session-mode direct URL** (`DIRECT_URL`, port `5432`):

1. Put your real Supabase password into `backend/.env` (`DATABASE_URL` with port `6543?pgbouncer=true` and `DIRECT_URL` with port `5432`).
2. Run:
   ```bash
   npm run prisma:migrate:deploy
   ```

### Step 2: Configure the Vercel Project

1. Push your repository to GitHub/GitLab/Bitbucket (or deploy with `vercel` CLI from inside `backend/`).
2. In the Vercel Dashboard, import the repository and set **Root Directory** to `backend`.
3. Set **Framework Preset** to **Express** (or leave auto-detected).
4. Add the following **Environment Variables** in **Project Settings -> Environment Variables**:

| Variable                                                                 | Required         | Value / Notes                                                                                                                                          |
| ------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                                               | Yes              | `production`                                                                                                                                           |
| `DATABASE_URL`                                                           | Yes              | Supabase **Transaction Pooler** URI (`...:6543/postgres?pgbouncer=true`)                                                                               |
| `DIRECT_URL`                                                             | Recommended      | Supabase **Session Pooler** URI (`...:5432/postgres`) for migration CLI usage                                                                          |
| `JWT_SECRET`                                                             | Yes              | Random secret >= 32 characters                                                                                                                         |
| `JWT_ACCESS_EXPIRES_IN`                                                  | Recommended      | `15m`                                                                                                                                                  |
| `JWT_REFRESH_EXPIRES_IN`                                                 | Recommended      | `7d`                                                                                                                                                   |
| `CLIENT_URL`                                                             | Yes              | Allowed origin(s) for Flutter Web / browser clients (no `*` allowed in `production`, e.g. `https://app.careersync.in`)                                 |
| `GOOGLE_CLIENT_ID`                                                       | For Google Login | Web OAuth 2.0 Client ID matching Flutter `serverClientId`                                                                                              |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | For Email OTP    | SMTP credentials (required when `NODE_ENV=production` to send real emails; otherwise `/auth/email/send-otp` returns `503 EMAIL_PROVIDER_UNCONFIGURED`) |
| `SMS_PROVIDER_API_KEY`, `SMS_PROVIDER_URL`, `SMS_PROVIDER_SENDER_ID`     | For Phone OTP    | SMS HTTP endpoint & key (required when `NODE_ENV=production`; otherwise `/auth/phone/send-otp` returns `503 SMS_PROVIDER_UNCONFIGURED`)                |

> **Tip for early testing on Vercel before configuring SMTP/SMS:**
> If you want to test OTP endpoints in a Preview deployment before connecting a real SMTP/SMS provider, set `NODE_ENV=development` on the **Preview** environment (not Production) so unconfigured email/SMS calls return `200` and print the OTP to Vercel Runtime Logs instead of throwing `503`.

### Step 3: Verify Deployment

Once deployed to `https://<your-project>.vercel.app`:

```bash
curl https://<your-project>.vercel.app/api/v1/health
```

Expected `200 OK`:

```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "ok",
    "database": "connected",
    "timestamp": "..."
  }
}
```

And in Postman (`CareerSync - Local` environment), duplicate the environment for Vercel and update `baseUrl` to `https://<your-project>.vercel.app`.

---

## 4. How to Re-Attach Detached Features Later

- **Re-attach Pino logger (for VPS / Docker / non-serverless Node):**
  1. Re-enable `app.use(createHttpLogger())` in [src/app.ts](../src/app.ts) (from [src/middlewares/requestContext.middleware.ts](../src/middlewares/requestContext.middleware.ts)).
  2. Replace `console.error` / `console.warn` calls with `getLogger()` (from [src/utils/logger.ts](../src/utils/logger.ts)) in `error.middleware.ts`, `database.ts`, `email.provider.ts`, and `sms.provider.ts`.
- **Re-attach HTTP Rate Limiting:**
  - For a single stateful server (VPS/Docker): re-attach `apiRateLimiter` in [src/app.ts](../src/app.ts) and `authRateLimiter` / `otpSendRateLimiter` / `otpVerifyRateLimiter` in [src/modules/auth/auth.routes.ts](../src/modules/auth/auth.routes.ts).
  - For serverless Vercel production: pair `express-rate-limit` with an external store (such as Upstash Redis / `rate-limit-redis`) or Vercel WAF rate limiting rules before re-attaching.
