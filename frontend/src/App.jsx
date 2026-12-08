import { useState, useEffect, Suspense, lazy } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './context/ToastContext'
import { ThemeProvider } from './context/ThemeContext'
import { LanguageProvider } from './context/LanguageContext'
import { UndoProvider } from './context/UndoContext'
import { BrandingProvider } from './context/BrandingContext'
import { WorkspaceProvider } from './store/WorkspaceStore'
import { UIProvider } from './shell/UIContext'
import AppShell from './shell/AppShell'
import Login from './pages/Login'
import LandingPage from './pages/LandingPage'
import ProductionErrorBoundary from './components/ProductionErrorBoundary'
import SupportAccessBanner from './components/SupportAccessBanner'
import WhatsAppHandoffBar from './components/WhatsAppHandoffBar'

/* PERF (performance round): the whole app used to ship as ONE eager bundle —
   the admin dashboard, the 1,197-line parents' QR portal, onboarding,
   status pages, signup/reset flows were all parsed and executed on every
   load by every user, together with chart.js, html5-qrcode, jspdf, qrcode
   and html2canvas-pro. Login and the landing page stay eager (they are the
   anonymous entry points); everything else is code-split and streams in on
   demand over the existing branded boot splash. */

/* LAZY STALL BUSTER (stuck-boot fix, 2026-11-05): a dynamic import() whose
   TCP connection STALLS on a mobile network never settles — the Suspense
   fallback («جاري التحميل...») would sit there FOREVER with no timeout and
   no error. Race every lazy chunk against a 30s timer: on a stall the
   rejection reaches the surrounding error boundary (AreaErrorBoundary /
   ProductionErrorBoundary) which shows the RECOVERY card (reload + hard
   reset). A slow-but-progressing download still wins the race — only a
   fully silent stall trips this. */
function lazySafe(loader) {
  return lazy(() => Promise.race([
    Promise.resolve().then(loader),
    new Promise((_, reject) => setTimeout(() => reject(new Error('lazy-chunk-stall-timeout')), 30000)),
  ]))
}

const ResetPassword = lazySafe(() => import('./pages/ResetPassword'))
const AdminDashboard = lazySafe(() => import('./pages/AdminDashboard'))
const SubscriptionGate = lazySafe(() => import('./pages/SubscriptionGate'))
const PublicQRPage = lazySafe(() => import('./pages/PublicQRPage'))
// /hw/:token — صفحة الواجبات المخصصة (Task 44d): عامة بالتوكن بدون تسجيل دخول
const PublicHomeworkPage = lazySafe(() => import('./pages/PublicHomeworkPage'))
const Onboarding = lazySafe(() => import('./pages/Onboarding'))
const StatusPage = lazySafe(() => import('./pages/StatusPage'))
const PrivacyPage = lazySafe(() => import('./pages/PrivacyPage'))
const TermsPage = lazySafe(() => import('./pages/TermsPage'))
const RefundPage = lazySafe(() => import('./pages/RefundPage'))
const AuthAction = lazySafe(() => import('./pages/AuthAction'))
const Signup = lazySafe(() => import('./pages/Signup'))
const MarketingRouter = lazySafe(() => import('./marketing/MarketingRouter'))
const LandingNew = lazySafe(() => import('./landing-new/LandingNew'))
const CentersApp = lazySafe(() => import('./centers/CentersApp'))

const PageFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-brand-bg text-fg-subtle text-sm">
    جاري التحميل...
  </div>
)

/**
 * Check if the current path is the public QR page.
 * No auth required for /qr/:token routes.
 */
function isPublicQRPath() {
  return /^\/qr\//.test(window.location.pathname)
}

// /hw/:token — صفحة الواجبات المخصصة (Task 44d): عامة بالتوكن بدون تسجيل دخول
function isPublicHWPath() {
  return /^\/hw\//.test(window.location.pathname)
}

// /centers — EL NO5BA CENTERS (separate product, same ecosystem/auth/branding).
function isCentersPath() {
  return window.location.pathname === '/centers' || /^\/centers(\/|$)/.test(window.location.pathname)
}

// Auth gate for the Centers product: same session requirement as the EDU app.
function CentersRoot() {
  const { session, loading } = useAuth()
  useEffect(() => {
    if (!loading && !session) window.location.assign('/?auth=login')
  }, [loading, session])
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-brand-bg text-fg-subtle text-sm">جاري التحميل...</div>
  }
  if (!session) {
    return <div className="min-h-screen flex items-center justify-center bg-brand-bg text-fg-subtle text-sm">جاري تحويلك لتسجيل الدخول...</div>
  }
  return <CentersApp />
}

