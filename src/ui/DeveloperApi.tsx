import { useEffect, useRef, useState } from 'react'
import type { Language } from '../core/parser'
import { local, locales } from './copy'

const keyEndpoint = '/api/v1/keys'

type Key = { key: string; expiresAt: string; revealed: boolean }
type Notice = 'created' | 'hidden' | 'copied' | 'revoked' | 'invalid' | 'expired' | 'rate-limit' | 'generate-failed' | 'revoke-failed' | 'copy-failed'

export function useDeveloperApiKey() {
  const [key, setKey] = useState<Key | null>(null)
  const [pending, setPending] = useState<'generate' | 'revoke' | 'copy' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const expiresAt = key?.expiresAt

  useEffect(() => {
    if (!expiresAt) return
    const timeout = window.setTimeout(() => {
      setKey(null)
      setNotice('expired')
    }, Math.max(0, Date.parse(expiresAt) - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [expiresAt])

  async function generate() {
    setPending('generate')
    setNotice(null)
    try {
      const response = await fetch(keyEndpoint, { method: 'POST', cache: 'no-store', redirect: 'error' })
      if (response.status === 429) return setNotice('rate-limit')
      if (response.status !== 201) return setNotice('generate-failed')
      const data = await response.json()
      const remaining = typeof data?.expiresAt === 'string' ? Date.parse(data.expiresAt) - Date.now() : NaN
      if (typeof data?.key !== 'string' || !/^vp_test_[A-Za-z0-9_-]{43}$/.test(data.key) ||
        !(remaining > 0 && remaining <= 3_600_000)) return setNotice('generate-failed')
      setKey({ key: data.key, expiresAt: data.expiresAt, revealed: true })
      setNotice('created')
    } catch {
      setNotice('generate-failed')
    } finally {
      setPending(null)
    }
  }

  async function revoke() {
    if (!key) return
    setPending('revoke')
    setNotice(null)
    try {
      const response = await fetch(keyEndpoint, {
        method: 'DELETE', headers: { Authorization: `Bearer ${key.key}` }, cache: 'no-store', redirect: 'error',
      })
      if (response.status !== 204 && response.status !== 401) {
        if (Date.parse(key.expiresAt) > Date.now()) setNotice('revoke-failed')
        return
      }
      setKey(null)
      setNotice(response.status === 204 ? 'revoked' : 'invalid')
    } catch {
      if (Date.parse(key.expiresAt) > Date.now()) setNotice('revoke-failed')
    } finally {
      setPending(null)
    }
  }

  function hide(result: 'copied' | 'hidden') {
    if (!key || Date.parse(key.expiresAt) <= Date.now()) return
    setKey(current => current && { ...current, revealed: false })
    setNotice(result)
  }

  async function copy(onSuccess: () => void) {
    if (!key || Date.parse(key.expiresAt) <= Date.now()) return
    setPending('copy')
    try {
      await navigator.clipboard.writeText(key.key)
      onSuccess()
      hide('copied')
    } catch {
      if (Date.parse(key.expiresAt) > Date.now()) setNotice('copy-failed')
    } finally {
      setPending(null)
    }
  }

  return { key, pending, notice, generate, revoke, hide, copy }
}

export function DeveloperApi({ language, apiKey }: { language: Language; apiKey: ReturnType<typeof useDeveloperApiKey> }) {
  const t = local(language)
  const { key, pending, notice, generate, revoke, hide, copy } = apiKey
  const lifecycleButton = useRef<HTMLButtonElement>(null)
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const messages = {
    created: t('Key generated. Copy it now or hide it.', 'कुंजी बन गई। अभी कॉपी करें या छिपाएँ।', 'કી બની ગઈ. હમણાં કૉપી કરો અથવા છુપાવો.', 'Key ban gayi. Abhi copy karein ya hide karein.'),
    hidden: t('Key hidden.', 'कुंजी छिपा दी गई।', 'કી છુપાવી દીધી.', 'Key hide ho gayi.'),
    copied: t('Key copied and hidden.', 'कुंजी कॉपी करके छिपा दी गई।', 'કી કૉપી કરીને છુપાવી દીધી.', 'Key copy aur hide ho gayi.'),
    revoked: t('Key revoked.', 'कुंजी रद्द हो गई।', 'કી રદ થઈ ગઈ.', 'Key revoke ho gayi.'),
    invalid: t('This key is already inactive.', 'यह कुंजी अब सक्रिय नहीं है।', 'આ કી હવે સક્રિય નથી.', 'Yeh key ab active nahi hai.'),
    expired: t('Key expired. Generate a new one to continue.', 'कुंजी की अवधि समाप्त हो गई। जारी रखने के लिए नई कुंजी बनाएँ।', 'કીની મુદત પૂરી થઈ. ચાલુ રાખવા નવી કી બનાવો.', 'Key expire ho gayi. Jaari rakhne ke liye nayi key banayein.'),
    'rate-limit': t('Too many active keys. Revoke one or wait for it to expire.', 'बहुत ज़्यादा कुंजियाँ सक्रिय हैं। कोई एक रद्द करें या उसकी अवधि समाप्त होने दें।', 'ઘણી કી સક્રિય છે. એક રદ કરો અથવા તેની મુદત પૂરી થવા દો.', 'Bahut zyada keys active hain. Ek revoke karein ya uske expire hone ka intezar karein.'),
    'generate-failed': t('Couldn’t generate a key. Check that the VaaniPay backend is running and try again.', 'कुंजी नहीं बन सकी। देखें कि VaaniPay बैकएंड चल रहा है और फिर कोशिश करें।', 'કી બની શકી નહીં. VaaniPay બૅકએન્ડ ચાલુ છે તે તપાસો અને ફરી પ્રયાસ કરો.', 'Key generate nahi hui. Check karein ki VaaniPay backend chal raha hai aur phir try karein.'),
    'revoke-failed': t('Couldn’t revoke the key. Try again or let it expire.', 'कुंजी रद्द नहीं हो सकी। फिर कोशिश करें या इसकी अवधि समाप्त होने दें।', 'કી રદ થઈ શકી નહીં. ફરી પ્રયાસ કરો અથવા તેની મુદત પૂરી થવા દો.', 'Key revoke nahi hui. Dobara try karein ya ise expire hone dein.'),
    'copy-failed': t('Clipboard access failed. Select and copy the key manually.', 'क्लिपबोर्ड नहीं खुल सका। कुंजी चुनें और खुद कॉपी करें।', 'ક્લિપબોર્ડ ખૂલી શક્યું નહીં. કી પસંદ કરીને જાતે કૉપી કરો.', 'Clipboard access nahi mila. Key select karke khud copy karein.'),
  }
  const warning = notice === 'rate-limit' || notice?.endsWith('-failed')
  const generateLabel = t('Generate API key', 'API कुंजी बनाएँ', 'API કી બનાવો', 'API key banayein')

  return (
    <section className="panel settings-group developer-api" aria-labelledby="developer-api-title">
      <h2 id="developer-api-title">{t('Developer API', 'डेवलपर API', 'ડેવલપર API', 'Developer API')}</h2>
      <p>{t('Use your own backend to interpret demo payment instructions for human review. The sandbox has no access to contacts or real payments.', 'डेमो भुगतान निर्देश समझने के लिए अपने बैकएंड से API इस्तेमाल करें और नतीजे की खुद जाँच करें। सैंडबॉक्स को संपर्कों या असली भुगतानों की पहुँच नहीं है।', 'ડેમો ચુકવણીની સૂચનાઓ સમજવા તમારા બૅકએન્ડથી API વાપરો અને પરિણામ જાતે ચકાસો. સૅન્ડબૉક્સને સંપર્કો કે વાસ્તવિક ચુકવણીની ઍક્સેસ નથી.', 'Demo payment instructions samajhne ke liye apne backend se API use karein aur result khud review karein. Sandbox contacts aur asli payments access nahi karta.')}</p>
      {isLocal ? (
        <>
          <p><code>POST /api/v1/interpret</code></p>
          {key && (
            <p className="guidance-text">
              {t('Expires', 'समाप्ति', 'મુદત પૂરી થશે', 'Expires')} <time dateTime={key.expiresAt}>{new Intl.DateTimeFormat(locales[language], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(key.expiresAt))}</time>
            </p>
          )}
          {!key && <small className="guidance-text">{t('Keys expire automatically. You can revoke a key from this tab until you reload or close it.', 'कुंजियों की अवधि अपने-आप समाप्त होती है। टैब रीफ़्रेश या बंद करने से पहले यहाँ से कुंजी रद्द कर सकते हैं।', 'કીની મુદત આપમેળે પૂરી થાય છે. ટૅબ રીલોડ કે બંધ કરતાં પહેલાં અહીંથી કી રદ કરી શકો છો.', 'Keys apne aap expire hoti hain. Tab reload ya close karne se pehle yahan se key revoke kar sakte hain.')}</small>}
          {key?.revealed && <textarea className="developer-api-key" value={key.key} dir="ltr" rows={2} readOnly
            aria-label={t('Generated API key', 'बनाई गई API कुंजी', 'બનાવેલી API કી', 'Generated API key')} />}
          <div className="flow-actions">
            {key?.revealed && (
              <>
                <button className="button primary-button" type="button" aria-disabled={pending !== null} onClick={event => {
                  if (pending) return
                  const button = event.currentTarget
                  void copy(() => {
                    if (document.activeElement === button) lifecycleButton.current?.focus()
                  })
                }}>
                  {pending === 'copy' ? t('Copying…', 'कॉपी कर रहे हैं…', 'કૉપી કરી રહ્યા છીએ…', 'Copy ho rahi hai…')
                    : t('Copy key', 'कुंजी कॉपी करें', 'કી કૉપી કરો', 'Key copy karein')}
                </button>
                <button className="button secondary-button" type="button" disabled={pending !== null} onClick={() => {
                  lifecycleButton.current?.focus()
                  hide('hidden')
                }}>{t('Hide key', 'कुंजी छिपाएँ', 'કી છુપાવો', 'Key hide karein')}</button>
              </>
            )}
            <button ref={lifecycleButton} className="button secondary-button" type="button" aria-disabled={pending !== null}
              onClick={() => { if (!pending) void (key ? revoke() : generate()) }}>
              {pending === 'generate' ? t('Generating…', 'बना रहे हैं…', 'બનાવી રહ્યા છીએ…', 'Generate ho rahi hai…')
                : pending === 'revoke' ? t('Revoking…', 'रद्द कर रहे हैं…', 'રદ કરી રહ્યા છીએ…', 'Revoke ho rahi hai…')
                  : key ? t('Revoke key', 'कुंजी रद्द करें', 'કી રદ કરો', 'Key revoke karein') : generateLabel}
            </button>
          </div>
          <p className={warning ? 'notice notice--warn' : 'guidance-text'} role="status" aria-atomic="true">{notice && messages[notice]}</p>
        </>
      ) : <p className="guidance-text">{t('Open a local VaaniPay instance to generate a key and use the sandbox API.', 'कुंजी बनाने और सैंडबॉक्स API इस्तेमाल करने के लिए VaaniPay अपनी मशीन पर खोलें।', 'કી બનાવવા અને સૅન્ડબૉક્સ API વાપરવા VaaniPay તમારા કમ્પ્યુટર પર ખોલો.', 'Key generate karne aur sandbox API use karne ke liye VaaniPay apne computer par kholein.')}</p>}
    </section>
  )
}
