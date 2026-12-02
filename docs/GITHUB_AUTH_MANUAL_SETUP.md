# GitHub OAuth manual setup

Perform these steps before a production login test. Keep secret values out of issues, commits and screenshots.

## Completed Locally vs. Manual Tasks Remaining

- **Already completed in code & verified locally**: `server/auth.mjs` (S256 PKCE, `GETDEL` state, AES-256-GCM tokens, `HttpOnly`/`SameSite=Lax`/`Secure` cookies, CSRF origin/header checks), `server/github-client.mjs`, `api/index.mjs`, `vercel.json`, `threshold.ts` UI + `?auth=denied` handling, 93 Vitest tests, TypeScript check, Vite build, and 11 Playwright E2E checks.
- **Manual tasks remaining (require your accounts/credentials)**:

| Task | Website URL | Navigation Path | Exact Field Name(s) | Required Value / Source | Mandatory / Optional | Expected Result & How to Verify |
| --- | --- | --- | --- | --- | --- | --- |
| 1. Production OAuth App | `https://github.com/settings/developers` | OAuth Apps → New OAuth App | `Application name`, `Homepage URL`, `Authorization callback URL` | `Vigilwick`, `https://vigilwick.vercel.app/`, `https://vigilwick.vercel.app/api/auth/github/callback` | Mandatory | Client ID & Client Secret generated; confirm callback URL has no wildcard. |
| 2. Upstash Redis | `https://console.upstash.com/` | Redis → Create Database → REST API tab | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | HTTPS REST URL & Bearer token from Upstash (free tier) | Mandatory | Database created; supports `GETDEL` and `SET ... EX`. |
| 3. Local Secrets | Local terminal | Run Node crypto command twice | `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY` | Output of `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` (64 hex chars each, distinct) | Mandatory | Two distinct 64-hex strings stored in password manager / Vercel only. |
| 4. Vercel Env Vars | `https://vercel.com/dashboard` | Vigilwick → Settings → Environment Variables | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, `APP_URL`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Values from steps 1–3; `APP_URL=https://vigilwick.vercel.app`; `GITHUB_CALLBACK_URL=https://vigilwick.vercel.app/api/auth/github/callback` | Mandatory | Saved for Production (no `VITE_` prefix); `GET /api/auth/session` returns `configured: true`. |
| 5. Service Token | `https://github.com/settings/personal-access-tokens/new` | Fine-grained tokens → Generate | `GITHUB_TOKEN` | Read-only public repository PAT | Optional | Guest requests use 5,000/hr allowance; verified via `/api/health` (`githubAuthenticated: true`). |
| 6. Redeploy & Live Test | `https://vigilwick.vercel.app/` | Vercel → Deployments → Redeploy, then open URL | — | Approved git push + Redeploy | Mandatory | **Continue with GitHub** completes OAuth, shows `@username`, persists on refresh, and disconnects cleanly. |

---

## Step-by-Step Instructions

