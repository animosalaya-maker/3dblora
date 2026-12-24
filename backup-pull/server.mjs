// Backup helper: hands a pg_dump of DATABASE_URL to this repository's own GitHub Actions run.
// Access needs a GitHub OIDC token issued to BACKUP_REPO (signed by GitHub, no stored secret).
import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';

const REPO = process.env.BACKUP_REPO;
const DB = process.env.DATABASE_URL;
const PORT = Number(process.env.PORT || 8080);
const ISSUER = 'https://token.actions.githubusercontent.com';
if (!REPO || !DB) { console.error('BACKUP_REPO and DATABASE_URL are required'); process.exit(1); }

let jwks = null, jwksAt = 0, hits = [];
async function key(kid) {
  if (!jwks || Date.now() - jwksAt > 3600e3 || !jwks.find(k => k.kid === kid)) {
    const r = await fetch(ISSUER + '/.well-known/jwks');
    if (!r.ok) throw new Error('jwks');
    jwks = (await r.json()).keys || []; jwksAt = Date.now();
  }
  const jwk = jwks.find(k => k.kid === kid);
  if (!jwk) throw new Error('kid');
  return crypto.createPublicKey({ key: jwk, format: 'jwk' });
}
export async function verify(auth, repo = REPO) {
  const m = /^Bearer\s+([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(auth || '');
  if (!m) return false;
  try {
    const h = JSON.parse(Buffer.from(m[1], 'base64url')), c = JSON.parse(Buffer.from(m[2], 'base64url'));
    if (h.alg !== 'RS256') return false;
    const ok = crypto.verify('RSA-SHA256', Buffer.from(m[1] + '.' + m[2]), await key(h.kid), Buffer.from(m[3], 'base64url'));
    const now = Date.now() / 1000;
    return ok && c.iss === ISSUER && c.aud === 'alaya-backup' && c.repository === repo && c.exp > now && (c.nbf || 0) <= now + 60;
  } catch { return false; }
}

http.createServer(async (req, res) => {
  if (req.url === '/health') return res.end('ok');
  if (req.url !== '/backup') { res.statusCode = 404; return res.end(); }
  const now = Date.now(); hits = hits.filter(t => now - t < 3600e3);
  if (hits.length >= 20) { res.statusCode = 429; return res.end(); }
  hits.push(now);
  if (!(await verify(req.headers.authorization))) { res.statusCode = 403; return res.end(); }
  // custom format = compressed, restorable with pg_restore
  const p = spawn('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', DB], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '', started = false;
  p.stderr.on('data', d => { err += d; });
  p.stdout.on('data', d => {
    if (!started) { started = true; res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }); }
    res.write(d);
  });
  p.on('close', code => {
    if (code !== 0) { console.error('pg_dump failed', code, err.slice(0, 500)); if (!started) res.statusCode = 500; return res.destroy(); }
    res.end();
  });
}).listen(PORT, () => console.log('backup helper on', PORT, 'for', REPO));
