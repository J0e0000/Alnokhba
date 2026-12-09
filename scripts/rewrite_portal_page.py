#!/usr/bin/env python3
"""Surgical rebuild of PublicQRPage.jsx:
- keep the data layer (lines 1..loading-anchor) byte-identical apart from
  three additive refreshError/refreshedAt hooks and the §6.1 quiet-row state;
- replace the old presentation (modal, banner, Shell, sections, styles) with
  the PortalApp wiring;
- keep the OnlineExamPlayer (057) and the pure helpers.
"""
import re

P = "/home/z/my-project/frontend/src/pages/PublicQRPage.jsx"
s = open(P, encoding="utf-8").read()

orig_len = len(s)

# ── 1. imports: drop Icon/hasIcon + getPalette (old render only) ─────────────
s = s.replace("import Icon, { hasIcon } from '../components/icons'\n", "")
s = s.replace("import { getPalette } from '../lib/palettes'\n", "")
# PortalApp now renders everything visual
s = s.replace(
    "import { subscribePortalRefresh } from '../lib/portalRealtime'\n",
    "import { subscribePortalRefresh } from '../lib/portalRealtime'\nimport PortalApp from '../portal/PortalApp'\n",
)

# ── 2. state: refreshError + refreshedAt ─────────────────────────────────────
s = s.replace(
    "  const [errorMsg, setErrorMsg] = useState('')\n",
    "  const [errorMsg, setErrorMsg] = useState('')\n"
    "  // §5 (Appendix A): a background-refresh failure shows the inline danger\n"
    "  // strip WITHOUT blanking existing content; the next success clears it.\n"
    "  const [refreshError, setRefreshError] = useState(false)\n",
)
s = s.replace(
    "  const portalSnapshotRef = useRef('')\n",
    "  const portalSnapshotRef = useRef('')\n"
    "  // «آخر تحديث» footer time = last successful data refresh.\n"
    "  const refreshedAtRef = useRef(null)\n",
)

# ── 3. quiet-row state (§3.12/§6.1) — modal + banner states are gone ─────────
old_push_state = """  // Collapsed by default (owner request): entering the portal must NOT greet
  // parents with a notifications ask. The unread count stays visible in the
  // card title so new items are still discoverable.
  const [notifExpanded, setNotifExpanded] = useState(false)
  // Parents who already granted browser permission never see the enable ask again.
  const [parentPushEnabled, setParentPushEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const [parentPushBusy, setParentPushBusy] = useState(false)
  const [parentPushMessage, setParentPushMessage] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  // TASK44d (طلب المستر): أول ما حد يفتح بورتال الطالب يلاقي «تفعيل الإشعارات»
  // علطول فوق — مش في آخر الكارت. الإخفاء يدوي بس لكل جلسة.
  // TASK44e: الإخفاء بقى بيتقرأ فعليًا من sessionStorage (كان write-only)،
  // وكمان فيه مودال فوري عند الدخول يطلب التفعيل علطول، واللي سمحوا قبل كده
  // بس من غير اشتراك محفوظ على الجهاز ده بيتسجل تلقائيًا من غير أي سؤال.
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() => {
    try { return sessionStorage.getItem('nokhba_push_banner_dismissed') === '1' } catch { return false }
  })
  const [pushModalOpen, setPushModalOpen] = useState(false)
  const pushAutoRegisterTried = useRef(false)
"""
new_push_state = """  // Parents who already granted browser permission never see the enable ask again.
  const [parentPushEnabled, setParentPushEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const [parentPushBusy, setParentPushBusy] = useState(false)
  const [parentPushMessage, setParentPushMessage] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  // Appendix A §3.12/§6.1 — the push ask is ONE quiet row at the bottom of
  // home. The old load-time modal and the banner are GONE (deliberate
  // departure 1); dismissing stores a persistent flag and the row never
  // returns on that device. No permission prompt is ever raised on load.
  const [pushDismissed, setPushDismissed] = useState(() => {
    try { return localStorage.getItem('portal_push_dismissed') === '1' } catch { return false }
  })
  const pushAutoRegisterTried = useRef(false)
"""
assert old_push_state in s, "push state block not found"
s = s.replace(old_push_state, new_push_state)

