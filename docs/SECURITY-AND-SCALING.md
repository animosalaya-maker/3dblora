# BELORA security and capacity baseline

## Target

Initial planning target: 1,000 concurrent authenticated users for normal dashboard and project CRUD traffic. This is a design target, not a measured capacity guarantee. It must be verified with load tests using realistic project sizes and traffic patterns before production launch.

## Database

- PostgreSQL is the system of record.
- Use a managed PostgreSQL service with automated backups, point-in-time recovery, TLS, monitoring, and a private network connection where supported.
- The application connects through the provider's pooled connection endpoint (PgBouncer/transaction pooling where available). Keep a separate direct connection URL for schema migrations.
- Start with a small production instance and scale based on measured CPU, memory, IOPS, connection saturation, query latency, and storage. Do not open one database connection per user.
- Prisma client is a process-wide singleton. Configure the pool limits at the provider/proxy layer and size application replicas against the database connection budget.
- Add Redis for distributed rate limits, short-lived coordination, and background job queues; do not use in-memory rate limits across multiple app instances.
- Large CAD files and exports belong in private object storage, not PostgreSQL rows. Store only metadata and object keys in the database.

## Application security requirements before public launch

- Enforce authentication on every private API route and verify project ownership in every query/mutation.
- Hash passwords with Argon2id; never store plaintext passwords.
- Use random opaque session tokens; store only SHA-256 token hashes, rotate sessions, revoke on logout/password reset, and set cookies HttpOnly, Secure, SameSite=Lax.
- Validate all request bodies with a schema validator, enforce size limits, and reject unknown or invalid CAD operations.
- Apply distributed per-IP and per-account rate limits to login, registration, AI, upload, and export endpoints.
- Use CSRF protection for cookie-authenticated state-changing requests and strict CORS allowlists.
- Set security headers including a restrictive Content-Security-Policy, HSTS, X-Content-Type-Options, Referrer-Policy, and frame restrictions.
- Keep all credentials in server-side environment variables or a secrets manager. Never expose secrets through NEXT_PUBLIC variables or commit them.
- Encrypt traffic with TLS; enable encryption at rest for database and object storage.
- Keep audit events for administrative and sensitive actions. Never log passwords, access tokens, or raw private customer content.
- Use least-privilege database credentials and separate migration credentials from runtime credentials.
- Backups must be encrypted and restore-tested regularly.

## Deployment topology

Browser -> CDN/WAF -> stateless Next.js application replicas -> Redis (shared rate limits/jobs)
                                                -> pooled PostgreSQL
                                                -> private object storage

Run long CAD exports and AI tasks in background workers; do not hold web requests open for long jobs.

## Go-live verification

1. Run unit, integration, authorization, and dependency vulnerability checks.
2. Load test 1,000 concurrent virtual users with representative login, dashboard, project read/write, and autosave patterns.
3. Test burst traffic, slow queries, connection exhaustion, Redis outage, and worker retries.
4. Verify tenant isolation: user A cannot read, update, export, or delete user B's projects by changing an ID.
5. Restore a database backup into a clean environment and verify integrity.
6. Review alerts for error rate, p95/p99 latency, DB connections, CPU, memory, queue depth, and storage.

## Current implementation status

The repository now contains the initial Prisma schema and client bootstrap. Authentication, authorization policies, migrations, Redis rate limiting, object storage, monitoring, and load testing are not yet implemented or configured. Do not treat this starter as production-secure until those controls are completed and tested.
