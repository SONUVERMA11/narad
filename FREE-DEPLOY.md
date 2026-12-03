# Narad — free server और free link पर live test (पूरा guide)

इस guide के अंत में आपके पास एक असली HTTPS link होगा, जैसे `https://narad.<आपका-नाम>.workers.dev`, जिस पर website, web app और signaling server तीनों चलते हैं। खर्च: ₹0। Card नहीं चाहिए।

यह guide **किसी भी दूसरे device** के लिए लिखा गया है। रास्ता A में सिर्फ़ browser चाहिए (phone से भी हो जाता है)।

---

## 0. एक नज़र में

| चीज़ | क्या इस्तेमाल होगा | Free limit |
|---|---|---|
| Server | Cloudflare Workers (Free plan) | 1,00,000 requests रोज़ |
| Signaling | Durable Objects (उसी Worker में) | 1,00,000 requests रोज़ |
| Link / domain | `*.workers.dev`, HTTPS अपने आप | हमेशा free |
| Website + app की files | Workers Static Assets | 20,000 files (Narad में 75 हैं) |
| Relay (optional) | Cloudflare Realtime TURN | पहले 1,000 GB हर महीने |
| आपकी files का data | Cloudflare से होकर **नहीं** जाता, सीधे device से device | कोई limit नहीं |

चाहिए: एक Cloudflare account (free), एक GitHub account (free), और यह code GitHub पर।

**जो जाँचा जा चुका है:** यही Worker इस machine पर Cloudflare के local runtime (`wrangler dev`) में चलाकर देखा गया: website, "Open Narad", code से भेजना, pairing और file transfer सब pass। **जो नहीं जाँचा जा सका:** असली Cloudflare account पर deploy, क्योंकि वह आपके account से ही हो सकता है।

---

## 1. Code दूसरे device तक कैसे पहुँचे

दो तरीके हैं। कोई एक चुनें।

- **GitHub से (रास्ता A और B दोनों के लिए):** code आपके private repo में push होना चाहिए। फिर किसी भी device से GitHub खोलकर deploy हो जाता है।
- **Zip से (सिर्फ़ रास्ता B):** `release/narad-source.zip` को pen drive, Drive या किसी भी तरीके से दूसरे device पर ले जाएँ और खोल लें।

---

## 2. रास्ता A — सिर्फ़ browser से deploy (सबसे आसान)

कुछ install नहीं करना। GitHub खुद build करके Cloudflare पर डाल देता है।

### A1. Cloudflare account
1. `https://dash.cloudflare.com/sign-up` पर account बनाएँ और email verify करें।
2. बाईं तरफ़ **Workers & Pages** एक बार खोलें। दाईं तरफ़ **Subdomain** दिखेगा, जैसे `sonu.workers.dev`। यही आपके link का हिस्सा बनेगा; चाहें तो **Change** से बदल लें।
3. उसी page पर दाईं तरफ़ **Account ID** है। उसे copy कर लें।

### A2. Cloudflare API token
1. ऊपर दाईं तरफ़ profile → **My Profile** → **API Tokens** → **Create Token**।
2. Template **Edit Cloudflare Workers** → **Use template**।
3. Account Resources: अपना account। Zone Resources: **All zones**।
4. **Continue to summary** → **Create Token**। Token सिर्फ़ एक बार दिखता है; copy करके संभाल लें।

### A3. GitHub में तीन चीज़ें डालें
Repo → **Settings** → **Secrets and variables** → **Actions**

| Tab | नाम | Value |
|---|---|---|
| Secrets | `CLOUDFLARE_API_TOKEN` | A2 वाला token |
| Secrets | `CLOUDFLARE_ACCOUNT_ID` | A1 वाला Account ID |
| Variables | `CF_DEPLOY` | `true` |

### A4. Deploy चलाएँ
1. Repo → **Actions** tab → बाईं तरफ़ **Deploy** → **Run workflow** → **Run workflow**।
2. लगभग 4 से 5 मिनट। हरा ✓ आए तो हो गया।
3. Run खोलकर **Deploy Narad worker** step के अंत में आपका link छपा मिलेगा: `https://narad.<subdomain>.workers.dev`

इसके बाद `main` पर हर push से अपने आप नया deploy होता है। (Private repo पर GitHub हर महीने 2,000 मिनट free देता है; एक deploy लगभग 5 मिनट लेता है।)

