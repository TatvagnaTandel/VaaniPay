import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { QrPayload } from '../core/engine'
import type { Language } from '../core/parser'
import { cameraDecoder, closeCamera, openCamera, parsePaymentQR, positionHint, type PositionHint } from '../core/qr'
import { readAloud } from '../core/speech'
import { local } from './copy'

interface ScannerProps {
  language: Language
  onResult: (payload: QrPayload) => void
  onClose: () => void
  spoken?: boolean
}

type Status = PositionHint | 'idle' | 'opening' | 'aim' | 'notFound' | 'unavailable' | 'invalid' | 'multiple'

export function QRScanner({ language, onResult, onClose, spoken = false }: ScannerProps) {
  const titleId = useId()
  const fieldId = useId()
  const errorId = useId()
  const videoRef = useRef<HTMLVideoElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const releaseRef = useRef<(() => void) | null>(null)
  const resultRef = useRef(onResult)
  const [active, setActive] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [payload, setPayload] = useState('')
  const [invalidLink, setInvalidLink] = useState(false)
  const [voiceUnavailable, setVoiceUnavailable] = useState(false)

  useEffect(() => { resultRef.current = onResult }, [onResult])
  useEffect(() => { titleRef.current?.focus() }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!active || !video) return

    let disposed = false
    let stream: MediaStream | null = null
    let timer: number | undefined
    let previousValue: string | null = null
    let lastSeen = performance.now()

    function release() {
      disposed = true
      window.clearTimeout(timer)
      stream?.getVideoTracks().forEach(track => track.removeEventListener('ended', unavailable))
      closeCamera(stream)
      stream = null
      if (video) video.srcObject = null
      if (releaseRef.current === release) releaseRef.current = null
    }

    function unavailable() {
      if (disposed) return
      release()
      setStatus('unavailable')
      setActive(false)
    }

    async function begin(preview: HTMLVideoElement) {
      try {
        const acquired = await openCamera(navigator.mediaDevices)
        if (disposed) {
          closeCamera(acquired)
          return
        }
        stream = acquired
        stream.getVideoTracks().forEach(track => track.addEventListener('ended', unavailable, { once: true }))
        preview.srcObject = stream
        const [decode] = await Promise.all([cameraDecoder(), preview.play()])
        if (disposed) return
        setStatus('aim')
        lastSeen = performance.now()

        async function scan() {
          if (disposed) return
          try {
            if (!preview.videoWidth || !preview.videoHeight) {
              timer = window.setTimeout(scan, 180)
              return
            }

            const readings = await decode(preview)
            if (disposed) return
            if (readings.length === 1) {
              lastSeen = performance.now()
              const [reading] = readings
              const parsed = parsePaymentQR(reading.value)
              const hint = positionHint(reading.center, preview.videoWidth, preview.videoHeight)
              if (parsed && hint === 'steady' && previousValue === reading.value) {
                release()
                setActive(false)
                resultRef.current(parsed)
                return
              }
              previousValue = parsed && hint === 'steady' ? reading.value : null
              setStatus(parsed ? hint : 'invalid')
            } else {
              previousValue = null
              if (readings.length > 1) {
                lastSeen = performance.now()
                setStatus('multiple')
              } else if (performance.now() - lastSeen >= 4000) {
                setStatus('notFound')
              }
            }
            timer = window.setTimeout(scan, 180)
          } catch {
            unavailable()
          }
        }

        void scan()
      } catch {
        unavailable()
      }
    }

    releaseRef.current = release
    void begin(video)
    return release
  }, [active])

  const t = local(language)
  const guidance: Record<Status, string> = {
    idle: t('Start the camera or paste a UPI link below.', 'कैमरा चालू करें या नीचे UPI लिंक पेस्ट करें।', 'કૅમેરા ચાલુ કરો અથવા નીચે UPI લિંક પેસ્ટ કરો.', 'Camera shuru karein ya neeche UPI link paste karein.'),
    opening: t('Opening camera…', 'कैमरा खुल रहा है…', 'કૅમેરા ખૂલી રહ્યો છે…', 'Camera khul raha hai…'),
    aim: t('Point the camera at one UPI QR code.', 'कैमरा एक UPI QR कोड की ओर करें।', 'કૅમેરાને એક UPI QR કોડ તરફ રાખો.', 'Camera ek UPI QR code ki taraf karein.'),
    notFound: t('No QR code found. Bring the code into view or paste a UPI link below.', 'QR कोड नहीं मिला। कोड कैमरे के सामने लाएँ या नीचे UPI लिंक पेस्ट करें।', 'QR કોડ મળ્યો નથી. કોડ કૅમેરા સામે લાવો અથવા નીચે UPI લિંક પેસ્ટ કરો.', 'QR code nahi mila. Use camera ke saamne laayein ya neeche UPI link paste karein.'),
    unavailable: t('Camera unavailable. Check camera permissions or paste a UPI link below.', 'कैमरा उपलब्ध नहीं है। कैमरे की अनुमति जाँचें या नीचे UPI लिंक पेस्ट करें।', 'કૅમેરા ઉપલબ્ધ નથી. કૅમેરાની પરવાનગી તપાસો અથવા નીચે UPI લિંક પેસ્ટ કરો.', 'Camera nahi chal saka. Permission check karein ya neeche UPI link paste karein.'),
    invalid: t('This code could not be read as a UPI payment QR.', 'यह कोड UPI भुगतान QR के रूप में नहीं पढ़ा जा सका।', 'આ કોડ UPI ચુકવણી QR તરીકે વાંચી શકાયો નથી.', 'Yeh code UPI payment QR ke roop mein nahi padha gaya.'),
    multiple: t('Show one QR code at a time.', 'एक बार में एक QR कोड दिखाएँ।', 'એક સમયે એક QR કોડ બતાવો.', 'Ek baar mein ek QR code dikhayein.'),
    left: t('Move the camera slightly left.', 'कैमरा थोड़ा बाईं ओर करें।', 'કૅમેરો થોડો ડાબી તરફ ખસેડો.', 'Camera thoda baayen karein.'),
    right: t('Move the camera slightly right.', 'कैमरा थोड़ा दाईं ओर करें।', 'કૅમેરો થોડો જમણી તરફ ખસેડો.', 'Camera thoda daayen karein.'),
    up: t('Move the camera slightly up.', 'कैमरा थोड़ा ऊपर करें।', 'કૅમેરો થોડો ઉપર ખસેડો.', 'Camera thoda upar karein.'),
    down: t('Move the camera slightly down.', 'कैमरा थोड़ा नीचे करें।', 'કૅમેરો થોડો નીચે ખસેડો.', 'Camera thoda neeche karein.'),
    steady: t('Hold steady.', 'कैमरा स्थिर रखें।', 'કૅમેરો સ્થિર રાખો.', 'Camera seedha aur sthir rakhein.'),
  }
  const message = guidance[status]

  useEffect(() => {
    if (!spoken || status === 'idle' || status === 'opening') return
    const synthesis = window.speechSynthesis
    try {
      const queued = !!synthesis && typeof SpeechSynthesisUtterance === 'function' &&
        readAloud(synthesis, text => new SpeechSynthesisUtterance(text), language, message, false, undefined, event => {
          if (event.error !== 'interrupted' && event.error !== 'canceled') setVoiceUnavailable(true)
        })
      setVoiceUnavailable(!queued)
    } catch {
      setVoiceUnavailable(true)
    }
  }, [language, message, spoken, status])

  function stopCamera() {
    releaseRef.current?.()
    if (spoken) window.speechSynthesis?.cancel()
    setActive(false)
    setStatus('idle')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = parsePaymentQR(payload)
    setInvalidLink(!result)
    if (result) {
      stopCamera()
      onResult(result)
    }
  }

  return (
    <section className="scanner-panel" aria-labelledby={titleId}>
      <h2 id={titleId} ref={titleRef} tabIndex={-1}>{t('Scan a UPI QR', 'UPI QR स्कैन करें', 'UPI QR સ્કૅન કરો', 'UPI QR scan karein')}</h2>
      {active && <div className="camera-view">
        <video ref={videoRef} playsInline muted aria-hidden="true" />
      </div>}
      <div role="status" aria-live="polite" aria-atomic="true">
        <p>{message}</p>
        {spoken && voiceUnavailable && (
          <p>{t('A voice for this language is unavailable. Follow the guidance shown here.', 'इस भाषा में आवाज़ उपलब्ध नहीं है। यहाँ दिए निर्देश पढ़ें।', 'આ ભાષામાં અવાજ ઉપલબ્ધ નથી. અહીં બતાવેલી સૂચના અનુસરો.', 'Is bhaasha ki awaaz nahi mili. Yahan diye nirdesh dekhein.')}</p>
        )}
      </div>
      <div className="scanner-actions">
        {active ? (
          <button className="button" type="button" onClick={stopCamera}>{t('Stop camera', 'कैमरा बंद करें', 'કૅમેરા બંધ કરો', 'Camera band karein')}</button>
        ) : (
          <button className="button" type="button" onClick={() => { setStatus('opening'); setActive(true) }}>
            {t('Start camera', 'कैमरा चालू करें', 'કૅમેરા ચાલુ કરો', 'Camera shuru karein')}
          </button>
        )}
        <button className="button" type="button" onClick={() => { stopCamera(); onClose() }}>
          {t('Back', 'वापस', 'પાછા', 'Wapas')}
        </button>
      </div>
      <form className="form-field" onSubmit={submit}>
        <label htmlFor={fieldId}>{t('Paste a UPI link', 'UPI लिंक पेस्ट करें', 'UPI લિંક પેસ્ટ કરો', 'UPI link paste karein')}</label>
        <input
          id={fieldId} value={payload} maxLength={2048} autoCapitalize="none" autoComplete="off" spellCheck={false}
          aria-invalid={invalidLink} aria-describedby={invalidLink ? errorId : undefined}
          onChange={event => { setPayload(event.target.value); setInvalidLink(false) }}
        />
        {invalidLink && (
          <p id={errorId} role="alert">{t('Enter a valid UPI payment link.', 'मान्य UPI भुगतान लिंक डालें।', 'માન્ય UPI ચુકવણી લિંક દાખલ કરો.', 'Sahi UPI payment link daalein.')}</p>
        )}
        <button className="button" type="submit" disabled={!payload.trim()}>
          {t('Review QR details', 'QR का विवरण देखें', 'QRની વિગતો જુઓ', 'QR ki details dekhein')}
        </button>
      </form>
    </section>
  )
}