function getAuthCallbackError() {
  const hash = window.location.hash.replace(/^#/, '')
  if (!hash) return null
  const params = new URLSearchParams(hash)
  const code = params.get('error_code') || params.get('error')
  if (!code) return null
  const normalized = `${code} ${params.get('error_description') || ''}`.toLowerCase()
  if (normalized.includes('otp_expired') || normalized.includes('access_denied') || normalized.includes('expired') || normalized.includes('invalid')) return 'expired'
  return 'network'
}

function getRequestedAuthView() {
  const requested = new URLSearchParams(window.location.search).get('auth')
  return requested === 'signup' ? 'signup' : 'login'
}

function getAuthActionPath() {
  const path = window.location.pathname
  return /^\/(auth\/(confirm|callback)|confirm|confirmation|email-confirmed)$/.test(path)
}

function getStatusPath() {
  const path = window.location.pathname
  if (path === '/404') return 404
  if (path === '/403' || path === '/unauthorized') return 403
  if (path === '/500') return 500
  if (path === '/network-error') return 'network'
  if (path === '/expired-link') return 'expired'
  return null
}

// /privacy — standalone public page (footer link on the landing page).
function isPrivacyPath() {
  return window.location.pathname === '/privacy'
}

// /terms — standalone public page (signup consent line + footer).
function isTermsPath() {
  return window.location.pathname === '/terms'
}

// /refund — standalone public page (owner-approved four terms).
function isRefundPath() {
  return window.location.pathname === '/refund'
}

// Public marketing site pages (Phase 2 architecture): /features /solutions
// /pricing /resources/* /about /contact /trial — no auth, rendered outside
// the auth Gate so the operational app stays fully separated.
function isMarketingPath() {
  return /^\/(features|solutions|pricing|resources|about|contact|trial)(\/.*)?$/.test(window.location.pathname)
}

function Gate() {
  const { session, profile, loading, isSubscriptionActive, passwordRecovery, supportSession, retryProfile, refreshProfile } = useAuth()
  const [authView, setAuthView] = useState(getRequestedAuthView)
  const [adminView, setAdminView] = useState(false)
  const [onboardingDone, setOnboardingDone] = useState(false)

  // جلسة وصول دعم نشطة → نعرض لوحة المستخدم المستهدف (مش لوحة الأدمن)
  useEffect(() => { if (supportSession) setAdminView(false) }, [supportSession])

  if (window.location.pathname === '/landing-new') return <Suspense fallback={<PageFallback />}><LandingNew /></Suspense>

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-bg text-fg-subtle text-sm">
        جاري التحميل...
      </div>
    )
  }

  if (isPrivacyPath()) return <Suspense fallback={<PageFallback />}><PrivacyPage /></Suspense>
  if (isTermsPath()) return <Suspense fallback={<PageFallback />}><TermsPage /></Suspense>
  if (isRefundPath()) return <Suspense fallback={<PageFallback />}><RefundPage /></Suspense>

  // Public marketing pages — outside the auth gate entirely.
  if (isMarketingPath()) {
    return (
      <ProductionErrorBoundary>
        <ThemeProvider>
          <Suspense fallback={<PageFallback />}><MarketingRouter /></Suspense>
        </ThemeProvider>
      </ProductionErrorBoundary>
    )
  }

  if (passwordRecovery) return <Suspense fallback={<PageFallback />}><ResetPassword /></Suspense>

  if (!session) {
    const authRequested = new URLSearchParams(window.location.search).get('auth')
    if (!authRequested) return <LandingPage onLogin={() => { window.location.assign('/?auth=login') }} onSignup={() => { window.location.assign('/?auth=signup') }} />
    return authView === 'login'
      ? <Login onSwitchToSignup={() => { window.location.assign('/?auth=signup') }} />
      : <Suspense fallback={<PageFallback />}><Signup onSwitchToLogin={() => { window.location.assign('/?auth=login') }} /></Suspense>
  }

  // Onboarding: if the user is logged in but hasn't completed onboarding yet
  // (account_type is null or they're an assistant with no accepted request)
  // show the Onboarding page. The flag is stored in localStorage so it
  // survives page refreshes — cleared on logout.
  const needsOnboarding = session && !onboardingDone && profile && (
    !profile.account_type ||
    profile.account_type === '' ||
    (profile.account_type === 'assistant' && !localStorage.getItem('assistant_request_sent'))
  )

  if (session && !profile) {
    // Profile fetch failed after retries. The provider self-heals in the
    // background (backoff loop + online/visibility triggers), so the copy
    // says so — and the primary button retries IN PLACE (no full reload).
    return <StatusPage
      code="network"
      body="تعذّر تحميل بيانات حسابك بسبب انقطاع مؤقت في الاتصال. بنحاول نرجع الاتصال تلقائيًا حالما يستقر — أو دوس إعادة المحاولة."
      onRetry={retryProfile}
      onHome={() => { window.location.href = '/?auth=login' }}
    />
  }

  if (needsOnboarding) {
    return <Suspense fallback={<PageFallback />}><Onboarding onComplete={async () => {
      setOnboardingDone(true)
      // If assistant sent a request, mark it so we show "pending" instead of onboarding
      try { localStorage.setItem('assistant_request_sent', '1') } catch {}
      // NO FULL PAGE RELOAD (owner rule «ممنوع أي إعادة تحميل تلقائية»):
      // the profile refresh happens IN PLACE — the provider refetches the row
      // so account_type lands without throwing the page away (state, scroll
      // and inputs all survive). If it fails, the provider's self-heal loop
      // keeps retrying in the background.
      try { await refreshProfile() } catch { /* self-heal continues */ }
    }} /></Suspense>
  }

  if (profile?.is_admin && adminView && !supportSession) {
    return <ProductionErrorBoundary><Suspense fallback={<PageFallback />}><AdminDashboard onBack={() => setAdminView(false)} /></Suspense></ProductionErrorBoundary>
  }

  // أثناء جلسة وصول الدعم نسمح بعرض بيانات حساب منتهي/غير مفعّل للفحص
  if (!isSubscriptionActive && !profile?.is_admin && !supportSession) return <Suspense fallback={<PageFallback />}><SubscriptionGate /></Suspense>

  return (
    <LanguageProvider>
      <BrandingProvider>
        <SettingsProvider>
          <UndoProvider>
            <WorkspaceProvider>
              <UIProvider teacherId={profile?.id}>
                <div className="min-h-screen flex flex-col">
                  {supportSession && (
                    <SupportAccessBanner onExit={() => { setAdminView(true) }} />
                  )}
                  <AppShell onOpenAdmin={supportSession ? undefined : () => setAdminView(true)} />
                  {/* Guaranteed WhatsApp path on iPhone: a real <a> link bar shown
                      whenever a send is prepared (Round 4 iOS fix). */}
                  <WhatsAppHandoffBar />
                </div>
              </UIProvider>
            </WorkspaceProvider>
          </UndoProvider>
        </SettingsProvider>
      </BrandingProvider>
    </LanguageProvider>
  )
}

