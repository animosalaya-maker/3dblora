# BELORA security and capacity baseline

## Capacity target

Initial planning target: 1,000 concurrent authenticated users performing normal dashboard and project CRUD actions. This is not a measured guarantee. Validate with realistic load tests before launch.

## Architecture

Browser -> CDN/WAF -> stateless Next.js replicas -> Upstash Redis (distributed rate limits)
                                            -> pooled PostgreSQL
                                            -> private object storage
                                            -> background workers for AI and CAD exports

- PostgreSQL is the system of record. Use managed hosting, TLS, encrypted backups, point-in-time recovery, monitoring, and private networking.
- Use the provider's pooled runtime URL. Keep a separate direct connection for migrations when required.
- Never open one DB connection per user. Size the pool and app replicas together against the database connection budget.
- Large CAD files and exports belong in private object storage; keep metadata and object keys in PostgreSQL.
- Run long AI/CAD tasks in background workers, not in web request handlers.

## Implemented in this repository

- PostgreSQL Prisma schema and initial SQL migration.
- Argon2id password hashing in registration/login handlers.
- Random opaque session tokens; only SHA-256 token hashes are stored in the database.
- HttpOnly, SameSite=Lax session cookie; Secure is enabled in production.
- Session expiry and server-side revocation on logout.
- Authenticated project API with owner-scoped reads, updates, and deletes.
- Zod request validation and bounded project list results.
- Same-origin checks on cookie-authenticated state-changing endpoints; production requires the canonical APP_ORIGIN value.
- Role-protected administrator overview endpoint.
- Distributed Upstash sliding-window rate limits for authentication, project APIs, and administrator account changes (30 admin actions/minute per admin account).
- Production auth, project, and administrator writes fail closed if Redis rate-limit credentials are missing.
- Environment template contains placeholders only.

## Required before production

- Provision the first administrator only from a trusted server environment after the account has registered: set `BELORA_ADMIN_EMAIL` and run `npm run admin:promote`. No public bootstrap endpoint is provided.
1. Configure managed PostgreSQL and set DATABASE_URL to its pooled connection endpoint.
2. Configure AUTH_SECRET, UPSTASH_REDIS_REST_URL, and UPSTASH_REDIS_REST_TOKEN as strong server-side secrets.
3. Run prisma generate and prisma migrate deploy in the deployment pipeline.
4. Put the app behind a trusted CDN/WAF/proxy and configure trusted client IP forwarding; never trust arbitrary client-supplied forwarding headers.
5. Retain the same-origin checks and add a synchronizer CSRF token if cross-origin workflows are ever introduced; retain strict CORS allowlists.
6. Add email verification, password reset, MFA for administrators, session management UI, and security notifications.
7. Add audit-event writes for authentication, exports, admin actions, and sensitive project operations.
8. Configure private object storage, malware/type/size validation for uploads, and short-lived signed download URLs.
9. Keep the configured security headers and HSTS; add and validate a restrictive Content-Security-Policy, dependency scanning, secret scanning, and alerting.
10. Perform independent security review and backup restore drills.

## Load test acceptance

Test 1,000 concurrent virtual users using realistic login, dashboard, project reads/writes, and autosave traffic. Track p50/p95/p99 latency, error rate, DB pool saturation, CPU, memory, Redis latency, and queue depth. Include burst traffic, slow queries, DB connection exhaustion, Redis failure, and worker retry tests.

## Important status

The code contains a starter authentication and owner-isolated project API, but deployment services are not provisioned from this repository. No production database, Redis instance, domain deployment, load test, or penetration test has been run. Do not represent the 1,000-user target as certified until those tests pass.