> यह workflow इस machine पर चलाकर नहीं देखा जा सका (यह GitHub पर ही चलता है)। पहली बार लाल ✗ आए तो §9 देखें।

---

## 3. रास्ता B — दूसरे device पर terminal से

Windows (PowerShell), Mac और Linux तीनों पर यही commands।

```bash
# एक बार: Node.js 22 LTS install करें (https://nodejs.org), फिर:
corepack enable                 # pnpm चालू करता है (Windows पर PowerShell "Run as administrator" में; न चले तो: npm install -g pnpm@9)

git clone https://github.com/<आपका-user>/narad.git    # या zip खोलकर उस folder में जाएँ
cd narad
pnpm install

cd apps/signaling
npx wrangler login              # browser खुलेगा; अपने Cloudflare account से Allow करें
cd ../..

pnpm deploy:cf                  # build करता है और Cloudflare पर डाल देता है
```

आख़िर में link छपेगा: `https://narad.<subdomain>.workers.dev`

पहली बार wrangler पूछ सकता है कि `workers.dev` subdomain register करना है या नहीं: हाँ कहें और नाम चुनें।

> Build scripts Mac पर जाँचे गए हैं। Windows के लिए ज़रूरी बदलाव कर दिए हैं, पर Windows machine पर चलाकर नहीं देखा गया। वहाँ अटके तो रास्ता A इस्तेमाल करें।

---

## 4. Deploy के बाद दो मिनट की जाँच

अपना link `H` मान लें।

| खोलें | दिखना चाहिए |
|---|---|
| `H/health` | `{"ok":true}` |
| `H/` | Narad की website |
| website का **Open Narad** button | `H/app/` पर app, ऊपर "You are …" |
| `H/robots.txt` | आख़िरी line में आपका ही link |
| `H/ice` | `stun:` वाले address (relay लगाने के बाद `turn:` भी) |

---

## 5. सारे features की live test list

दो device लें (जैसे laptop और phone), दोनों पर `H/app/` खोलें। पहले दोनों एक ही Wi‑Fi पर, फिर phone को mobile data पर करके दोबारा।

| # | Feature | करें | होना चाहिए |
|---|---|---|---|
| 1 | Website | `H/` phone और laptop पर; हिंदी और theme का button; phone पर menu | सब चले, कुछ कटे नहीं |
| 2 | पास के device | दोनों एक Wi‑Fi पर `H/app/` | दोनों एक‑दूसरे को दिखें; न दिखें तो दोनों पर network tag देखें |
| 3 | Message | एक device चुनकर text भेजें | दूसरी तरफ़ तुरंत; दोनों पर वही चार emoji |
| 4 | File | photo, फिर 1 GB से बड़ी video, फिर पूरा folder | Accept के बाद सीधे save; भेजने वाले को "Done" तभी जब पूरी पहुँचे |
| 5 | Code से भेजना | **Share with code** → दूसरे device पर `H/receive` में code | चीज़ पहुँचे; यह mobile data पर भी चलना चाहिए |
| 6 | Resume | बड़ी file के बीच Wi‑Fi 10 सेकंड बंद करके चालू करें | वहीं से आगे चले, शून्य से नहीं |
| 7 | Pairing | **Pair device** → code; फिर दोनों tab reload | बिना code के एक‑दूसरे को online दिखें, किसी भी network पर |
| 8 | Clipboard | Paired contact पर clipboard sync दोनों तरफ़ चालू; एक पर copy | दूसरे पर वही text |
| 9 | Space | **Spaces** → नया space → invite link दूसरे device पर | दोनों space में दिखें |
| 10 | कई को एक साथ | तीन device; दो चुनकर एक file | दोनों को मिले |
| 11 | Install | Android Chrome: menu → Install app; फिर किसी app से Share → Narad | Narad खुले और चीज़ तैयार मिले |
| 12 | Chrome extension | `release/narad-extension` load करें → popup → **Code and pairing** → **Server** में `wss://narad.<subdomain>.workers.dev/ws` → Save | Popup में हरा बिंदु; `H/app/` वाला device दिखे; Page और code से भेजना चले (पूरे steps: `EXTENSION-TEST.md`) |
| 13 | सख़्त network | एक device office/college Wi‑Fi या दोनों mobile data पर | जुड़ जाए। न जुड़े तो §6 का relay लगाएँ |

---

