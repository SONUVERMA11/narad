# Narad — Research, roadmap और mobile app plan

यह document तीन सवालों का जवाब देता है: (1) file‑sharing में लोग असल में किन दिक्कतों से जूझते हैं, (2) Narad उनमें से क्या हल कर चुका है और क्या बाकी है, (3) Android और iOS app कैसे बनेंगे।

Research नवंबर 2026 में की गई (competitor issue trackers, app reviews, browser docs, market data)। जहाँ कोई संख्या लिखी है, वह उसी research pass की है; marketing में इस्तेमाल करने से पहले source दोबारा जाँच लें।

---

## 1. लोग किन दिक्कतों से जूझते हैं (असर के क्रम में)

| # | दिक्कत | यह क्यों होती है | Narad में स्थिति |
|---|---|---|---|
| 1 | एक ही Wi‑Fi पर दो डिवाइस एक‑दूसरे को नहीं दिखते | VPN, iCloud Private Relay, एक डिवाइस IPv4 पर और दूसरा IPv6 पर, guest Wi‑Fi का client isolation | **हल (ज़्यादातर):** दोनों स्क्रीन पर network tag दिखता है, और 6‑अंकों का code किसी भी network पर जोड़ देता है। IPv4/IPv6 mix अभी भी "अलग network" दिखेगा, पर tag वजह बता देता है |
| 2 | बड़ी file बीच में fail हो जाती है या चुपचाप ख़राब पहुँचती है | Chunk का क्रम बिगड़ना, memory भरना, tab का सो जाना | **हल:** हर chunk authenticate होता है, क्रम और कुल size जाँचा जाता है, और "Done" तभी दिखता है जब पाने वाला डिवाइस पुष्टि करे |
| 3 | Transfer के दौरान screen बंद हुई तो सब रुक गया | Browser background tab को रोक देता है | **हल (आंशिक):** transfer के दौरान Screen Wake Lock। Tab बंद होने पर web में कुछ नहीं हो सकता; यह native app का काम है |
| 4 | Wi‑Fi टूटा तो शून्य से शुरू | ज़्यादातर tools में resume नहीं | **हल:** 14 सेकंड तक उसी connection को ICE restart से बचाने की कोशिश, फिर आख़िरी byte से resume |
| 5 | धीमी speed | Sender बिना रुके भेजता है, receiver की disk पीछे रह जाती है | **हल:** receiver‑driven flow control (16 MB window), एक ही Wi‑Fi पर सीधा LAN रास्ता |
| 6 | Office या college network सीधा connection रोक देता है | Symmetric NAT, सख़्त firewall। पुराने public data के हिसाब से लगभग हर पाँच में से एक connection को relay चाहिए | **Config तैयार, deploy बाकी:** TURN relay पहले दिन से लगाएँ (`GO-LIVE.md` देखें)। इसके बिना कुछ users के लिए Narad "चलता ही नहीं" दिखेगा |
| 7 | iPhone पर बड़ी file लेते ही tab crash | Safari में save picker नहीं, सब कुछ memory में जमा होता है। PairDrop iOS पर 200 MB से बड़ी file लेने से मना करता है | **बना दिया, असली iPhone पर जाँच बाकी:** 32 MB से बड़ी file सीधे OPFS disk पर लिखी जाती है |
| 8 | भरोसा टूटना | Snapdrop बिक गया, WeTransfer की terms पर विवाद, SHAREit में security खामियाँ और भारत में ban | **हल:** server पर कुछ store नहीं, security model सार्वजनिक, दोनों स्क्रीन पर वही चार emoji |
| 9 | App install करना, या सिर्फ़ एक company के डिवाइस पर चलना | AirDrop सिर्फ़ Apple, Quick Share मुख्यतः Android/Windows | **हल:** कोई भी browser। Extension और PWA वैकल्पिक |
| 10 | Size और समय की सीमा | Cloud storage महँगा है | **हल:** कोई सीमा नहीं, क्योंकि कुछ store ही नहीं होता |

