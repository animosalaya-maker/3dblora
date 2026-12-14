#!/usr/bin/env bash
# End-to-end account flows against the running production container (CI only).
set -euo pipefail

BASE=http://localhost:3000
ORIGIN=http://localhost:3000
TMP=$(mktemp -d)
N=0
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; exit 1; }

# Each call uses its own forwarded client IP so the per-IP auth limiter does not trip in CI.
req() { # method path jar body -> prints "status" and stores body in $TMP/body
  local method=$1 path=$2 jar=$3 body=${4:-}
  N=$((N+1))
  local args=(-s -o "$TMP/body" -w "%{http_code}" -X "$method" "$BASE$path" -H "Origin: $ORIGIN" -H "X-Forwarded-For: 10.9.$((N/250)).$((N%250+1))" -H "User-Agent: Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36")
  [ -n "$jar" ] && args+=(-b "$TMP/$jar" -c "$TMP/$jar")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  curl "${args[@]}"
}
json() { node -e "const d=JSON.parse(require('fs').readFileSync('$TMP/body','utf8'));const v=($1);process.stdout.write(String(v))"; }
expect() { local got=$1 want=$2 what=$3; [ "$got" = "$want" ] && pass "$what ($got)" || { echo "body: $(cat "$TMP/body")"; fail "$what: expected $want, got $got"; }; }
last_token() { docker logs belora 2>&1 | grep -o "$1?token=[A-Za-z0-9_-]*" | tail -1 | sed 's/.*token=//'; }

USER_EMAIL="e2e-user@example.com"
P1="Walnut-Cabinet-2026"
P2="Oak-Wardrobe-Plan-77"
P3="Black-Shelf-Design-91"

# --- Registration and validation
expect "$(req POST /api/auth/register a "{\"email\":\"weak@example.com\",\"password\":\"password1234\"}")" 400 "weak password rejected"
expect "$(req POST /api/auth/register a "{\"email\":\"$USER_EMAIL\",\"password\":\"$P1\",\"displayName\":\"E2E User\"}")" 201 "register"
expect "$(json 'd.verificationEmailSent')" true "verification email sent"
expect "$(req POST /api/auth/register x "{\"email\":\"$USER_EMAIL\",\"password\":\"$P1\"}")" 409 "duplicate email rejected"
expect "$(curl -s -o /dev/null -w '%{http_code}' -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d "{\"email\":\"$USER_EMAIL\",\"password\":\"$P1\"}")" 403 "missing Origin rejected"

# --- Account page data
expect "$(req GET /api/account a)" 200 "account loads"
expect "$(json 'd.account.emailVerifiedAt===null')" true "email starts unverified"
expect "$(json 'd.account.hasPassword')" true "account has password"
expect "$(json 'd.sessions.length')" 1 "one session"
expect "$(json 'd.sessions[0].current && d.sessions[0].device')" "Chrome على Windows" "session device label"
if grep -qiE 'passwordHash|tokenHash|googleSubject|ipHash' "$TMP/body"; then fail "account payload leaks secrets"; else pass "no secrets in account payload"; fi
expect "$(req PATCH /api/account a '{"displayName":"E2E Renamed"}')" 200 "profile update"

# --- Email verification (single use)
VT=$(last_token verify-email); [ -n "$VT" ] || fail "verification link not found in log"
expect "$(req POST /api/auth/verify-email "" "{\"token\":\"$VT\"}")" 200 "email verified"
expect "$(req POST /api/auth/verify-email "" "{\"token\":\"$VT\"}")" 400 "verification token is single-use"
expect "$(req POST /api/auth/verify-email "" '{"token":"not-a-token"}')" 400 "malformed token rejected"
req GET /api/account a >/dev/null; expect "$(json 'd.account.emailVerifiedAt!==null')" true "email now verified"
expect "$(req POST /api/auth/verify-email/resend a)" 200 "resend after verification is a no-op"
expect "$(json 'd.alreadyVerified')" true "already verified flag"

# --- Sessions on multiple devices
expect "$(req POST /api/auth/login b "{\"email\":\"$USER_EMAIL\",\"password\":\"$P1\"}")" 200 "login on second device"
req GET /api/account a >/dev/null; expect "$(json 'd.sessions.length')" 2 "two sessions listed"
expect "$(req DELETE /api/account/sessions a)" 200 "sign out other devices"
expect "$(json 'd.revoked')" 1 "one other session revoked"
expect "$(req GET /api/auth/me b)" 401 "other device signed out"
expect "$(req GET /api/auth/me a)" 200 "current device still signed in"

