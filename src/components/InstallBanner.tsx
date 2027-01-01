import { useEffect, useState } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'chess-blunder-tracker/install-dismissed'

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches
  )
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

/**
 * Offers to install the PWA. Chrome fires `beforeinstallprompt` once the site
 * qualifies; we keep the event and replay it from our own button. iOS Safari has
 * no such event, so it gets a short hint instead.
 */
export function InstallBanner() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed || dismissed) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Private mode: the banner simply shows again next time.
    }
    setDismissed(true)
  }

  const install = async () => {
    if (!prompt) return
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice.outcome === 'accepted') setInstalled(true)
    setPrompt(null)
  }

  if (prompt) {
    return (
      <div className="install-banner">
        <span>Install Blunders on this phone to drill offline</span>
        <div className="row">
          <button type="button" className="primary" onClick={() => void install()}>
            Install app
          </button>
          <button type="button" className="ghost" onClick={dismiss}>
            Not now
          </button>
        </div>
      </div>
    )
  }

  if (isIos()) {
    return (
      <div className="install-banner">
        <span>Install on iPhone: tap Share, then “Add to Home Screen”</span>
        <button type="button" className="ghost" onClick={dismiss}>
          Got it
        </button>
      </div>
    )
  }

  return null
}
