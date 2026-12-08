#!/bin/bash
# Post-deploy verification of the hotfix — no secrets printed
KEY="sb_publishable_rxPYaugTvgGTF8ZNOJu5Tg_CODwQ9GS"
URL="https://pbsythpzncjoafpmijyd.supabase.co"
echo "== A. DB state (migration gap unchanged until SQL runs — expected) =="
for p in "students?select=parent_phone&limit=1" "call_queue?id&limit=1"; do
  T=${p%%?*}; R=$(curl -s -m 12 -o /dev/null -w "%{http_code}" "$URL/rest/v1/$p" -H "apikey: $KEY" -H "Authorization: Bearer $KEY")
  echo "  $p → HTTP $R"
done
echo "== B. Live bundle markers (index-C48aB3Kc.js) =="
curl -s -m 30 "https://al-nokhbba.vercel.app/app-v2/index-C48aB3Kc.js" -o /tmp/bundle2.js
for m in "platform-update-popup-v4" "alnokhba_update_popup_done_v4" "كل الامتيازات" "بكل الامتيازات" "آخر 4 أسابيع" "201288311778" "201014996636" "parent_phone"; do
  echo "  $m → $(grep -c "$m" /tmp/bundle2.js)"
done
echo "== C. Prerendered pages =="
P=$(curl -s -m 15 https://al-nokhbba.vercel.app/pricing/ | grep -oE "كل الامتيازات" | wc -l)
echo "  pricing/index.html 'كل الامتيازات' → $P (want 0)"
L=$(curl -s -m 15 https://al-nokhbba.vercel.app/ | grep -oE "أكتر من 400 طالب: واجبات تتصحح" | wc -l)
echo "  landing FAQ concrete privileges → $L (want 1)"
T=$(curl -s -m 15 https://al-nokhbba.vercel.app/trial/ | grep -oE "7 أيام|7 يوم" | wc -l)
echo "  trial page 7-day copy → $T (want >=1)"
W=$(curl -s -m 15 https://al-nokhbba.vercel.app/ | grep -oE "wa.me/201288311778" | wc -l)
echo "  landing WhatsApp number 201288311778 → $W (want >=1)"
O=$(curl -s -m 15 https://al-nokhbba.vercel.app/ | grep -oE "01014996636|201014996636" | wc -l)
echo "  old phone on landing → $O (want 0)"
LN=$(curl -s -m 15 -o /dev/null -w "%{http_code}" https://al-nokhbba.vercel.app/landing-new/)
echo "  /landing-new HTTP → $LN (want 200)"
