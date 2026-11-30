import type { QrPayload } from './engine'

const positiveAmount = /^\d+(?:\.\d{1,2})?$/u
const addressPattern = /^[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9._-]*$/iu
const controls = /[\p{Cc}\p{Cf}\uFFFD]/u

export function isUpiAddress(address: string): boolean {
  return address.length <= 120 && addressPattern.test(address)
}

export function parsePaymentQR(input: string): QrPayload | null {
  const text = input.trim()
  if (text.length > 2048 || controls.test(text) || !/^upi:\/\/(?:pay|mandate)\?/iu.test(text)) return null
  if (/#|%(?![a-f0-9]{2})/iu.test(text)) return null

  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }

  const values = new Map<string, string>()
  for (const [originalKey, value] of url.searchParams) {
    const key = originalKey.toLowerCase()
    if (values.has(key) || controls.test(key) || controls.test(value)) return null
    values.set(key, value)
  }

  const address = values.get('pa')?.toLowerCase()
  const currency = values.get('cu')
  if (!address || !isUpiAddress(address) || (currency !== undefined && currency !== 'INR')) {
    return null
  }

  const amountText = values.get('am')
  let amount: number | null = null
  if (amountText !== undefined) {
    if (!positiveAmount.test(amountText)) return null
    const [rupees, paise = ''] = amountText.split('.')
    const minorUnits = Number(rupees + paise.padEnd(2, '0'))
    if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) return null
    amount = Number(amountText)
    if (amount.toFixed(2) !== Number(rupees).toFixed(0) + '.' + paise.padEnd(2, '0')) return null
  }

  const payee = values.get('pn')?.trim() || address
  const note = values.get('tn')?.trim() ?? ''
  if (payee.length > 120 || note.length > 240) return null

  const mode = values.get('mode')?.toLowerCase()
  const recurring = url.hostname.toLowerCase() === 'mandate' ||
    mode === 'recurring' || mode === 'mandate' || ['recurring', 'recur', 'autopay', 'frequency'].some(key => {
      const value = values.get(key)?.toLowerCase()
      return value !== undefined && !/^(?:0|no|false|once|one[- ]time)$/u.test(value)
    })
  return { address, payee, amount, note, recurring }
}

type Point = { x: number; y: number }
export type PositionHint = 'left' | 'right' | 'up' | 'down' | 'steady'

export function positionHint(center: Point, width: number, height: number): PositionHint {
  const x = center.x / width - 0.5
  const y = center.y / height - 0.5
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.22) return 'steady'
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down')
}

export function openCamera(devices: Pick<MediaDevices, 'getUserMedia'> | undefined): Promise<MediaStream> {
  if (!devices?.getUserMedia) return Promise.reject(new Error('Camera unavailable'))
  return devices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach(track => track.stop())
}

interface NativeReading {
  rawValue: string
  boundingBox: Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>
}
type NativeDetector = { detect(source: HTMLVideoElement): Promise<NativeReading[]> }
interface DetectorConstructor {
  new (options: { formats: string[] }): NativeDetector
  getSupportedFormats?(): Promise<string[]>
}

export async function nativeDetector(Detector: DetectorConstructor | undefined): Promise<NativeDetector | null> {
  try {
    const formats = await Detector?.getSupportedFormats?.()
    return Detector && formats?.includes('qr_code') ? new Detector({ formats: ['qr_code'] }) : null
  } catch {
    return null
  }
}

export interface FrameReading {
  value: string
  center: Point
}

export async function cameraDecoder(): Promise<(video: HTMLVideoElement) => Promise<FrameReading[]>> {
  const { BarcodeDetector } = globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor }
  let native = await nativeDetector(BarcodeDetector)
  let fallback: ReturnType<typeof fallbackDecoder> | undefined
  return async video => {
    if (native) {
      try {
        return (await native.detect(video)).map(({ rawValue, boundingBox: box }) => ({
          value: rawValue,
          center: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        }))
      } catch {
        native = null
      }
    }

    fallback ??= fallbackDecoder()
    return (await fallback)(video)
  }
}

async function fallbackDecoder() {
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('QR decoder unavailable')
  return (video: HTMLVideoElement): FrameReading[] => {
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
    const width = Math.max(1, Math.round(video.videoWidth * scale))
    const height = Math.max(1, Math.round(video.videoHeight * scale))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    context.drawImage(video, 0, 0, width, height)
    const frame = context.getImageData(0, 0, width, height)
    const code = jsQR(frame.data, width, height)
    if (!code) return []
    const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = code.location
    const corners = [topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner]
    return [{
      value: code.data,
      center: {
        x: corners.reduce((sum, point) => sum + point.x, 0) * video.videoWidth / (4 * width),
        y: corners.reduce((sum, point) => sum + point.y, 0) * video.videoHeight / (4 * height),
      },
    }]
  }
}