### भारत के लिए ख़ास बातें
- Mobile पर Android का हिस्सा लगभग 95% और browser में Chrome लगभग 90% है। इसलिए Android Chrome पहला target है: Web Share Target, install prompt और बड़ी file की disk writing वहीं सबसे अच्छी चलती है।
- SHAREit और Xender जून 2020 से ban हैं। उनकी जगह अभी भी खाली है, ख़ासकर बिना internet वाले transfer के लिए।
- WhatsApp video को compress करता है और size सीमित रखता है। "असली quality में भेजो" सबसे आसानी से समझ आने वाला फ़ायदा है।
- Print shop और cyber café: ग्राहक को दुकान के computer पर file देनी होती है, बिना अपना WhatsApp या email वहाँ खोले। 6‑अंकों का code ठीक इसी के लिए है।
- भारत में IPv6 बहुत फैला है, इसलिए ऊपर की दिक्कत 1 (IPv4/IPv6 mix) यहाँ ज़्यादा दिखेगी।

---

## 2. इस round में क्या बना

**भरोसेमंद transfer**
- Frames एक क्रम में process होते हैं; chunk का क्रम और file का size जाँचा जाता है; गड़बड़ हो तो transfer रुककर साफ़ resume होता है।
- Delivery receipt: भेजने वाले को "Done" तभी, जब पाने वाले ने हर byte लिख ली हो।
- Receiver‑driven flow control, ताकि धीमी disk वाला डिवाइस भी न अटके।

**भरोसेमंद connection**
- Handshake तब तक दोहराया जाता है जब तक दूसरी तरफ़ से जवाब न आए (पहले लगभग 4% connection 30 सेकंड अटकते थे; अब 120 लगातार handshake में शून्य)।
- हर connection attempt की अपनी id, ताकि पुराना और नया attempt आपस में न उलझें।
- Wi‑Fi झपकने पर 14 सेकंड की recovery window; signaling socket का watchdog; `online` और tab दिखने पर तुरंत दोबारा जुड़ना।
- Server का rate limiter अब disconnect नहीं करता, सिर्फ़ ज़्यादा messages छोड़ देता है।

**काम की नई चीज़ें**
- "पहले डालो, बाद में तय करो": file drop/paste/pick करो, फिर device चुनो या code लो।
- खाली code: कुछ भेजे बिना सिर्फ़ जुड़ने के लिए, ताकि सामने वाला आपको भेज सके।
- Android/desktop Chrome के share menu में Narad (PWA install करने पर)।
- Network tag, ताकि "डिवाइस क्यों नहीं दिख रहा" का जवाब स्क्रीन पर ही मिले।
- Chrome extension में अब code से भेजना और पाना, और server बदलने का विकल्प (test करने का तरीका: `EXTENSION-TEST.md`)।
- Website का नया design (“Taar”): true‑black dark theme, hero में दो असली screens के बीच चार रंगों का 3D ribbon, और हर रंग का एक मतलब (नीला = फाइल, lime = टेक्स्ट, violet = क्लिपबोर्ड, pink = चैट)। Web app और extension उसी black + blue में हैं।
- पूरा product अब एक ही address पर चलता है (site `/`, app `/app/`, server `/ws`), इसलिए कोई भी domain जोड़ो, बिना config बदले चलेगा।

**Tests:** core के 64 unit test, signaling के 53, और browser में 21 end‑to‑end test (असली WebRTC transfer के साथ, extension सहित; एक‑address वाले bundle पर भी)।

---

## 3. अभी क्या बाकी है (ईमानदारी से)

1. **असली iPhone पर बड़ी file।** OPFS वाला रास्ता सिर्फ़ Chromium में test हुआ है। 1 GB और 5 GB की file असली iPhone Safari पर भेजकर देखना ज़रूरी है।
2. **TURN relay deploy नहीं है।** बिना इसके सख़्त network वाले users जुड़ नहीं पाएँगे।
3. **Background में receive करना** web में संभव नहीं। Tab बंद, transfer बंद।
4. **बिना internet का mode** (hotspot + QR) web में संभव नहीं; signaling server तक पहुँच चाहिए।
5. **IPv4/IPv6 mix** में same‑Wi‑Fi discovery। हल: server पर दोनों address देखकर room जोड़ना, या native app में local discovery।
6. Phone पर मिली file को सीधे Photos/WhatsApp में भेजने का button (Web Share API) अभी नहीं है।

