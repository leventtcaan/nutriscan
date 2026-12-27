#!/usr/bin/env bash
# Counters only: how many requests, how long, which status, which error type. No text, condition or address is stored
# anywhere, so none can be shown. srv0 is the HTTPS site; the other server only redirects HTTP.
# Counters start again when the proxy restarts.
# shellcheck source=ortak.sh
. "$(dirname "$0")/ortak.sh"
renk=$(oku .renk)
echo "$ORTAM · sürüm $(oku .surum | cut -d@ -f1) · $renk"
docker compose --profile '*' ps --format 'table {{.Service}}\t{{.Status}}'
echo
docker compose exec -T caddy wget -qO- http://127.0.0.1:2019/metrics | awk '
  /^caddy_http_request_duration_seconds_(count|sum)\{/ && /server="srv0"/ {
    match($0, /code="[0-9]+"/); code = substr($0, RSTART + 6, RLENGTH - 7)
    if ($1 ~ /_count/) count[code] += $NF; else sum[code] += $NF
  }
  END {
    print "durum kodu   istek   ortalama süre"
    for (code in count) if (count[code]) printf "%-12s %-7d %.3f sn\n", code, count[code], sum[code] / count[code]
  }'
echo
echo "Beklenmeyen hata türleri (son 24 saat):"
docker compose --profile "$renk" logs --no-log-prefix --since 24h "$renk" 2>/dev/null |
  grep -oE '(unhandled error|not ready): [A-Za-z_.]+' | sort | uniq -c || echo "yok"
