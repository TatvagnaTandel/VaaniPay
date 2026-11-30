import { createRoot } from 'react-dom/client'
import App from './App'
import { WaitingForSession } from './ui/session'
import './styles.css'

const root = createRoot(document.getElementById('root')!)
const locks = navigator.locks

if (locks) {
  const lockName = 'vaanipay.session'
  const session = new AbortController()
  let releaseLock: (() => void) | undefined

  window.addEventListener('pagehide', event => {
    if (!event.persisted) return
    session.abort()
    root.unmount()
    releaseLock?.()
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload()
  })

  const openWallet = () => {
    if (session.signal.aborted) return
    root.render(<App />)
    return new Promise<void>(resolve => { releaseLock = resolve })
  }

  void locks.request(lockName, { ifAvailable: true }, lock => lock ? openWallet() : undefined)
    .then(() => {
      if (session.signal.aborted) return
      root.render(<WaitingForSession />)
      return locks.request(lockName, { signal: session.signal }, openWallet)
    })
    .catch(() => {
      if (!session.signal.aborted) root.render(<WaitingForSession unavailable />)
    })
} else {
  // shortcut: tab-only storage without Web Locks, use transactional storage for a shared ledger there.
  root.render(<App scope="sessionStorage" />)
}