# ── 4. load(): mark refreshError / refreshedAt (additive only) ───────────────
# 4a. RPC error on a background refresh → show the strip
s = s.replace(
    """          setErrorMsg(`خطأ في الخادم: ${error.message || 'خطأ غير معروف'} (كود: ${error.code || '؟'})`)
        }
        return
      }""",
    """          setErrorMsg(`خطأ في الخادم: ${error.message || 'خطأ غير معروف'} (كود: ${error.code || '؟'})`)
        } else {
          setRefreshError(true)
        }
        return
      }""",
)
# 4b. success → clear the strip + stamp the footer time (both apply paths)
s = s.replace(
    """      if (isBackgroundRefresh) {
        let snapshot = ''""",
    """      setRefreshError(false)
      refreshedAtRef.current = new Date()
      if (isBackgroundRefresh) {
        let snapshot = ''""",
)
# 4c. thrown fetch error on a background refresh → show the strip
s = s.replace(
    """        setState('error')
        setErrorMsg('حدث خطأ أثناء التحميل')
      }
    }
  }, [])""",
    """        setState('error')
        setErrorMsg('حدث خطأ أثناء التحميل')
      } else {
        setRefreshError(true)
      }
    }
  }, [])""",
)

# ── 5. TASK44e modal effect → quiet-only logic (§6.1) ────────────────────────
old_effect = """  // ─── TASK44e: «يطلب تفعيل الإشعارات علطول» ──────────────────────────
  // أول ما البوابة تجهز: مودال فوري يطلب التفعيل (مرة كل جلسة — الإخفاء
  // بيتحفظ في sessionStorage)، واللي سمحوا قبل كده من غير اشتراك محفوظ
  // على الجهاز ده بيتسجللهم صامت من غير أي سؤال تاني.
  useEffect(() => {
    if (state !== 'ready') return
    if (typeof Notification === 'undefined' || !window.isSecureContext) return
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    let marker = false
    try { marker = localStorage.getItem(`nokhba_push_ok_${tokenRef.current}`) === '1' } catch { /* private mode */ }
    if (Notification.permission === 'default') {
      if (!marker && !pushBannerDismissed && !pushAutoRegisterTried.current) {
        pushAutoRegisterTried.current = true
        setPushModalOpen(true)
      }
      return
    }
    if (Notification.permission === 'granted' && !marker && !pushAutoRegisterTried.current) {
      // تسجيل صامت — الإذن متسمح بالفعل فمفيش بوب أب من المتصفح أصلاً
      pushAutoRegisterTried.current = true
      handleEnableParentPush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const handleEnableFromModal = async () => {
    await handleEnableParentPush()
    setPushModalOpen(false)
  }

  const handleDismissPushModal = () => {
    setPushModalOpen(false)
    setPushBannerDismissed(true)
    try { sessionStorage.setItem('nokhba_push_banner_dismissed', '1') } catch { /* private mode */ }
  }
"""
new_effect = """  // Appendix A §6.1 — NO permission prompt on load. The only automated path
  // left: a device that already granted permission but has no stored
  // subscription registers silently (no browser popup is involved).
  useEffect(() => {
    if (state !== 'ready') return
    if (typeof Notification === 'undefined' || !window.isSecureContext) return
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    let marker = false
    try { marker = localStorage.getItem(`nokhba_push_ok_${tokenRef.current}`) === '1' } catch { /* private mode */ }
    if (Notification.permission === 'granted' && !marker && !pushAutoRegisterTried.current) {
      pushAutoRegisterTried.current = true
      handleEnableParentPush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
"""
assert old_effect in s, "TASK44e effect not found"
s = s.replace(old_effect, new_effect)

