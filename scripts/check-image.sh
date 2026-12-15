#!/bin/bash
# Starts the image under each mount and reads what it answers.
#
#   scripts/check-image.sh <image>
#
# Needs docker and curl. Per mount (/katalog/ and /katalog-manage/):
#   - the page, a deep address that falls back to it, and index.html answer 200
#     with "Cache-Control: no-cache" (a browser asks again after a release);
#   - a hashed asset named in the page answers 200 with "immutable";
#   - the page holds the mount and no "/__BASE__/" (the entrypoint's rewrite).
# One line per check; exit 1 when any failed.
set -eu

IMAGE="${1:?usage: scripts/check-image.sh <image>}"
FAILED=0
CID=""
TMP="$(mktemp -d)"

cleanup() {
  if [ -n "$CID" ]; then
    docker rm -f "$CID" >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

report() { # ok|FAIL, what, read
  printf '%s  %s  [%s]\n' "$1" "$2" "$3"
  if [ "$1" = FAIL ]; then FAILED=1; fi
}

# Status line and Cache-Control of a GET, as "<status> <cache-control or ->".
read_headers() {
  curl -sS -o /dev/null -D "$TMP/h" -w '%{http_code}' "$1" >"$TMP/code" || true
  code="$(cat "$TMP/code")"
  cc="$(tr -d '\r' <"$TMP/h" | grep -i '^cache-control:' | tail -n 1 | cut -d: -f2- | sed 's/^ *//' || true)"
  printf '%s %s' "$code" "${cc:--}"
}

check_page_header() { # label, url
  got="$(read_headers "$2")"
  case "$got" in
    "200 no-cache") report ok "$1 answers 200, Cache-Control no-cache" "$got" ;;
    *) report FAIL "$1 answers 200, Cache-Control no-cache" "$got" ;;
  esac
}

for MOUNT in /katalog/ /katalog-manage/; do
  echo "== BASE_PATH=$MOUNT"
  CID="$(docker run -d --rm -e "BASE_PATH=$MOUNT" -p 127.0.0.1::8080 "$IMAGE")"
  PORT="$(docker port "$CID" 8080/tcp | head -n 1 | sed 's/.*://')"
  URL="http://127.0.0.1:$PORT"

  if ! curl --retry 30 --retry-connrefused --retry-all-errors --retry-delay 1 -fsS "$URL/healthz" >/dev/null; then
    report FAIL "image answers /healthz" "no answer on port $PORT"
    docker logs "$CID" || true
    docker rm -f "$CID" >/dev/null 2>&1 || true
    CID=""
    continue
  fi

  check_page_header "page $MOUNT" "$URL$MOUNT"
  check_page_header "deep address ${MOUNT}rules" "$URL${MOUNT}rules"
  check_page_header "${MOUNT}index.html" "$URL${MOUNT}index.html"

  curl -sS "$URL$MOUNT" >"$TMP/page.html" || true

  asset="$(grep -o "${MOUNT}assets/[^\"' )]*" "$TMP/page.html" | head -n 1 || true)"
  if [ -z "$asset" ]; then
    report FAIL "page names a hashed asset" "none found"
  else
    got="$(read_headers "$URL$asset")"
    case "$got" in
      200\ *immutable*) report ok "asset $asset answers 200, Cache-Control immutable" "$got" ;;
      *) report FAIL "asset $asset answers 200, Cache-Control immutable" "$got" ;;
    esac
  fi

  if grep -q '/__BASE__/' "$TMP/page.html"; then
    report FAIL "page holds no /__BASE__/" "placeholder left"
  elif grep -q "\"${MOUNT}" "$TMP/page.html"; then
    report ok "page holds $MOUNT and no /__BASE__/" "$(grep -c "${MOUNT}" "$TMP/page.html") lines with the mount"
  else
    report FAIL "page holds $MOUNT" "mount not found"
  fi

  docker rm -f "$CID" >/dev/null 2>&1 || true
  CID=""
done

if [ "$FAILED" -ne 0 ]; then
  echo "check-image: FAILED"
  exit 1
fi
echo "check-image: all checks passed"
