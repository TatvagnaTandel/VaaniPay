# VaaniPay payment voice comparison

Both engines generated 24 kHz mono WAVs in desktop Chrome using single-threaded WASM. Compact used Hindi Ishwari and Gujarati Jahnavi INT6. Ninada 5.1.2 used its female Hindi and Gujarati mobile ONNX models. Open each pair to compare the voice, pacing, and phrasing.

| Language and spoken prompt | Compact | Ninada |
| --- | --- | --- |
| Hindi · किसे पैसे भेजने हैं? आपने डेढ़ सौ रुपये कहे। | [3.21 s](compact-hindi.wav) | [4.21 s](ninada-hindi.wav) |
| Gujarati · શેર્મા મેડિકલને અઢીસો રૂપિયા મોકલવા છે. વિગતો તપાસો। | [3.92 s](compact-gujarati.wav) | [4.05 s](ninada-gujarati.wav) |
| Hinglish · Keshav ko dedh sau rupaye bhejne hain. Naam aur amount check kar lo. | [4.08 s, Roman input](compact-hinglish.wav) | [5.46 s, prepared Devanagari input](ninada-hinglish.wav) · [6.05 s, raw Roman input](ninada-hinglish-raw.wav) |

Compact converted the Hinglish prompt to “केशव को डेढ़ सौ रुपये भेजने हैं. नाम और अमाउंट चेक कर लो.” Ninada’s Hindi frontend produced “केस्हव्” and “देध्” from raw “Keshav” and “dedh.” Preparing the input in Devanagari resolves that observed normalization problem for this prompt.

Compact needs about 6.1 MB for its first Hindi or Gujarati path, 6.7 MB for a cold Hinglish path, and 9.7 MB to cover these three samples together. Ninada’s two mobile voice weights alone total 45.5 MB, plus about 14.9 MB of runtime files before transport compression. These figures describe asset bytes and use different compression conditions. Browser emulation establishes output and compatibility under Chromium, and native-speaker preference and physical-phone timing remain unmeasured.

VaaniPay selects Compact for mobile based on the Hinglish text fidelity and smaller downloads. It loads the voice on demand and plays it locally. The app keeps English on the device voice and can fall back to the device voice when Compact cannot safely render the text. The app retains its on-screen payment details.

[Compact code and licensing](../../public/voices/compact/manifest.json) · [Ninada SDK](https://github.com/hemanth/ninada) · [Ninada voice model attribution](https://huggingface.co/gnumanth/ninada/blob/25143ee2842dd7bd9e2955b94797d43590ca676e/README.md#attribution--licensing)

## Higher precision and other browser options

The Ishwari INT7 package adds 85,495 bytes. The publisher reports a predicted mean opinion score of 2.291 for INT7 and 2.282 for INT6 on the held-out test set. Character error rate in the publisher's recognition check was 3.28% for INT7 and 2.93% for INT6. These are automated scores, and the variants also differ in their training and calibration. The Gujarati Jahnavi card publishes an INT6 browser package and a full-precision training checkpoint. This evidence favors retaining the smaller, tested INT6 packages for the payment prompts. [Ishwari model card](https://huggingface.co/Hansda/hindi-voice-compact/blob/04e3941/README.md) · [Jahnavi model card](https://huggingface.co/Hansda/gujarati-voice-compact)

Mithi Tiny has a keyless demo that runs Hindi and Gujarati in the browser. Its published compressed browser model and frontend files total 12.76 MB before the inference runtime. Its card lists no Hinglish mode or listening study, so its handling of names and spoken amounts would need a prompt-level comparison. [Mithi Tiny model card](https://huggingface.co/Oomni/mithi-tiny/blob/b56ed156bbcbd059bc70985542c01c16ed1d06ef/README.md) · [Browser asset sizes](https://huggingface.co/Oomni/mithi-tiny/blob/b56ed156bbcbd059bc70985542c01c16ed1d06ef/onnx/files.json)