# --- Password change
expect "$(req POST /api/account/password a "{\"currentPassword\":\"wrong-password-0\",\"newPassword\":\"$P2\"}")" 400 "wrong current password rejected"
expect "$(req POST /api/account/password a "{\"currentPassword\":\"$P1\",\"newPassword\":\"$P1\"}")" 400 "same password rejected"
expect "$(req POST /api/account/password a "{\"currentPassword\":\"$P1\",\"newPassword\":\"$P2\"}")" 200 "password changed"
expect "$(req POST /api/auth/login c "{\"email\":\"$USER_EMAIL\",\"password\":\"$P1\"}")" 401 "old password no longer works"
expect "$(req POST /api/auth/login c "{\"email\":\"$USER_EMAIL\",\"password\":\"$P2\"}")" 200 "new password works"

# --- Forgot / reset password
expect "$(req POST /api/auth/password/forgot "" '{"email":"nobody@example.com"}')" 200 "unknown email gets generic answer"
GENERIC=$(json 'd.message')
expect "$(req POST /api/auth/password/forgot "" "{\"email\":\"$USER_EMAIL\"}")" 200 "reset requested"
expect "$(json 'd.message')" "$GENERIC" "same message for known and unknown email"
RT=$(last_token reset-password); [ -n "$RT" ] || fail "reset link not found in log"
expect "$(req POST /api/auth/password/reset "" "{\"token\":\"$RT\",\"password\":\"short\"}")" 400 "weak reset password rejected"
expect "$(req POST /api/auth/password/reset "" "{\"token\":\"$RT\",\"password\":\"$P3\"}")" 200 "password reset (token kept after weak attempt)"
expect "$(req POST /api/auth/password/reset "" "{\"token\":\"$RT\",\"password\":\"$P3\"}")" 400 "reset token is single-use"
expect "$(req GET /api/auth/me a)" 401 "reset signed out every device"
expect "$(req POST /api/auth/login d "{\"email\":\"$USER_EMAIL\",\"password\":\"$P3\"}")" 200 "login with reset password"

# --- Revoke a single session, including the current one
req GET /api/account d >/dev/null; SID=$(json 'd.sessions.find(s=>s.current).id')
expect "$(req DELETE /api/account/sessions/00000000-0000-0000-0000-000000000000 d)" 404 "foreign/unknown session not found"
expect "$(req DELETE /api/account/sessions/$SID d)" 200 "revoke current session"
expect "$(req GET /api/auth/me d)" 401 "revoked session no longer valid"

# --- Route protection
LOC=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' $BASE/account)
case "$LOC" in 307*"/login?next=%2Faccount"*) pass "signed-out /account redirects to login ($LOC)";; *) fail "middleware redirect: $LOC";; esac
expect "$(req GET /api/account "")" 401 "account API requires session"

# --- Administration (ci-admin was promoted earlier in the workflow).
# A separate account is used because the per-account login limiter (8 attempts / 15 min) is
# intentionally reached by the flows above for $USER_EMAIL.
LIMITED=""
for attempt in 1 2 3 4 5; do
  code=$(req POST /api/auth/login g "{\"email\":\"$USER_EMAIL\",\"password\":\"wrong-password-$attempt\"}")
  if [ "$code" = "429" ]; then LIMITED=yes; break; fi
  [ "$code" = "401" ] || fail "unexpected status during limiter check: $code"
