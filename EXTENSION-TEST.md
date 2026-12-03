# Narad Chrome extension — developer mode में test करना

Extension का तैयार pack: `release/narad-extension` (folder) और `release/narad-extension.zip`।
दोबारा बनाना हो तो: `pnpm pack:extension`

## 1. Local server चालू करें

Extension को एक signaling server चाहिए, वही जो web app इस्तेमाल करता है।

```bash
pnpm start
```

यह एक ही address पर सब कुछ चला देता है:
- website: `http://localhost:8794`
- web app: `http://localhost:8794/app/` (website के "Open Narad" button से भी यही खुलता है)
- signaling: `ws://localhost:8794/ws` (extension इसी से जुड़ता है)

(`pnpm start` पहले build करता है, इसलिए पहली बार आधा मिनट लग सकता है। Build हो चुका हो तो `pnpm serve` काफ़ी है। Code पर काम करते समय hot‑reload चाहिए तो `pnpm dev`; तब web app का URL terminal में दिखेगा।)

## 2. Extension load करें

1. Chrome में `chrome://extensions` खोलें।
2. ऊपर दाईं तरफ़ **Developer mode** चालू करें।
3. **Load unpacked** दबाएँ और `release/narad-extension` folder चुनें।
4. Toolbar के puzzle icon से Narad को pin कर लें।

Code बदलने के बाद: `pnpm pack:extension` चलाएँ, फिर `chrome://extensions` में Narad के card पर reload (गोल तीर) दबाएँ।

## 3. क्या‑क्या जाँचें

Web app को एक tab में खोलकर रखें: `http://localhost:8794/app/`

| # | करें | होना चाहिए |
|---|---|---|
| 1 | Extension का popup खोलें | ऊपर हरा बिंदु, और **Devices (1)** में web app वाला device |
| 2 | Web app में भी देखें | एक device दिखे जिसके नाम में "Chrome" हो |
| 3 | Popup → device के नीचे **Page** | Web app की chat में उस tab का title और link |
| 4 | कुछ text copy करें → popup → **Clipboard** | Web app में वही text |
| 5 | Popup → **Files** → कोई file चुनें | Web app में accept का dialog, फिर file |
| 6 | किसी page पर text select करें → right‑click → **Send to Narad** → device | Web app में वही text। Link और image पर भी यही |
| 7 | Web app से extension वाले device को message भेजें | Chrome notification, और popup के **Inbox** में message |
| 8 | Web app से file भेजें | Notification में Accept → file Downloads में |
| 9 | `⌘+Shift+Y` (Windows: `Ctrl+Shift+Y`) | Clipboard आख़िरी इस्तेमाल हुए device को चला जाए |

### Code से भेजना और पाना (नया)

Popup → **Code and pairing** tab:

| # | करें | होना चाहिए |
|---|---|---|
| 10 | **Page** (या Clipboard / Files) दबाएँ | 6 अंकों का code दिखे |
| 11 | किसी दूसरे browser या phone पर web app खोलें → **Receive** → code डालें | वह चीज़ वहाँ पहुँचे; popup में "Delivered to 1" |
| 12 | Web app में **Share with code** से code बनाएँ → popup में "have a code?" में डालें → **Receive** | "Connected to …", और चीज़ Inbox में (file हो तो notification में Accept) |

### Server बदलना (नया)

Popup → Code and pairing → सबसे नीचे **Server**। यहाँ वही address डालें जो web app इस्तेमाल करता है, जैसे deploy के बाद `wss://your-domain/ws`, और Save दबाएँ। खाली छोड़कर Save करने पर built‑in address वापस आ जाता है। इसलिए एक ही pack local और production दोनों में चलता है।

## 4. कुछ न चले तो

| दिखे | वजह और इलाज |
|---|---|
| Popup में पीला बिंदु, "starting…" | Server नहीं चल रहा (`pnpm start`), या Server का address गलत है |
| Devices (0) | Web app किसी और server से जुड़ा है, या VPN चालू है। Code वाला रास्ता फिर भी चलेगा |
| Right‑click में "No device online" | कोई दूसरा device जुड़ा नहीं है; web app खोलें |
| Error देखना हो | `chrome://extensions` → Narad → **service worker** (background) और **offscreen.html** (engine) के links console खोलते हैं |

## 5. Chrome Web Store के लिए

```bash
VITE_SIGNALING_URL=wss://your-domain/ws pnpm pack:extension
```
`release/narad-extension.zip` upload करें। बाकी steps: `GO-LIVE.md` §10।