export default function App() {
  // Public QR page — no auth, no providers needed
  if (isPublicQRPath()) {
    return <ProductionErrorBoundary><Suspense fallback={<PageFallback />}><PublicQRPage /></Suspense></ProductionErrorBoundary>
  }
  // صفحة الواجبات المخصصة (Task 44d) — no auth, no providers needed
  if (isPublicHWPath()) {
    return <ProductionErrorBoundary><Suspense fallback={<PageFallback />}><PublicHomeworkPage /></Suspense></ProductionErrorBoundary>
  }
  // EL NO5BA CENTERS — separate product; shares auth/branding, own workflow.
  if (isCentersPath()) {
    return (
      <ProductionErrorBoundary>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <Suspense fallback={<PageFallback />}><CentersRoot /></Suspense>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </ProductionErrorBoundary>
    )
  }
  if (getAuthActionPath()) {
    return <ProductionErrorBoundary><ThemeProvider><ToastProvider><AuthProvider><Suspense fallback={<PageFallback />}><AuthAction onDone={() => { window.location.replace('/?auth=login') }} /></Suspense></AuthProvider></ToastProvider></ThemeProvider></ProductionErrorBoundary>
  }
  const authCallbackError = getAuthCallbackError()
  if (authCallbackError) return <Suspense fallback={<PageFallback />}><StatusPage code={authCallbackError} onHome={() => { window.location.replace('/?auth=login') }} /></Suspense>
  const status = getStatusPath()
  if (status) return <Suspense fallback={<PageFallback />}><StatusPage code={status} /></Suspense>

  return (
    <ProductionErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <Gate />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ProductionErrorBoundary>
  )
}
