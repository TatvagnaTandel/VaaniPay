import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockBackendProxy, parseWithAdapter } from './adapter'
import { parseIntent } from './parser'

const request = 'Send 250 to Keshav'
const offline = parseIntent(request, 'en')

afterEach(() => vi.useRealTimers())

describe('optional parsing adapter', () => {
  it('works offline by default and accepts the local mock proxy contract', async () => {
    expect(await parseWithAdapter(request, 'en')).toEqual(offline)
    expect(await parseWithAdapter(request, 'en', mockBackendProxy)).toEqual(offline)
  })

  it('accepts a valid note without replacing deterministic output fields', async () => {
    const adapter = vi.fn(async () => JSON.stringify({ ...offline, purpose: 'Lunch', confidence: 2 }))
    expect(await parseWithAdapter(request, 'en', adapter)).toEqual({ ...offline, purpose: 'Lunch' })
    expect(adapter).toHaveBeenCalledWith({ text: request, language: 'en' }, expect.any(AbortSignal))
  })

  it.each([
    { amount: 5_000 }, { recipientRef: 'rahul' }, { action: 'receive' }, { recurring: true }, { currency: 'USD' },
  ])('rejects a conflicting response %j', async (conflict) => {
    expect(await parseWithAdapter(request, 'en', async () => ({ ...offline, ...conflict, purpose: 'Lunch' }))).toEqual(offline)
  })

  it('leaves ambiguous payment fields to the deterministic parser', async () => {
    const ambiguous = 'Send 150 or 1,500 to Keshav'
    const adapter = vi.fn(async () => ({ ...offline, purpose: 'Lunch' }))
    expect(await parseWithAdapter(ambiguous, 'en', adapter)).toEqual(parseIntent(ambiguous, 'en'))
    expect(adapter).not.toHaveBeenCalled()
  })

  it.each(['{invalid-json', null, { ...offline, purpose: 123 }])('falls back for an invalid response', async (response) => {
    expect(await parseWithAdapter(request, 'en', async () => response)).toEqual(offline)
  })

  it('falls back when the adapter throws', async () => {
    const adapter = async () => { throw new Error('Network error') }
    expect(await parseWithAdapter(request, 'en', adapter)).toEqual(offline)
  })

  it('aborts a slow request and falls back without awaiting it', async () => {
    vi.useFakeTimers()
    const abort = vi.fn()
    const result = parseWithAdapter(request, 'en', async (_, signal) => {
      signal.addEventListener('abort', abort, { once: true })
      return await new Promise(() => {})
    })
    await vi.runAllTimersAsync()
    expect(await result).toEqual(offline)
    expect(abort).toHaveBeenCalledOnce()
  })
})
