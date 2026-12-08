#!/bin/bash
# Probe live Supabase objects + live site build markers — no secrets printed
KEY="sb_publishable_rxPYaugTvgGTF8ZNOJu5Tg_CODwQ9GS"
URL="https://pbsythpzncjoafpmijyd.supabase.co"
probe() {  # $1 = table, $2 = select column (or "id")
  R=$(curl -s -m 12 -o /dev/null -w "%{http_code}" "$URL/rest/v1/$1?select=$2&limit=1" -H "apikey: $KEY" -H "Authorization: Bearer $KEY")
  echo "$1.$2 → HTTP $R"
}
echo "== migration 068 objects =="
probe "students" "parent_phone"
probe "call_queue" "id"
probe "operation_checkpoints" "id"
echo "== migration 044 =="
probe "analytics_runs" "id"
echo "== migration 047 =="
probe "teacher_settings" "msg_student_weekly"
echo "== known-good controls =="
probe "students" "phone"
probe "profiles" "subscription_expires_at"
probe "broadcast_messages" "id"
echo "== students.insert dry-run capability (RLS check) =="
curl -s -m 12 -X POST "$URL/rest/v1/students?select=id" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -H "Prefer: return=representation" -d '{}' | head -c 300
echo ""
echo "== live site markers =="
HTML=$(curl -s -m 15 https://al-nokhbba.vercel.app/)
JS=$(echo "$HTML" | grep -oE '/assets/[^"]+\.js' | head -3)
echo "index refs: $JS"
for f in $JS; do
  curl -s -m 20 "https://al-nokhbba.vercel.app$f" -o /tmp/bundle.js
  echo "--- $f ($(wc -c < /tmp/bundle.js) bytes) ---"
  for marker in "parent_phone" "resolveContactPhone" "operation_checkpoints" "call_queue" "analytics_runs" "201288311778" "201014996636" "كل الامتيازات" "msg_student_weekly"; do
    C=$(grep -c "$marker" /tmp/bundle.js 2>/dev/null || echo 0)
    echo "  $marker: $C"
  done
done
