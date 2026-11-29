# VaaniPay

Mobile-first React + TypeScript prototype for understanding and practising payment requests in English, Hindi, Gujarati and Hinglish. It uses fictional contacts and local simulated balances. **It never connects to UPI or transfers money, and it never asks for a UPI PIN or bank credentials. Voice input alone cannot authorize a payment.**

## Run it

```sh
npm ci
npm run dev       # http://127.0.0.1:4182
npm test          # Vitest
npm run build     # TypeScript, Vite and deployable Worker with asset checks
npm run preview   # http://127.0.0.1:4180 (after build)
```

## Try voice on your phone

Choose **हिन्दी**, tap the microphone once, and say **“डेढ़ सौ रुपया XYZ को भेजना है।”** On a browser that supplies interim results, the text changes as you speak. Pause at the end. A new spoken request opens the next step automatically. This example shows ₹150 and asks you to identify XYZ. You can edit the transcript, choose a saved contact or scan a QR before reviewing the payment. The final authorization is a separate button. A keyboard and the phone’s own dictation also work in the text box.

Browser dictation is the default and needs no VaaniPay API key. For spoken guidance, the app prefers a natural or enhanced voice matching the selected language and region, when the device offers one. The payment and practice screens use original, locally served illustrations of a pharmacy lane in Agra and a chai stall.

### Optional Wispr Flow connection