---

## 4. Roadmap

**अभी (launch से पहले)**
- TURN relay लगाना और `VITE_ICE_SERVERS` में डालना।
- असली iPhone और सस्ते Android phone पर बड़ी file का test।
- Chrome Web Store पर extension भेजना (review में कुछ दिन लगते हैं)।

**अगला (web, 2 से 4 हफ़्ते)**
- मिली file के लिए "Save / Share to…" button (Web Share API)।
- App के अंदर QR scanner, ताकि code type न करना पड़े।
- Transfer history, सिर्फ़ डिवाइस पर।
- Dual‑stack network के लिए server‑side room matching।

**उसके बाद: mobile apps** (नीचे)

---

## 5. Android और iOS app का plan

### तरीका
तीन रास्ते देखे गए:

| रास्ता | फ़ायदा | नुकसान |
|---|---|---|
| **A. Capacitor** (मौजूदा web app + native plugins) | वही engine जो test हो चुका है; UI दोबारा नहीं लिखनी; सबसे तेज़ | UI native जैसी नहीं, web जैसी लगेगी (अच्छे design से यह फ़र्क छोटा रहता है) |
| B. React Native + react‑native‑webrtc | Native UI | Engine का browser वाला हिस्सा (WebCrypto, IndexedDB, streams) बदलना पड़ेगा; दो codebase |
| C. पूरी तरह native (Kotlin + Swift) | सबसे अच्छा performance और background control | Protocol तीन बार लिखना और तीनों को sync रखना |

**सुझाव: A से शुरू करें।** Narad की असली पूँजी उसका protocol और उसके tests हैं। Capacitor में वही code चलता है, और जो चीज़ें web नहीं कर सकता वे native plugin से जुड़ती हैं। बाद में ज़रूरत पड़े तो transfer engine को native module में ले जाया जा सकता है।

### App में वह क्या होगा जो web में नहीं हो सकता
1. **Share sheet:** किसी भी app से "Share → Narad"।
2. **Background transfer:** Android पर foreground service (notification के साथ transfer चलता रहता है)। iOS पर background का समय सीमित है; वहाँ साफ़ बताना होगा कि app खुला रखें।
3. **बिना internet का mode:** एक phone hotspot बनाए, दूसरा QR scan करके जुड़े, और दोनों local network पर सीधे बात करें। (SHAREit की खाली जगह यही है।)
4. **सीधे Photos / Downloads / Files में save।**
5. **Push से जगाना:** contact कुछ भेजना चाहे तो notification।
6. **QR scanner** और contacts के लिए auto‑accept।

### Milestones
| चरण | क्या बनेगा | अंदाज़न समय |
|---|---|---|
| M1 | Capacitor shell, वही UI, file picker, Downloads/Photos में save, QR scan | 1 से 2 हफ़्ते |
| M2 | Share sheet (दोनों platform), Android foreground service, push nudge | 2 हफ़्ते |
| M3 | Hotspot + QR offline mode (पहले Android, फिर iOS) | 2 से 3 हफ़्ते |
| M4 | Store listing, screenshots, privacy forms, TestFlight और Play internal testing | 1 हफ़्ता |

### शुरू करने से पहले इस Mac पर क्या चाहिए
अभी इस machine पर Xcode और Java नहीं हैं, इसलिए native build नहीं बन सकता।
- **Xcode** (App Store से, लगभग 12 GB+) और CocoaPods। iOS build के लिए।
- **JDK 17** और **Android Studio** (SDK platform और build‑tools के साथ)। Android build के लिए।
- **Apple Developer account** (सालाना शुल्क) असली iPhone पर चलाने और TestFlight के लिए; **Google Play Console** (एक बार का शुल्क) Play Store के लिए।
- एक असली Android phone और एक असली iPhone। Simulator में WebRTC और hotspot का सही test नहीं होता।

App का काम website का UI confirm होने के बाद शुरू होगा।
