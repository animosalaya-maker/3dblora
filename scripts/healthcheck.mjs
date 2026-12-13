// Container healthcheck for Coolify: exits 0 only when /api/health returns HTTP 200.
const port = process.env.PORT || 3000;
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 8000);

try {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: controller.signal });
  process.exit(res.status === 200 ? 0 : 1);
} catch {
  process.exit(1);
} finally {
  clearTimeout(timer);
}
