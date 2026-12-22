import { useState } from 'react'
import { Moon, Sun, Monitor } from 'lucide-react'
import { Button } from './Button'
import { applyTheme, getThemePref, type ThemePref } from '@/features/settings/theme'

const OPTIONS: { id: ThemePref; label: string; icon: React.ComponentType<any> }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
]

export function ThemeSwitcher() {
  const [open, setOpen] = useState(false)
  const pref = getThemePref()
  const active = OPTIONS.find((o) => o.id === pref)
  const ICONS: Record<ThemePref, React.ComponentType<any>> = {
    light: Sun,
    dark: Moon,
    system: Monitor,
  }
  const CurrentIcon = ICONS[pref] ?? Sun

  const labelColor =
    pref === 'dark' ? 'text-violet-300' : 'text-violet-600'

  function choose(p: ThemePref) {
    applyTheme(p)
    setOpen(false)
  }

  return (
    <div className="relative inline-block">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(!open)}
        aria-label="Theme switcher"
        className="px-3 gap-1.5"
      >
        <CurrentIcon className={`size-3.5 ${labelColor}`} aria-hidden />
        <span className="hidden sm:inline text-xs font-medium text-text-secondary">{active?.label}</span>
      </Button>

      {open && (
        <div
          className="absolute right-0 mt-3 w-48 rounded-lg border border-border-base bg-surface-raised shadow-xl z-50 animate-scale-in"
          onMouseLeave={() => setOpen(false)}
        >
          <div className="px-4 py-3 border-b border-border-base">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              Appearance
            </p>
          </div>
          <div className="py-1">
            {OPTIONS.map((o) => {
              const Icon = o.icon
              const isActive = pref === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => choose(o.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm transition-colors duration-200 ${
                    isActive
                      ? 'bg-violet-500/10 dark:bg-violet-500/20 border border-violet-500/30 dark:border-violet-500/30 text-violet-400 dark:text-violet-400'
                      : 'hover:bg-surface-hover dark:hover:bg-surface-elevated text-text-primary'
                  }`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1 text-text-primary">{o.label}</span>
                  {isActive && (
                    <span className="size-3 rounded-full bg-violet-600 dark:bg-violet-400" aria-hidden />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
