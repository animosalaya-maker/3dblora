# BELORA security and capacity baseline

## Capacity target

Initial planning target: 1,000 concurrent authenticated users performing normal dashboard and project CRUD actions. This is a target, not a measured guarantee. No load-test result in this repository certifies that capacity.

## Architecture

Browser -> CDN/WAF -> stateless Next.js application -> PostgreSQL
                                             -> Redis-compatible REST rate-limit service
                                             -> email delivery provider
                                             -> (future) private object storage and background workers

- PostgreSQL is the system of record. Keep the database private, use encrypted backups, point-in-time recovery where available, monitoring, and a documented restore procedure.
- The application uses Prisma. Configure a pooled runtime database URL where appropriate and a separate direct connection for migrations when the hosting provider requires it.
- Rate limiting uses the Upstash Redis REST-compatible interface. A self-hosted Redis deployment requires a compatible HTTP bridge; alternatively use a managed Upstash endpoint. Keep all tokens server-side.
- Large CAD files and generated artifacts should move to private object storage as the product grows; do not expose permanent public object URLs for private projects.
- Long-running AI/CAD operations should move to background workers when their duration or resource use exceeds safe request limits. Current assistant requests are bounded synchronous HTTP requests.

## Implemented in this repository

- PostgreSQL Prisma schema and migrations.
- Argon2id password hashing and server-side session validation.
- Opaque session tokens with SHA-256 token hashes stored in the database; HttpOnly, SameSite=Lax cookies and Secure in production.
- Session expiry, logout, per-device session revocation, and sign-out-other-devices controls.
- Email verification and password-reset flows using single-use, SHA-256-hashed tokens with expiry; password reset revokes existing sessions.
- Account profile and password-management endpoints.
- Owner-scoped project reads, writes, deletes, and version history.
- Zod request validation, bounded request bodies, and bounded project list results.
- Same-origin checks on cookie-authenticated state-changing endpoints; production requires the canonical APP_ORIGIN value.
- Distributed Redis-backed rate limits for authentication, project operations, exports, and administrator reads/writes. Sensitive production operations fail closed when rate-limit credentials are missing.
- Role-protected administrator user listing, search, pagination, account disable/enable controls, and searchable/paginated audit-event history.
- Controlled first-admin provisioning through a trusted server-side operator script; there is no public admin bootstrap endpoint.
- Server-side Gemini engineering commands and image analysis with input validation, request limits, timeouts, and no-store responses.
- Health endpoint and production-container healthcheck script.

## Required before production acceptance

1. Configure and verify private PostgreSQL connectivity, automated encrypted backups, retention, and a successful restore drill.
2. Configure AUTH_SECRET, APP_ORIGIN, DATABASE_URL, and the Redis-compatible REST URL/token as strong server-side secrets. Never commit production values.
3. Configure a verified email sender and test verification, resend, password reset, and delivery-failure behavior end to end.
4. Confirm Redis availability, rate-limit behavior, and safe fail-closed behavior during Redis outages.
5. Put the app behind a trusted CDN/WAF/proxy and validate trusted client IP forwarding; never trust arbitrary client-supplied forwarding headers.
6. Add MFA for administrators and security notifications for sensitive account events.
7. Add and validate a restrictive Content-Security-Policy, dependency and secret scanning, alerting, and an incident-response procedure.
8. Add private object storage, malware/type/size validation, and short-lived signed download URLs before accepting large user files or storing generated artifacts outside the database.
9. Move long-running AI/CAD work to a durable queue/worker architecture before allowing workloads that can exceed request timeouts.
10. Perform an independent security review and test backup restoration and account recovery procedures.
11. Run realistic load tests before making any concurrency claim. Test login, dashboard, project reads/writes, version history, autosave, exports, and assistant calls; track p50/p95/p99 latency, error rate, DB pool saturation, CPU, memory, Redis latency, and queue depth.
12. Include burst traffic, slow queries, DB connection exhaustion, Redis failure, provider timeouts, and worker retry behavior in acceptance tests.

## Load-test acceptance

Test the 1,000-concurrent-user target using realistic virtual-user journeys rather than a single endpoint benchmark. Define pass/fail thresholds for p95/p99 latency, error rate, database saturation, memory, and recovery after dependency failures before running the test. Record the test date, deployment revision, environment sizing, and results.

## Important status

Repository code implements application-level authentication, account management, owner isolation, administration, rate limiting, and bounded assistant endpoints. These code features do not prove that production infrastructure is correctly provisioned or that the deployment has passed load, penetration, or disaster-recovery testing. No 1,000-user capacity certification, independent penetration test, or production backup-restore certification is claimed here.