Open **Settings → Wispr Flow → Open Wispr developer portal**. Sign in to Wispr and use an approved organization's API key or an already-issued short-lived client token. Portal sign-in opens Wispr's own website. Return to VaaniPay, enter the credential and select **Enable Wispr dictation**. A browser reload, disconnect or token expiry clears access for the tab. Wispr requires approved organization access. [Wispr developer access](https://api-docs.wisprflow.ai/quickstart)

The same-origin endpoint `POST /api/wispr-token` uses the supplied organization key for one exchange and requests a ten-minute client token. A user-issued client token with up to one hour remaining skips the exchange. The token lives in tab memory. With Wispr enabled, recorded sound goes from the browser to Wispr over its client WebSocket. Interim text appears when the provider sends it. Wispr documents interim updates around every 30 seconds, so a short phrase may appear only when you pause. [Client authentication](https://api-docs.wisprflow.ai/client_side_auth_basics) · [Streaming API](https://api-docs.wisprflow.ai/websocket_api)

## Try the main flows

- **Gujarati pharmacist:** enter `Mare davawala ne 250 rupiya mokalva chhe`, then choose the saved pharmacist or scan/paste a UPI QR. Review the recipient and amount, confirm, pass IntentShield, then press **Authorize simulation**. VaaniPay detects Gujarati in the example and asks whether to use your saved pharmacist or their QR.
- **Fake refund:** in Practice, choose **Spot a refund trick** and enter/accept the refund request. Scan the practice payment QR. It asks you to send money, so IntentShield blocks the flow; a blocked scam scenario can count as completed practice.
- **Practice:** four scenarios (shop, family, balance, refund trick) use a separate ₹10,000 virtual balance and ledger. Choose the intended son when the family request is ambiguous. Guidance is reduced after three clean completions of that scenario type.
- **Correction / interruption:** use **Correct details** to revise a draft; navigating away from a reviewed draft or hiding the tab pauses it. Resuming requires an explicit choice and returns to review.

## Current status

| Feature | Status | Scope / limit |
|---|---|---|
| Rule-based parser, number words, contacts, ambiguity and correction handling | IMPLEMENTED | English, Hindi, Gujarati and Hinglish; fictional contact set only. Marathi, Tamil and Bengali are not implemented or verified. |
| Payment review, confirmation, IntentShield, simulated authorization and ledger | SIMULATED | Local state only; no payment rail, real authentication, bank data or transfer. |
| QR parsing and review | IMPLEMENTED | Accepts supported UPI payment links; amount/payee discrepancies are checked before the simulated flow can proceed. |
| Camera QR scanning and spoken positioning hints | IMPLEMENTED | Uses browser camera permission, BarcodeDetector when available and jsQR fallback. Real-device/browser behavior is UNVERIFIED. |
| Browser speech recognition and text-to-speech | IMPLEMENTED | Feature-detected, with typed/dictated-text fallback and on-screen guidance when unavailable. Real microphones, recognition services and language voices are UNVERIFIED. |
| Optional Wispr Flow | IMPLEMENTED, MOCK-VERIFIED | Credential exchange, streaming PCM, interim/final responses and disconnect tested with simulated services. Live Wispr needs approved credentials. |
| Accessibility modes and private read-back | IMPLEMENTED | Beginner, Visual Assistance, Motor Accessibility and Independent modes; keyboard/live-region support, larger text, high contrast and amount-redacted speech in private mode. Assistive-technology/hardware validation is UNVERIFIED. |
| Practice scenarios and isolated practice account | SIMULATED | Separate local virtual ledger and ₹10,000 starting balance; no real funds. |
| Optional parser adapter in `src/core/adapter.ts` | SIMULATED | A tested, in-process proxy can add a purpose to a fully specified send request. The normal app uses the deterministic parser. |
| Automated checks | IMPLEMENTED | Vitest covers parser, contacts, reducer/IntentShield, QR, speech, practice and adapter behavior with mocks/fixtures. Mocked checks do not establish real hardware or browser-service behavior. |

### IntentShield rules

Rule IDs, triggers and severities below match `INTENT_SHIELD_RULES` in `src/core/engine.ts`. The final column is the English message rendered by `src/ui/copy.ts` (the UI also presents these rules in Gujarati, Hindi and Romanized Hinglish). The engine strings remain the fallback copy.

| Rule | Trigger | Severity | Rendered user text (English) |
|---|---|---|---|
| `direction` | An incoming-payment intent is paired with a payment QR | BLOCK | You asked to receive money, but this QR would send money from your account. |
| `amount_mismatch` | The intended and QR amounts differ | BLOCK | The draft amount and QR amount differ. Verify the intended amount before continuing. |
| `recipient_mismatch` | The intended recipient and QR payee or address differ | BLOCK | The QR recipient differs from the recipient you chose. Verify who should receive the money. |
| `recipient_ambiguity` | The recipient has not been uniquely resolved | BLOCK | More than one recipient fits this request. Choose the intended contact. |
| `duplicate` | Same recipient and amount completed within ten minutes | CAUTION | This recipient received the same amount in the last ten minutes. Confirm again only if you meant to send it twice. |
| `frequency_mismatch` | Draft and QR disagree about whether payment repeats | BLOCK | The QR and your request disagree about whether this payment repeats. |
| `unknown_family_request` | A purported family member requests money from a number outside contacts | CAUTION | The request came from a number outside your contacts. Check with your family member on a known number before proceeding. |
| `unsupported_frequency` | Draft requests recurring payment without a QR frequency conflict | BLOCK | This simulator supports one-time payments only. |

`OK` means **“No issues found”**, not “safe.” A BLOCK cannot be overridden. CAUTION requires a separate reconfirmation. The UI rechecks when the draft is resolved and before authorization.

## Storage and privacy

Payment state, draft, simulated account ledgers, language, aliases and preferences are saved in this browser's `localStorage` under `vaanipay.*` keys. Data stays in that browser profile unless the user/browser clears it; this prototype has no sync or server-side payment storage. The UI resumes a saved draft after the user chooses Resume. Browsers with the Web Locks API open one active VaaniPay tab per origin. Other tabs wait and load the latest balance when the active tab closes. Use one tab at a time in browsers without Web Locks.

Camera access is requested only after the user starts scanning; video is decoded in the page and camera tracks are stopped when scanning ends. Default recognition uses the browser’s speech service, which may process audio remotely. Optional Wispr dictation sends microphone audio directly to Wispr. Voice playback uses available system voices. The app stores neither raw audio nor Wispr credentials in its application storage. Developers can exercise the optional proxy contract with `parseWithAdapter(text, language, mockBackendProxy)`. It checks the proposed payment fields against the local parser and falls back on mismatches, errors or a 400 ms timeout. The mock runs locally without API keys or a hosted model. No analytics or payment-network integration is present in the current app code.

## Handoff

The local workspace includes `HANDOFF.md` with the chronological work log and next verification steps. Before continuing, inspect the current source and run the commands above; do not infer current test/build status from an earlier handoff entry. Keep changes local: commit, push and deployment require the owner's approval.