## 6. Free relay (TURN) — office, college और कुछ mobile networks के लिए

बिना relay के घर के ज़्यादातर Wi‑Fi चलते हैं, पर कुछ networks सीधा connection रोकते हैं। Cloudflare का relay कुछ host किए बिना चलता है, और यह भी सिर्फ़ browser से लग जाता है।

1. Cloudflare dashboard → **Realtime** → **TURN** → नई TURN key बनाएँ। दो चीज़ें मिलेंगी: **Turn Token ID** और **API Token**।
2. **Workers & Pages** → `narad` → **Settings** → **Variables and Secrets** → **Add**, दोनों को type **Secret** रखकर:
   - `CF_TURN_KEY_ID` = Turn Token ID
   - `CF_TURN_API_TOKEN` = API Token
3. **Deploy** दबाएँ।
4. जाँच: `H/ice` खोलें। अब उसमें `turn:turn.cloudflare.com…` के साथ `username` और `credential` दिखने चाहिए।

पहले 1,000 GB हर महीने free हैं, उसके बाद $0.05 प्रति GB। Relay से सिर्फ़ वही transfer गुज़रते हैं जो सीधे नहीं जुड़ पाते, और वह भी encrypted। Cloudflare इसे चालू करने के लिए card माँगता है या नहीं, यह जाँचा नहीं जा सका।

---

## 7. बाकी optional चीज़ें

- **Push nudge** (offline contact को notification): इसमें एक KV namespace और code की एक line बदलनी पड़ती है। Steps: `GO-LIVE.md` §2 और §4।
- **Team plan की billing** (Razorpay test mode): `GO-LIVE.md` §9। GitHub से deploy करना हो तो repo variable `CF_DEPLOY_BILLING` = `true` भी डालें; उसके बिना billing वाला हिस्सा छोड़ दिया जाता है।
- **Contact email:** अभी `hello@<आपका link>` बनता है, जिस पर mail नहीं आएगी। `apps/site/site.config.json` में `"email"` की जगह अपना असली address लिखें और दोबारा deploy करें।

---

## 8. अपना domain बाद में

`workers.dev` वाला link testing और शुरुआती users के लिए काफ़ी है। भरोसेमंद free domain यही है; मुफ़्त `.tk` जैसे domain अब चलते नहीं।

अपना domain लेना हो (लगभग ₹100 से ₹900 साल):
1. Domain को Cloudflare में जोड़ें (Add a site → nameserver बदलें)।
2. **Workers & Pages** → `narad` → **Settings** → **Domains & Routes** → **Add** → **Custom domain**।

बस। कोई rebuild नहीं, कोई file नहीं बदलनी: website के links, share card, sitemap सब अपने आप नए domain पर आ जाते हैं।

---

## 9. कुछ न चले तो

| दिखे | वजह और इलाज |
|---|---|
| Deploy में `register a workers.dev subdomain` | A1 का step 2 नहीं हुआ: Workers & Pages एक बार खोलें |
| Deploy में `Authentication error` या `10000` | Token गलत या अधूरा: A2 दोबारा, template **Edit Cloudflare Workers** ही लें |
| Deploy में `free plan` और `new_sqlite_classes` | Code पुराना है; ताज़ा code लें (नए code में यह ठीक है) |
| GitHub Actions में `CF_DEPLOY` वाला job चला ही नहीं | Variable **Variables** tab में डालें, Secrets में नहीं; value ठीक `true` |
| Site खुले पर app में "0 devices" | दोनों device एक ही link पर हैं? VPN बंद करें। फिर भी न दिखें तो code से भेजें (#5) |
| Wi‑Fi पर चले, mobile data पर नहीं | Relay चाहिए: §6 |
| Extension में पीला बिंदु | Server का address गलत: `wss://…/ws` (https नहीं, wss) |
| `Error 1027` | एक दिन की 1,00,000 requests पूरी; भारतीय समय सुबह 5:30 पर फिर चालू |

Logs: Cloudflare dashboard → Workers & Pages → `narad` → **Logs**।

---

## 10. तुरंत link चाहिए, बिना deploy के

जिस computer पर Narad चल रहा हो (`pnpm start`), वहाँ:

```bash
cloudflared tunnel --url http://localhost:8794
```

यह एक अस्थायी `https://….trycloudflare.com` link देता है। Computer या command बंद, link बंद; और हर बार नया नाम।
