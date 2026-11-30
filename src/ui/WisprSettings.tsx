import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { Language } from '../core/parser'
import { supportsWisprDictation, wisprTokenExpiry } from '../core/wispr'
import { local } from './copy'

interface WisprSettingsProps {
  language: Language
  token: string
  onTokenChange: (token: string) => void
}

export function WisprSettings({ language, token, onTokenChange }: WisprSettingsProps) {
  const t = local(language)
  const request = useRef<AbortController | null>(null)
  const [status, setStatus] = useState<'idle' | 'pending' | 'key' | 'token' | 'unavailable'>('idle')

  useEffect(() => () => request.current?.abort(), [])

  async function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const credential = String(new FormData(form).get('credential') ?? '').trim()
    form.reset()

    if (wisprTokenExpiry(credential)) {
      setStatus('idle')
      onTokenChange(credential)
      return
    }
    if (!/^fl-[A-Za-z0-9._~-]{1,253}$/.test(credential)) {
      setStatus(credential.startsWith('fl-') ? 'key' : 'token')
      return
    }

    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setStatus('pending')

    try {
      const response = await fetch('/api/wispr-token', {
        method: 'POST', headers: { Authorization: `Bearer ${credential}` },
        cache: 'no-store', redirect: 'error', signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (response.status === 401) return setStatus('key')
      if (!response.ok) return setStatus('unavailable')
      const { access_token } = await response.json()
      if (controller.signal.aborted) return
      if (typeof access_token !== 'string' || !wisprTokenExpiry(access_token)) return setStatus('unavailable')
      setStatus('idle')
      onTokenChange(access_token)
    } catch {
      if (!controller.signal.aborted) setStatus('unavailable')
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  const error = status === 'key'
    ? t('Check that this is an active API key from an approved Wispr organization.', 'पक्का करें कि यह किसी स्वीकृत Wispr संगठन की सक्रिय API कुंजी है।', 'ખાતરી કરો કે આ માન્ય Wispr સંસ્થાની સક્રિય API કી છે.')
    : status === 'token'
      ? t('Use a Wispr organization key or a client token that expires within an hour.', 'Wispr संगठन की कुंजी या एक घंटे के भीतर समाप्त होने वाला क्लाइंट टोकन इस्तेमाल करें।', 'Wispr સંસ્થાની કી અથવા એક કલાકમાં સમાપ્ત થતું ક્લાયન્ટ ટોકન વાપરો.')
      : status === 'unavailable'
        ? t('Wispr setup is unavailable. You can still type or use browser dictation.', 'Wispr सेटअप उपलब्ध नहीं है। आप टाइप कर सकते हैं या ब्राउज़र डिक्टेशन इस्तेमाल कर सकते हैं।', 'Wispr સેટઅપ ઉપલબ્ધ નથી. તમે ટાઇપ કરી શકો છો અથવા બ્રાઉઝર ડિક્ટેશન વાપરી શકો છો.')
        : ''

  return (
    <section className="panel settings-group" aria-labelledby="wispr-title">
      <h2 id="wispr-title">Wispr Flow</h2>
      <p>{t('Optional dictation for approved Wispr organizations. While enabled, the mic sends your speech to Wispr Flow for transcription.', 'Wispr के स्वीकृत संगठनों के लिए वैकल्पिक डिक्टेशन। चालू होने पर आपकी आवाज़ लिखने के लिए Wispr Flow को भेजी जाती है।', 'માન્ય Wispr સંસ્થાઓ માટે વૈકલ્પિક ડિક્ટેશન. સક્રિય હોય ત્યારે માઇક લખાણ બનાવવા તમારો અવાજ Wispr Flowને મોકલે છે.')}</p>
      {!supportsWisprDictation() ? (
        <p role="status">{t('Wispr dictation is unavailable in this browser.', 'इस ब्राउज़र में Wispr डिक्टेशन उपलब्ध नहीं है।', 'આ બ્રાઉઝરમાં Wispr ડિક્ટેશન ઉપલબ્ધ નથી.', 'Is browser mein Wispr dictation available nahi hai.')}</p>
      ) : token ? (
        <>
          <p role="status">{t('Ready to connect when you use the microphone.', 'माइक्रोफ़ोन इस्तेमाल करने पर Wispr से कनेक्शन शुरू होगा।', 'માઇક્રોફોન વાપરશો ત્યારે Wispr સાથે કનેક્શન શરૂ થશે.', 'Microphone use karne par Wispr se connection shuru hoga.')}</p>
          <button className="button secondary-button" type="button" onClick={() => onTokenChange('')}>
            {t('Turn off Wispr dictation', 'Wispr डिक्टेशन बंद करें', 'Wispr ડિક્ટેશન બંધ કરો')}
          </button>
        </>
      ) : (
        <>
          <a className="text-button" href="https://platform.wisprflow.ai" target="_blank" rel="noopener noreferrer" style={{ minHeight: 48 }}>
            {t('Open Wispr developer portal', 'Wispr डेवलपर पोर्टल खोलें', 'Wispr ડેવલપર પોર્ટલ ખોલો')} <ArrowUpRight size={17} aria-hidden="true" />
          </a>
          <form className="form-field" aria-labelledby="wispr-title" autoComplete="off" onSubmit={enable}>
            <label className="form-field" htmlFor="wispr-credential">
              {t('Organization API key or client token', 'संगठन की API कुंजी या क्लाइंट टोकन', 'સંસ્થાની API કી અથવા ક્લાયન્ટ ટોકન')}
              <input id="wispr-credential" name="credential" type="password" className="setting-option" autoComplete="off"
                aria-describedby="wispr-credentials-info" maxLength={4096} spellCheck={false} required disabled={status === 'pending'} />
            </label>
            <small id="wispr-credentials-info">{t('The app sends your API key to Wispr once to create a temporary token for this tab.', 'ऐप इस टैब के लिए अस्थायी टोकन बनाने के लिए आपकी API कुंजी एक बार Wispr को भेजता है।', 'આ ઍપ આ ટૅબ માટે કામચલાઉ ટોકન બનાવવા તમારી API કી એક વાર Wisprને મોકલે છે.')}</small>
            <button className="button secondary-button" type="submit" disabled={status === 'pending'}>
              {status === 'pending' ? t('Enabling…', 'चालू हो रहा है…', 'સક્રિય થઈ રહ્યું છે…') : t('Enable Wispr dictation', 'Wispr डिक्टेशन चालू करें', 'Wispr ડિક્ટેશન સક્રિય કરો')}
            </button>
            {error && <p className="notice notice--warn" role="status">{error}</p>}
          </form>
        </>
      )}
    </section>
  )
}