# ── 6. Replace everything from the Loading block to the helpers banner ──────
A = s.index("  // ─── Loading ───")
mB = re.search(r"// ═+\n// Helpers\n// ═+\n", s)
assert mB, "helpers banner not found"
B = mB.start()
new_tail = """  // ─── Ready — the approved portal design (Appendix A). Everything below
  // is presentation + internal screen state; the data layer above is
  // untouched. ───
  // Notification read handlers (same RPCs and optimistic merge as before —
  // now driven from the notifications screen via the bell).
  const handleMarkNotifRead = async (notifId) => {
    if (!tokenRef.current) return
    const { error } = await supabase.rpc('mark_notification_read', { p_notification_id: notifId, p_token: tokenRef.current })
    if (error) {
      console.warn('[PublicQRPage] mark_notification_read failed:', error.message)
      return
    }
    optimisticRef.current.readNotifIds.add(notifId)
    setPortal(prev => ({
      ...prev,
      notifications: (prev.notifications || []).map(n => n.id === notifId ? { ...n, is_read: true } : n),
      unreadNotificationCount: Math.max(0, Number(prev.unreadNotificationCount || 0) - 1),
    }))
  }

  const handleMarkAllRead = async () => {
    if (!tokenRef.current) return
    const { error } = await supabase.rpc('mark_all_notifications_read', { p_token: tokenRef.current })
    if (error) {
      console.warn('[PublicQRPage] mark_all_notifications_read failed:', error.message)
      return
    }
    optimisticRef.current.allRead = true
    setPortal(prev => ({
      ...prev,
      notifications: (prev.notifications || []).map(n => ({ ...n, is_read: true })),
      unreadNotificationCount: 0,
    }))
  }

  // Appendix A §3.12 — quiet row dismissal (persistent, per device).
  const dismissQuiet = () => {
    setPushDismissed(true)
    try { localStorage.setItem('portal_push_dismissed', '1') } catch { /* private mode */ }
  }

  // Quiz submission (migration 058) — the SAME RPC the /hw page uses. The
  // optimistic merge keeps the row in «اتسلّم» against racing refreshes.
  const handleSubmitQuiz = async (task, answers) => {
    if (!tokenRef.current) return null
    const questions = Array.isArray(task?.questions) ? task.questions : []
    const answerArr = questions.map((_, i) => (Number.isInteger(answers?.[i]) ? answers[i] : null))
    const { data, error } = await supabase.rpc('submit_homework_task_answers', {
      p_token: tokenRef.current,
      p_task_id: task.id,
      p_answers: answerArr,
    })
    if (error) {
      console.warn('[PublicQRPage] submit_homework_task_answers failed:', error.message)
      throw new Error(error.message)
    }
    optimisticRef.current.homeworkDoneIds.add(task.id)
    setPortal((prev) => prev
      ? {
          ...prev,
          homework: prev.homework.map((h) => h.id === task.id
            ? {
                ...h,
                done: true,
                submission: {
                  score: data?.score,
                  max_score: data?.max_score,
                  correct_count: data?.correct_count,
                  question_count: data?.question_count,
                  submitted_at: data?.submitted_at || new Date().toISOString(),
                },
              }
            : h),
        }
      : prev)
    return data
  }

  return (
    <>
      <PortalApp
        state={state}
        portal={portal ? { ...portal, refreshedAt: refreshedAtRef.current } : null}
        errorMsg={errorMsg}
        refreshError={refreshError}
        onEnablePush={handleEnableParentPush}
        pushEnabled={parentPushEnabled}
        pushMessage={parentPushMessage}
        pushDismissed={pushDismissed}
        onDismissQuiet={dismissQuiet}
        onMarkNotificationRead={handleMarkNotifRead}
        onMarkAllNotificationsRead={handleMarkAllRead}
        onMarkHomeworkDone={handleMarkHomeworkDone}
        onSubmitQuiz={handleSubmitQuiz}
        onStartOnlineExam={startOnlineExam}
        oeHighlightId={oeHighlightId}
        onDownloadReport={handleDownloadReport}
        downloadingReport={downloading}
        onOpenQR={() => setShowQR(true)}
        qrDataUrl={qrDataUrl}
        linkCopied={linkCopied}
        onCopyLink={handleCopyLink}
        onShareLink={handleShareLink}
        onDownloadQR={handleDownloadQR}
        brandingLogoUrl={portal.branding?.logo_url || '/nokhba-mark.svg'}
      />
      {/* Online exam player overlay (057) — server-deadline countdown, unchanged */}
      {oeActive && (
        <OnlineExamPlayer
          state={oeActive}
          onClose={() => {
            if (oeActive.result || window.confirm('لو خرجت دلوقتي الوقت بيكمل وإجاباتك المحفوظة بتفضل — تخرج؟')) {
              setOeActive(null)
            }
          }}
          onPick={setOeAnswer}
          onSubmit={submitOnlineExam}
        />
      )}
    </>
  )
}

"""
s = s[:A] + new_tail + s[B:]

open(P, "w", encoding="utf-8").write(s)
print(f"OK — {orig_len} → {len(s)} chars")
