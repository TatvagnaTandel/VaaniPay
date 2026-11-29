import { useEffect, useState } from 'react'
import type { Language } from '../core/parser'
import { languageNames, local, locales } from './copy'

const languageKey = 'vaanipay.language.v1'

function savedLanguage(): Language {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(languageKey) ?? 'null')
    return typeof value === 'string' && Object.hasOwn(languageNames, value) ? value as Language : 'en'
  } catch {
    return 'en'
  }
}

export function WaitingForSession({ unavailable = false }: { unavailable?: boolean }) {
  const [language, setLanguage] = useState(savedLanguage)
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === languageKey || event.key === null) setLanguage(savedLanguage())
    }
    window.addEventListener('storage', update)
    setLanguage(savedLanguage())
    return () => window.removeEventListener('storage', update)
  }, [])

  const t = local(language)
  return (
    <div className="app-shell" style={{ display: 'block' }}>
      <main className="app-main" lang={locales[language]}>
        <section className="panel wide-panel" aria-labelledby="session-title">
          <h1 id="session-title" className="page-title" tabIndex={-1} ref={heading => { heading?.focus() }}>
            {unavailable
              ? t('VaaniPay could not open', 'VaaniPay खुल नहीं सका', 'VaaniPay ખૂલી શક્યું નહીં', 'VaaniPay nahi khul saka')
              : t('VaaniPay is open in another tab', 'VaaniPay दूसरे टैब में खुला है', 'VaaniPay બીજા ટૅબમાં ખુલ્લું છે', 'VaaniPay doosre tab mein khula hai')}
          </h1>
          <p className="page-description">
            {unavailable
              ? t('Refresh this page to try again.', 'फिर से कोशिश करने के लिए पेज रीफ़्रेश करें।', 'ફરી પ્રયાસ કરવા માટે પેજ રિફ્રેશ કરો.', 'Dobara koshish karne ke liye page refresh karein.')
              : t('Close the other VaaniPay tab to continue here.', 'यहाँ जारी रखने के लिए VaaniPay का दूसरा टैब बंद करें।', 'અહીં આગળ વધવા માટે VaaniPayનું બીજું ટૅબ બંધ કરો.', 'Yahan jaari rakhne ke liye VaaniPay ka doosra tab band karein.')}
          </p>
        </section>
      </main>
    </div>
  )
}