done
[ "$LIMITED" = yes ] && pass "per-account login limiter engages after repeated attempts (attempt $attempt)" || fail "per-account login limiter never engaged"
USER_EMAIL="e2e-target@example.com"
expect "$(req POST /api/auth/register e "{\"email\":\"$USER_EMAIL\",\"password\":\"$P3\",\"displayName\":\"Target\"}")" 201 "second user registered"
expect "$(req GET /api/admin/users e)" 403 "non-admin cannot list accounts"
expect "$(req POST /api/auth/login admin '{"email":"ci-admin@example.com","password":"ci-password-123456"}')" 200 "admin login"
expect "$(req GET /api/admin/overview admin)" 200 "admin overview loads operational metrics"
expect "$(json '["activeUsers","verifiedUsers","disabledUsers","newUsers7d","draftProjects","archivedProjects","newProjects7d","activeSessions"].every(key=>typeof d.metrics[key]==="number")')" true "admin overview returns account, project, and session metrics"
expect "$(req GET "/api/admin/users?q=e2e-target" admin)" 200 "admin searches accounts"
USER_ID=$(json 'd.users.find(u=>u.email==="'$USER_EMAIL'").id')
expect "$(json 'd.users[0].signInMethods.join(",")')" password "sign-in methods listed"
expect "$(req POST /api/admin/users/$USER_ID/status admin '{"enabled":false}')" 200 "admin disables account"
expect "$(req GET /api/auth/me e)" 401 "disabled account signed out"
expect "$(req POST /api/auth/login f "{\"email\":\"$USER_EMAIL\",\"password\":\"$P3\"}")" 401 "disabled account cannot log in"
expect "$(req GET "/api/admin/users?status=disabled" admin)" 200 "filter disabled"
expect "$(json 'd.users.some(u=>u.id==="'$USER_ID'")')" true "disabled account listed"
expect "$(req POST /api/admin/users/$USER_ID/status admin '{"enabled":true}')" 200 "admin re-enables account"
expect "$(req POST /api/auth/login f "{\"email\":\"$USER_EMAIL\",\"password\":\"$P3\"}")" 200 "re-enabled account can log in"
ADMIN_ID=$(req GET /api/auth/me admin >/dev/null; json 'd.user.id')
expect "$(req POST /api/admin/users/$ADMIN_ID/status admin '{"enabled":false}')" 409 "admin cannot disable own account"

# --- Phase 6: administrator roles and project lifecycle controls
VT=$(last_token verify-email); [ -n "$VT" ] || fail "target verification link not found"
expect "$(req POST /api/auth/verify-email "" "{\"token\":\"$VT\"}")" 200 "target email verified before admin promotion"
expect "$(req POST /api/admin/users/$USER_ID/role admin '{"role":"ADMIN"}')" 200 "admin promotes verified user"
expect "$(req GET "/api/admin/audit?q=USER_PROMOTED_TO_ADMIN" admin)" 200 "admin searches role audit events"
expect "$(json 'd.events.some(event=>event.action==="USER_PROMOTED_TO_ADMIN")')" true "role promotion recorded in audit log"
expect "$(req POST /api/admin/users/$USER_ID/role admin '{"role":"USER"}')" 200 "admin demotes secondary administrator"
ADMIN_ID=$(req GET /api/auth/me admin >/dev/null; json 'd.user.id')
expect "$(req POST /api/admin/users/$ADMIN_ID/role admin '{"role":"USER"}')" 409 "admin cannot demote own account"
expect "$(req GET /api/admin/projects f)" 403 "non-admin cannot list all projects"
expect "$(req POST /api/projects f '{"name":"Admin control project","category":"wardrobe"}')" 201 "user creates project for admin review"
PROJECT_ID=$(json 'd.project.id')
expect "$(req GET "/api/admin/projects?q=Admin%20control%20project" admin)" 200 "admin searches projects"
expect "$(json 'd.projects.some(project=>project.name==="Admin control project")')" true "admin project search returns owned project"
expect "$(req POST "/api/admin/projects/$PROJECT_ID/status" admin '{"status":"ARCHIVED"}')" 200 "admin archives project"
expect "$(req GET "/api/admin/audit?q=ADMIN_PROJECT_STATUS_CHANGED" admin)" 200 "admin finds project status audit event"
expect "$(json 'd.events.some(event=>event.action==="ADMIN_PROJECT_STATUS_CHANGED")')" true "project status change recorded in audit log"

# --- Phase 7: assistant API session and trusted-origin guards
expect "$(req POST /api/assistant/engineering "" '{"message":"hello","model":{}}')" 401 "engineering assistant requires an authenticated session"
expect "$(req POST /api/assistant/image "" '{"imageData":"AAAAAAAAAAAAAAAA","mimeType":"image/png"}')" 401 "image analysis requires an authenticated session"
N=$((N+1))
code=$(curl -s -o "$TMP/body" -w "%{http_code}" -X POST "$BASE/api/assistant/engineering" -b "$TMP/f" -H "Content-Type: application/json" -d '{"message":"hello","model":{}}')
expect "$code" 403 "engineering assistant rejects requests without trusted Origin"
N=$((N+1))
code=$(curl -s -o "$TMP/body" -w "%{http_code}" -X POST "$BASE/api/assistant/image" -b "$TMP/f" -H "Content-Type: application/json" -d '{"imageData":"AAAAAAAAAAAAAAAA","mimeType":"image/png"}')
expect "$code" 403 "image analysis rejects requests without trusted Origin"
# --- Logout
expect "$(req POST /api/auth/logout f)" 200 "logout"
expect "$(req GET /api/auth/me f)" 401 "logged out"

echo "All account end-to-end checks passed ($N requests)."
