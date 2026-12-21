#!/usr/bin/env bash
# Smoke test of sign-up, sign-in, refresh, revoke, users, roles and rate limits
# against a running app. The admin account must already exist and hold the
# admin role (see pnpm run db:seed:admin). The rate-limit check runs last because
# it blocks sign-in from this IP for 15 minutes; set CLEAR_THROTTLE=1 to reset it first.
set -euo pipefail

BASE_URL=${BASE_URL:-http://127.0.0.1:3000}
ADMIN_EMAIL=${ADMIN_EMAIL:?set ADMIN_EMAIL to an account holding the admin role}
ADMIN_PASSWORD=${ADMIN_PASSWORD:?set ADMIN_PASSWORD}
PASSWORD=${PASSWORD:-correct-horse-battery}
RUN=$(date +%s)
UNKNOWN_ID=00000000-0000-4000-8000-000000000000
passed=0

script_dir=$(cd "$(dirname "$0")" && pwd)

field() {
  node -e 'let s="";process.stdin.setEncoding("utf8");process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{let v=JSON.parse(s);for(const k of process.argv[1].split("."))v=v?.[k];process.stdout.write(v===undefined?"":String(v))})' "$1" <<<"$BODY"
}

call() {
  local method=$1 path=$2 token=$3 body=${4:-}
  local args=(-s -X "$method" "$BASE_URL$path" -H 'Content-Type: application/json' -w $'\n%{http_code}')
  [[ -n $token ]] && args+=(-H "Authorization: Bearer $token")
  [[ -n $body ]] && args+=(--data-binary "$body")
  local raw
  raw=$(curl "${args[@]}")
  STATUS=${raw##*$'\n'}
  BODY=${raw%$'\n'*}
}

request() {
  local method=$1 path=$2 expected=$3 token=${4:-} body=${5:-}
  call "$method" "$path" "$token" "$body"
  if [[ $STATUS != "$expected" ]]; then
    echo "FAIL $method $path: expected $expected, got $STATUS (error.code=$(field error.code))" >&2
    exit 1
  fi
  passed=$((passed + 1))
  echo "ok   $method $path -> $STATUS"
}

expect_equal() {
  local label=$1 actual=$2 expected=$3
  if [[ $actual != "$expected" ]]; then
    echo "FAIL $label: expected '$expected', got '$actual'" >&2
    exit 1
  fi
  passed=$((passed + 1))
  echo "ok   $label"
}

if [[ ${CLEAR_THROTTLE:-0} == 1 ]]; then
  node "$script_dir/clear-throttle.mjs"
fi

request GET /ready 200

member_email="member-$RUN@example.com"
request POST /auth/sign-up 201 "" "{\"email\":\"$member_email\",\"password\":\"$PASSWORD\"}"
member_id=$(field data.id)
request POST /auth/sign-up 409 "" "{\"email\":\"$member_email\",\"password\":\"$PASSWORD\"}"
request POST /auth/sign-up 400 "" "{\"email\":\"weak-$RUN@example.com\",\"password\":\"short\"}"

request POST /auth/sign-in 401 "" "{\"email\":\"$member_email\",\"password\":\"wrong-password-here\"}"
request POST /auth/sign-in 200 "" "{\"email\":\"$member_email\",\"password\":\"$PASSWORD\"}"
member_token=$(field data.accessToken)
member_refresh=$(field data.refreshToken)

request POST /auth/sign-in 200 "" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}"
admin_token=$(field data.accessToken)
admin_refresh=$(field data.refreshToken)

request POST /auth/sign-in 401 "" "{\"email\":\"nobody-$RUN@example.com\",\"password\":\"$PASSWORD\"}"

request GET /me 401
request GET /me 200 "$member_token"
expect_equal "/me returns the signed-in email" "$(field data.email)" "$member_email"

request POST /users 403 "$member_token" "{\"email\":\"created-a-$RUN@example.com\"}"
request POST /users 201 "$admin_token" "{\"email\":\"created-b-$RUN@example.com\"}"
request GET "/users/$member_id" 200 "$admin_token"
request GET "/users/$member_id" 200 "$member_token"
request GET "/users/$UNKNOWN_ID" 404 "$admin_token"
request GET /users/not-a-uuid 400 "$admin_token"

request POST /auth/token/refresh 200 "" "{\"refreshToken\":\"$member_refresh\"}"
rotated_refresh=$(field data.refreshToken)
request POST /auth/token/refresh 401 "" "{\"refreshToken\":\"$member_refresh\"}"
request POST /auth/token/refresh 401 "" "{\"refreshToken\":\"$rotated_refresh\"}"

request POST /auth/token/revoke 200 "" "{\"refreshToken\":\"$admin_refresh\"}"
request POST /auth/token/refresh 401 "" "{\"refreshToken\":\"$admin_refresh\"}"

role_name="smoke-$RUN"
request POST /roles 201 "$admin_token" "{\"name\":\"$role_name\"}"
role_id=$(field data.id)
request PUT "/roles/$role_id/permissions" 200 "$admin_token" '{"permissions":["users:write"]}'
request POST /users 403 "$member_token" "{\"email\":\"created-c-$RUN@example.com\"}"
request PUT "/users/$member_id/roles/$role_id" 200 "$admin_token"
request POST /users 201 "$member_token" "{\"email\":\"created-d-$RUN@example.com\"}"
request DELETE "/users/$member_id/roles/$role_id" 204 "$admin_token"
request POST /users 403 "$member_token" "{\"email\":\"created-e-$RUN@example.com\"}"

echo "== rate limit on sign-in (last: blocks this IP for 15 minutes)"
blocked=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  call POST /auth/sign-in "" "{\"email\":\"$member_email\",\"password\":\"wrong-password-here\"}"
  if [[ $STATUS == 429 ]]; then
    blocked=1
    break
  fi
done
expect_equal "sign-in is rate limited with 429" "$blocked" 1
expect_equal "429 body uses TOO_MANY_REQUESTS" "$(field error.code)" "TOO_MANY_REQUESTS"
request POST /auth/sign-in 429 "" "{\"email\":\"$member_email\",\"password\":\"$PASSWORD\"}"

echo "All $passed checks passed."
