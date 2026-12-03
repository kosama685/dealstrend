#!/usr/bin/env bash
# Smoke-test a built package: serve it with PHP's built-in server and check routing and byte-exact output.
#   bash php/smoke-test.sh <site-dir> <package-dir>
set -euo pipefail
SITE=$(cd "$1" && pwd); PKG=$(cd "$2" && pwd); PORT=${PORT:-8899}
php -S 127.0.0.1:$PORT -t "$PKG" "$PKG/dev-router.php" >/dev/null 2>&1 & PID=$!
TMP=$(mktemp)
trap 'kill $PID; rm -f "$TMP"' EXIT
sleep 1
fail=0
check() { got=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT$1"); [ "$got" = "$2" ] || { echo "FAIL $1 -> $got (want $2)"; fail=1; }; }
check / 200; check /travel/ 200; check /travel 301; check /robots.txt 200; check /sitemap.xml 200
check /definitely-missing-page 404; check /_pack/meta.php 403; check /index.html 200
p=$(find "$SITE/p" -maxdepth 1 -name "*.html" -printf "%f\n" -quit); check "/p/$p" 200
# Byte-exact comparison on a sample of packed files.
n=0
while IFS= read -r k; do
  n=$((n+1))
  curl -s -o "$TMP" "http://127.0.0.1:$PORT/$(php -r 'echo implode("/", array_map("rawurlencode", explode("/", $argv[1])));' "$k")"
  cmp -s "$TMP" "$SITE/$k" || { echo "DIFF $k"; fail=1; }
done < <(php -r '$m=require $argv[1]."/_pack/meta.php"; $a=[]; for($b=0;$b<$m["buckets"];$b++) $a=array_merge($a, array_keys(require sprintf("%s/_pack/b%03d.php",$argv[1],$b))); $a=array_values(array_filter($a,fn($k)=>strpos($k,"_gpdp/")!==0)); shuffle($a); echo implode("\n", array_slice($a,0,300));' "$PKG")
echo "{\"byte_checked\":$n,\"failed\":$fail}"
exit $fail
