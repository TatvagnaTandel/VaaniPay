# VaaniPay

Mobile-first React + TypeScript prototype for understanding and practising payment requests in English, Hindi, Gujarati and Hinglish. It starts with demo contacts and simulated balances. You can add names and UPI IDs for use in the simulator. **It never connects to UPI or transfers money, and it never asks for a UPI PIN or bank credentials. Voice input alone cannot authorize a payment.**

## Live demo

[Open VaaniPay on ChatGPT Sites](https://vaanipay-voice.welcominghibiscus2.chatgpt.site/) for voice dictation, payment review, QR checks and practice with simulated money. Select English, Hindi, Gujarati or Hinglish in the language menu.

To generate a Developer API key for an integration, run your own local instance. [Docker and npm setup](#run-it-locally) · [Sandbox API example](#integrate-with-the-vaanipay-sandbox)

## Try voice on your phone

1. Open **Assistant**, choose **हिन्दी** from the language menu, then tap **बोलें** (**Speak**). Allow microphone access when your browser asks.
2. Say **“डेढ़ सौ रुपया XYZ को भेजना है।”** Pause when you finish. On supported browsers, the words appear in the text box as you speak. A fresh voice request advances automatically when dictation finishes.
3. VaaniPay interprets **डेढ़ सौ** as **₹150** and asks who should receive it because **XYZ** is not a saved contact. Edit the transcript, choose a demo contact, or scan or paste a demo QR. Review the amount and recipient before confirming. **Authorize simulation** is a separate button.

To try a saved recipient directly, choose **English** and say **“Send 250 rupees to Keshav.”** The payment review shows Keshav and ₹250. For a voice command without a payment, say **“What is my balance?”**

The default browser dictation needs no API key. If **Speak** is unavailable or microphone access is denied, tap the text box and use your phone keyboard’s dictation or type the same phrase, then tap **Continue**. Payment readback uses self-hosted Compact voices for English, Hindi, Gujarati and Hinglish on supported browsers. Voice files load on the first spoken prompt. QR positioning cues and fallback speech use available device voices. [Listen to the comparison clips](docs/tts-samples/README.md). **Private mode** keeps amounts out of spoken guidance.

Choose English, Hindi, Gujarati or Hinglish for the interface and readback. Your selection stays in effect after a reload. When using Hinglish, the browser dictation service may return text in Devanagari. You can review and edit the text.

### Optional Wispr Flow connection

On a supported browser, open **Settings → Wispr Flow → Open Wispr developer portal**. Sign in to Wispr and use an approved organization's API key or an already-issued short-lived client token. Return to VaaniPay, enter the credential and select **Enable Wispr dictation**. The connection starts the next time you use the microphone. A browser reload, disconnect or token expiry clears access for the tab. [Wispr developer access](https://api-docs.wisprflow.ai/quickstart)

The same-origin endpoint `POST /api/wispr-token` uses the supplied organization key for one exchange and requests a ten-minute client token. A user-issued client token with up to one hour remaining skips the exchange. The token lives in tab memory. With Wispr enabled, recorded sound goes from the browser to Wispr over its client WebSocket. Interim text appears when the provider sends it. Wispr documents interim updates around every 30 seconds, so a short phrase may appear only when you pause. [Client authentication](https://api-docs.wisprflow.ai/client_side_auth_basics) · [Streaming API](https://api-docs.wisprflow.ai/websocket_api)

## Screenshots

| Mobile assistant | Hindi live transcript | ₹150 recipient check |
| :---: | :---: | :---: |
| <img src="docs/screenshots/mobile-home.png" width="260" alt="Mobile assistant with Speak, Continue and a suggested pharmacist payment"> | <img src="docs/screenshots/hindi-dictation.png" width="260" alt="Hindi assistant listening with the partial transcript visible in the editable text box"> | <img src="docs/screenshots/hindi-recipient.png" width="260" alt="Hindi recipient check with the completed transcript and a recognized amount of ₹150"> |

Captured from the production preview at mobile width. The Hindi screenshots use simulated browser speech input.

## Run it locally

Run `docker compose up --build` and open [localhost:3000](http://localhost:3000) for a keyless start.

```sh
npm ci
npm run dev       # http://127.0.0.1:4182
npm test          # Vitest
npm run build     # TypeScript, Vite and deployable Worker with asset checks
npm run preview   # http://127.0.0.1:4180 (after build)
```

## Integrate with the VaaniPay sandbox

Start VaaniPay locally, then open **Settings → Developer API → Generate API key**. Copy the key into your integration backend’s environment as `VAANIPAY_API_KEY`. Each key lasts one hour. Use **Revoke key** to end access early. Restarting the VaaniPay server revokes all its sandbox keys. The keys are separate from Wispr credentials, and the VaaniPay app itself starts without a key.

From your backend or terminal, send a transcript to `POST /api/v1/interpret`. Set `VAANIPAY_URL` to the URL of your running local instance, or leave it unset to use Docker Compose’s default port.

```sh
curl -sS "${VAANIPAY_URL:-http://127.0.0.1:3000}/api/v1/interpret" \
  -H "Authorization: Bearer $VAANIPAY_API_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"text":"डेढ़ सौ रुपया XYZ को भेजना है","language":"hi"}'
```

The response contains `mode: "sandbox"`, `requiresReview: true` and an `intent` with the action, amount, currency, recipient reference and ambiguity flags. The example returns a send intent for ₹150 and the unverified reference `xyz`. Resolve the reference in your app’s own directory, ask about missing or ambiguous details, and display the amount and recipient for confirmation. An action of `confirm` only describes the transcript. Your app handles authorization and any real UPI transaction.

`text` is required and can be up to 1,024 characters. `language` can be `en`, `hi`, `gu` or `hinglish` and defaults to `en`. Missing, expired or revoked keys get HTTP 401. You can also revoke a key from your backend by sending `DELETE /api/v1/keys` with that bearer token.

Keep the key in your backend and call the API from the same machine as the loopback server.

## Try the main flows

- **Gujarati pharmacist:** choose Gujarati for Gujarati readback, enter `Mare davawala ne 250 rupiya mokalva chhe`, then choose the saved pharmacist or scan/paste a UPI QR. Review the recipient and amount, confirm, pass IntentShield, then press **Authorize simulation**.
- **Fake refund:** in Practice, choose **Spot a refund trick** and enter/accept the refund request. Scan the practice payment QR. It asks you to send money, so IntentShield blocks the flow; a blocked scam scenario can count as completed practice.
- **Practice:** four scenarios (shop, family, balance, refund trick) use a separate ₹10,000 virtual balance and ledger. Choose the intended son when the family request is ambiguous. Guidance is reduced after three clean completions of that scenario type.
- **Correction / interruption:** use **Correct details** to revise a draft; navigating away from a reviewed draft or hiding the tab pauses it. Resuming requires an explicit choice and returns to review.

## Current status

| Feature | Status | Scope / limit |
|---|---|---|
| Rule-based parser, number words, contacts, ambiguity and correction handling | IMPLEMENTED | English, Hindi, Gujarati and Hinglish. The demo account uses built-in contacts and user-added contacts. Practice uses built-in contacts. |
| Payment review, confirmation, IntentShield, simulated authorization and ledger | SIMULATED | Local state only; no payment rail, real authentication, bank data or transfer. |
| QR parsing and review | IMPLEMENTED | Accepts supported UPI payment links; amount/payee discrepancies are checked before the simulated flow can proceed. |
| Camera QR scanning and spoken positioning hints | IMPLEMENTED | Uses browser camera permission, BarcodeDetector when available and jsQR fallback. Real-device/browser behavior is UNVERIFIED. |
| Browser speech recognition and text-to-speech | IMPLEMENTED | Feature-detected, with typed/dictated-text fallback and on-screen guidance when unavailable. Compact payment readback uses self-hosted English, Hindi and Gujarati voices, with Hindi transliteration for Hinglish. Physical microphones and naturalness on target phones are unverified. |
| Optional Wispr Flow | IMPLEMENTED, MOCK-VERIFIED | Credential exchange, streaming PCM, interim/final responses and disconnect tested with simulated services. Live Wispr needs approved credentials. |
| Developer API | SANDBOX, LOCAL | Generate and revoke temporary keys. Interpret payment text for review in another app. |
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

Drafts, simulated balances and ledgers, practice progress, language, preferences, approved contact aliases and added contacts are saved under `vaanipay.*` keys. With the Web Locks API, the data stays in this browser profile in `localStorage`. One tab at a time opens the wallet per origin. Other tabs wait and load the latest saved state when the active tab closes. In browsers without Web Locks, the wallet uses `sessionStorage` for the current tab. The UI resumes a saved draft after the user chooses Resume.

Camera access is requested when the user starts scanning. Video is decoded in the page and camera tracks are stopped when scanning ends. Default recognition uses the browser’s speech service, which may process audio remotely. Optional Wispr dictation sends microphone audio directly to Wispr. Compact voice synthesis runs in the browser using self-hosted model files. QR cues and fallback playback use the browser's available voices. The app stores neither raw audio nor Wispr credentials in its application storage. Developers can exercise the optional proxy contract with `parseWithAdapter(text, language, mockBackendProxy)`. It checks the proposed payment fields against the local parser and falls back on mismatches, errors or a 400 ms timeout. The mock runs locally without API keys or a hosted model. No analytics or payment-network integration is present in the current app code.
