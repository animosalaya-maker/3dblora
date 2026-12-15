#!/usr/bin/env bash
# Conflict-safe project saves against the running production container (CI only).
# Two tabs load the same project; the second save based on an old version must be rejected (409),
# and nothing the first tab saved may be overwritten.
set -euo pipefail

BASE=http://localhost:3000
ORIGIN=http://localhost:3000
TMP=$(mktemp -d)
N=0
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; exit 1; }

req() { # method path body -> prints status, body in $TMP/body (one cookie jar: one signed-in user)
  local method=$1 path=$2 body=${3:-}
  N=$((N+1))
  local args=(-s -o "$TMP/body" -w "%{http_code}" -X "$method" "$BASE$path" -H "Origin: $ORIGIN"
    -H "X-Forwarded-For: 10.77.$((N/250)).$((N%250+1))" -H "User-Agent: Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"
    -b "$TMP/jar" -c "$TMP/jar")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  curl "${args[@]}"
}
json() { node -e "const d=JSON.parse(require('fs').readFileSync('$TMP/body','utf8'));const v=($1);process.stdout.write(String(v))"; }
expect() { local got=$1 want=$2 what=$3; [ "$got" = "$want" ] && pass "$what ($got)" || { echo "body: $(cat "$TMP/body")"; fail "$what: expected $want, got $got"; }; }

MODEL_A='{"width":2400,"height":2200,"depth":600,"doors":4,"shelves":3,"thickness":18,"finish":"oak"}'
MODEL_B='{"width":3000,"height":2200,"depth":600,"doors":6,"shelves":3,"thickness":18,"finish":"oak"}'
MODEL_C='{"width":1800,"height":2000,"depth":550,"doors":2,"shelves":4,"thickness":18,"finish":"oak"}'

expect "$(req POST /api/auth/register "{\"email\":\"save-e2e@example.com\",\"password\":\"Save-Conflict-Plan-31\",\"displayName\":\"Save E2E\"}")" 201 "register"
expect "$(req POST /api/projects "{\"name\":\"Conflict test\",\"category\":\"wardrobe\",\"model\":$MODEL_A}")" 201 "create project"
PID=$(json 'd.project.id')

expect "$(req GET "/api/projects/$PID")" 200 "load project"
expect "$(json 'd.project.latestVersion')" 0 "new project has no versions"

# Tab 1 and tab 2 both loaded version 0. Tab 1 saves first.
expect "$(req POST "/api/projects/$PID/versions" "{\"model\":$MODEL_B,\"baseVersion\":0}")" 201 "tab 1 saves on base 0"
expect "$(json 'd.version.version')" 1 "tab 1 created version 1"

# Tab 2 still thinks the latest is 0: rejected, nothing overwritten.
expect "$(req POST "/api/projects/$PID/versions" "{\"model\":$MODEL_C,\"baseVersion\":0}")" 409 "stale save from tab 2 rejected"
expect "$(json 'd.code')" VERSION_CONFLICT "conflict code"
expect "$(json 'd.latestVersion')" 1 "conflict reports latest version"
expect "$(req GET "/api/projects/$PID")" 200 "reload project"
expect "$(json 'd.project.model.width')" 3000 "tab 1 model kept"
expect "$(json 'd.project.latestVersion')" 1 "latest version still 1"

# After reloading, tab 2 saves on the latest version.
expect "$(req POST "/api/projects/$PID/versions" "{\"model\":$MODEL_C,\"baseVersion\":1}")" 201 "save on latest base accepted"
expect "$(json 'd.version.version')" 2 "version 2 created"

# Older clients that send no baseVersion keep working.
expect "$(req POST "/api/projects/$PID/versions" "{\"model\":$MODEL_A}")" 201 "save without baseVersion still accepted"
expect "$(json 'd.version.version')" 3 "version 3 created"

# Invalid base versions are rejected by validation.
expect "$(req POST "/api/projects/$PID/versions" "{\"model\":$MODEL_A,\"baseVersion\":-1}")" 400 "negative base rejected"

echo "All project save conflict checks passed."