1. Open [GitHub Developer settings](https://github.com/settings/developers) → **OAuth Apps** → **New OAuth App**. Enter **Vigilwick** as the application name, `https://vigilwick.vercel.app/` as Homepage URL, and `https://vigilwick.vercel.app/api/auth/github/callback` as Authorization callback URL. Register the app. Disable callback wildcard matching if offered. The app details page displays a Client ID.
2. In that OAuth app's settings, select **Generate a new client secret**. Copy it once into a password manager. Do not add extra permissions or request scopes. The final callback route is exactly `/api/auth/github/callback`.
3. At [Upstash Console](https://console.upstash.com/) → **Redis** → **Create Database**, create a Redis database in an appropriate region. Inspect its **REST API** tab. Obtain the HTTPS REST URL and REST token. Verify the database supports `GETDEL` and `SET` with `EX`. This is additional infrastructure; review its plan before creating it. A compatible Redis REST endpoint works as well.
4. Generate two **different** secrets locally with Node, each in a separate command: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Save the first as `SESSION_SECRET` and the second as `TOKEN_ENCRYPTION_KEY`. The latter must be exactly 64 hexadecimal characters. Do not paste them into chat or source files.
5. Open [Vercel Dashboard](https://vercel.com/dashboard) → **Vigilwick project** → **Settings** → **Environment Variables**. Add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, `APP_URL`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` for Production. Use the callback and APP_URL values shown above; enter secret values from steps 1–4. Optional `GITHUB_TOKEN` is a separate service credential. Do not use `VITE_` prefixes.
6. Optional service credential: [GitHub fine-grained tokens](https://github.com/settings/personal-access-tokens/new) → create a token for the dedicated service account, choose only the repository access necessary for public analysis and read-only repository metadata, contents, issues and pull requests. Add it as server-side `GITHUB_TOKEN` in Vercel. Leave it empty if not needed. Never use an AI provider key here.
7. For local development, create a **separate** GitHub OAuth app in the same GitHub settings. Set Homepage URL to `http://127.0.0.1:5173/` and callback to `http://127.0.0.1:5173/api/auth/github/callback`. Create `Vigilwick/.env.local` from `.env.example` and set `APP_URL=http://127.0.0.1:5173`, matching `GITHUB_CALLBACK_URL`, local OAuth Client ID/secret, Redis REST URL/token and the two local secrets. Start `npm ci`, `npm run server`, then `npm run dev -- --host 127.0.0.1` in a second terminal. Open `http://127.0.0.1:5173/`. Vite proxies API calls to port 8787. Do not share local and production OAuth credentials.
8. Once you approve publishing the reviewed code, commit/push it through your normal Git workflow, then open Vercel Dashboard → **Vigilwick** → **Deployments** → **Redeploy** and confirm the production deployment succeeded. The project should use Vite build `npm run build` and output directory `dist`; Vercel discovers `api/index.mjs` as a Node function.
9. In a private browser window, visit `https://vigilwick.vercel.app/`. Choose **Continue with GitHub**, confirm GitHub shows public information only, grant access, and check that the username and avatar appear. Refresh to check persistence. Analyze a public repository as connected user. Check the live rate count; sign out, analyze as guest, reconnect, and disconnect. Inspect GitHub → **Settings** → **Applications** → **Authorized OAuth Apps** to confirm the app's grant/token status. Deny authorization in a separate attempt to check the error path.
10. To rotate secrets, generate replacements, update Vercel Environment Variables and redeploy. Rotating `SESSION_SECRET` invalidates session lookups; rotating `TOKEN_ENCRYPTION_KEY` makes existing encrypted tokens unreadable. For client secret rotation, generate a new client secret in GitHub OAuth App settings, update Vercel and redeploy before deleting the old secret. To revoke a compromised service token, delete it in GitHub token settings, remove/replace `GITHUB_TOKEN` in Vercel and redeploy.

## Troubleshooting

- **GitHub sign-in is not configured**: check all eight required environment variables and the exact 64-character encryption key, then redeploy.
- **Redirect mismatch**: ensure APP_URL has no path, the callback matches the GitHub OAuth app and Vercel setting exactly, and wildcard callback matching is disabled.
- **Invalid or expired authorization**: start a fresh login in the same browser within ten minutes; ensure cookies are enabled and Redis REST supports atomic `GETDEL`.
- **Guest works but session fails**: verify Redis REST URL/token and that Vercel can reach the store.
- **GitHub authorization failed**: check Client ID/secret and whether an older authorization granted extra scopes. Revoke the prior grant and retry with a new OAuth app.
- **Rate limit**: check `/api/github/rate-limit` while connected and wait until GitHub's reported reset time; a service token must be valid and restricted to public data.
- **Disconnect fails**: verify the OAuth app credentials still match the token; the local session is preserved so you can retry. You can revoke from GitHub Settings → Applications → Authorized OAuth Apps.
