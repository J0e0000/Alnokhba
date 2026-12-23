import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import Icon from '../components/icons'

const ToastContext = createContext(null)

let idCounter = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  // action (اختياري): { label, onClick } — زر جوه التوست نفسه (مثال: استرجاع
  // بعد الأرشفة التلقائية). اختياري فلا كل المستدعين الحاليين بتأثر.
  const showToast = useCallback((message, type = 'info', duration = 3500, action = null) => {
    const id = ++idCounter
    let added = false
    setToasts((prev) => {
      if (prev.some((toast) => toast.message === message && toast.type === type)) return prev
      added = true
      return [...prev.slice(-3), { id, message, type, action }]
    })
    if (added) setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), duration)
  }, [])

  const dismiss = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), [])

  const styles = {
    success: 'glass-card border-emerald-500/30 text-emerald-300',
    error: 'glass-card border-rose-500/30 text-rose-300',
    info: 'glass-card border-brand-gold/40 text-fg',
    warning: 'glass-card border-amber-500/40 text-amber-400',
  }
  const icons = { success: 'check', error: 'x', info: 'info', warning: 'alert-circle' }
  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* pointer-events-none on the wrapper: an EMPTY toast stack must never
          intercept clicks on content underneath (blocker bug). Individual
          toasts re-enable pointer events. */}
      <div className="fixed nk-float-clear left-4 z-[100] space-y-2 max-w-xs w-full pointer-events-none" dir="rtl">
        {toasts.map((t) => (
          <div key={t.id} onClick={() => dismiss(t.id)}
            className={`pointer-events-auto border rounded-xl shadow-lg px-4 py-3 text-sm font-semibold flex items-center gap-2 cursor-pointer animate-[fadeIn_0.2s_ease] ${styles[t.type]}`}>
            <span className="inline-flex align-middle"><Icon name={icons[t.type]} size={16} /></span>
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                className="shrink-0 rounded-lg px-2.5 py-1 text-[.72rem] font-extrabold bg-white/10 border border-current/30 hover:bg-white/20"
                onClick={(e) => { e.stopPropagation(); try { t.action.onClick?.() } catch { /* never break the toast */ } dismiss(t.id) }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
