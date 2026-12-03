import { APP, APP_LABEL, HOST, bi, crumbs, faqHtml, faqLd, howTo, i, related, sideCard } from '../layout.mjs'

/** /app/#install opens the app's install sheet: the browser's own Install button where it has one, the steps where not. */
const INSTALL = `${APP}#install`

const step = (e, h) => `<li>${bi(e, h)}</li>`

/** One collapsible block per device. The visitor's own opens first (inline script at the bottom). */
const device = (id, icon, title, sub, body) => `<details class="device" id="${id}" data-device="${id}">
  <summary>${i(icon)}<span>${title}<small>${sub}</small></span></summary>
  <div class="dev-body">${body}</div>
</details>`

const android = device(
  'android',
  'phone',
  'Android',
  bi('Chrome, Edge, Samsung Internet', 'Chrome, Edge, Samsung Internet'),
  `<h3>${bi('Install', 'इंस्टॉल करें')}</h3><ol>
    ${step(`Open <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> in Chrome.`, `Chrome में <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> खोलें।`)}
    ${step('Tap <strong>Install Narad</strong> (or the browser menu ⋮ → <strong>Install app</strong>), then <strong>Install</strong>.', '<strong>Narad इंस्टॉल करें</strong> दबाएँ (या ब्राउज़र मेन्यू ⋮ → <strong>Install app</strong>), फिर <strong>Install</strong>।')}
    ${step('Narad is now on your home screen and in your app drawer. It opens full screen, like any app.', 'Narad अब होम स्क्रीन और ऐप ड्रॉअर में है। किसी भी ऐप की तरह पूरी स्क्रीन पर खुलता है।')}
  </ol>
  <h3>${bi('Share from any app', 'किसी भी ऐप से Share')}</h3><ol>
    ${step('In Gallery, Files, WhatsApp or any app, tap <strong>Share</strong> and pick <strong>Narad</strong>. (First time it may be under “More”; long‑press it to pin it to the top.)', 'Gallery, Files, WhatsApp या किसी भी ऐप में <strong>Share</strong> दबाएँ और <strong>Narad</strong> चुनें। (पहली बार “More” में हो सकता है; ऊपर पिन करने के लिए उस पर देर तक दबाएँ।)')}
    ${step('Narad opens with the items ready: tap a nearby device, or <strong>Share with code</strong>.', 'Narad चीज़ें तैयार लेकर खुलता है: पास का कोई डिवाइस दबाएँ, या <strong>कोड से भेजें</strong>।')}
  </ol>
  <p class="tip">${bi('Samsung Internet: menu → <strong>Add page to</strong> → <strong>Home screen</strong>. Firefox: menu → <strong>Install</strong>.', 'Samsung Internet: मेन्यू → <strong>Add page to</strong> → <strong>Home screen</strong>। Firefox: मेन्यू → <strong>Install</strong>।')}</p>`,
)

const ios = device(
  'ios',
  'phone',
  'iPhone & iPad',
  bi('Safari (iOS 16.4+ also Chrome, Edge)', 'Safari (iOS 16.4+ पर Chrome, Edge भी)'),
  `<h3>${bi('Install', 'इंस्टॉल करें')}</h3><ol>
    ${step(`Open <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> in Safari.`, `Safari में <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> खोलें।`)}
    ${step('Tap the <strong>Share</strong> button (the square with an arrow, at the bottom or top).', '<strong>Share</strong> बटन दबाएँ (तीर वाला चौकोर, नीचे या ऊपर)।')}
    ${step('Scroll down, tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.', 'नीचे स्क्रॉल करें, <strong>Add to Home Screen</strong> दबाएँ, फिर <strong>Add</strong>।')}
    ${step('Open Narad from its home‑screen icon: it runs full screen, without the browser bars.', 'होम स्क्रीन के आइकन से Narad खोलें: यह बिना ब्राउज़र बार के, पूरी स्क्रीन पर चलता है।')}
  </ol>
  <p class="tip">${bi('Apple does not let web apps appear in the iPhone Share menu. To send a photo, open Narad and tap the paperclip, or copy it and paste into Narad. Keep Narad open while a big file is going: iOS pauses apps in the background (Narad picks up from the same byte when you come back).', 'Apple वेब ऐप को iPhone के Share मेन्यू में आने नहीं देता। फोटो भेजने के लिए Narad खोलें और पेपरक्लिप दबाएँ, या कॉपी करके Narad में पेस्ट करें। बड़ी फाइल जाते समय Narad खुला रखें: iOS पीछे वाले ऐप रोक देता है (लौटने पर Narad उसी byte से आगे चलता है)।')}</p>`,
)

const windows = device(
  'windows',
  'laptop',
  'Windows',
  bi('Chrome or Edge', 'Chrome या Edge'),
  `<h3>${bi('Install', 'इंस्टॉल करें')}</h3><ol>
    ${step(`Open <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> in Chrome or Edge.`, `Chrome या Edge में <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> खोलें।`)}
    ${step('Click <strong>Install Narad</strong> (or the install icon at the right end of the address bar), then <strong>Install</strong>.', '<strong>Narad इंस्टॉल करें</strong> दबाएँ (या एड्रेस बार के दाएँ सिरे का इंस्टॉल आइकन), फिर <strong>Install</strong>।')}
    ${step('Narad opens in its own window and gets a Start menu entry and a taskbar icon.', 'Narad अपनी विंडो में खुलता है और Start मेन्यू व टास्कबार में उसका आइकन आ जाता है।')}
  </ol>
  <h3>${bi('Keep it ready all the time', 'हमेशा तैयार रखें')}</h3><ol>
    ${step('Right‑click the Narad icon in the taskbar → <strong>Pin to taskbar</strong>.', 'टास्कबार में Narad आइकन पर राइट‑क्लिक → <strong>Pin to taskbar</strong>।')}
    ${step('Start it when you sign in: in Chrome open <code>chrome://apps</code>, right‑click Narad → <strong>Start app when you sign in</strong>. In Edge open <code>edge://apps</code> → Narad’s ⋯ menu → <strong>Auto‑start on device login</strong>.', 'साइन‑इन पर अपने‑आप खुले: Chrome में <code>chrome://apps</code> खोलें, Narad पर राइट‑क्लिक → <strong>Start app when you sign in</strong>। Edge में <code>edge://apps</code> → Narad का ⋯ मेन्यू → <strong>Auto‑start on device login</strong>।')}
    ${step('Minimise it instead of closing it: it stays connected in the background and other devices can reach you.', 'बंद करने की जगह छोटा (minimise) करें: यह पीछे जुड़ा रहता है और दूसरे डिवाइस आप तक पहुँच सकते हैं।')}
  </ol>`,
)

const mac = device(
  'mac',
  'laptop',
  'Mac',
  bi('Chrome, Edge or Safari 17+', 'Chrome, Edge या Safari 17+'),
  `<h3>${bi('Install', 'इंस्टॉल करें')}</h3><ol>
    ${step(`<strong>Chrome or Edge:</strong> open <a href="${INSTALL}" data-app-link>${APP_LABEL}</a>, click <strong>Install Narad</strong> (or the install icon in the address bar), then <strong>Install</strong>.`, `<strong>Chrome या Edge:</strong> <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> खोलें, <strong>Narad इंस्टॉल करें</strong> दबाएँ (या एड्रेस बार का इंस्टॉल आइकन), फिर <strong>Install</strong>।`)}
    ${step(`<strong>Safari (macOS Sonoma or later):</strong> open <a href="${APP}" data-app-link>${APP_LABEL}</a>, choose <strong>File → Add to Dock</strong>, then <strong>Add</strong>.`, `<strong>Safari (macOS Sonoma या नया):</strong> <a href="${APP}" data-app-link>${APP_LABEL}</a> खोलें, <strong>File → Add to Dock</strong> चुनें, फिर <strong>Add</strong>।`)}
    ${step('Narad opens in its own window, with its own icon in the Dock and in Launchpad.', 'Narad अपनी विंडो में खुलता है, Dock और Launchpad में अपने आइकन के साथ।')}
  </ol>
  <h3>${bi('Keep it ready all the time', 'हमेशा तैयार रखें')}</h3><ol>
    ${step('Right‑click the Narad icon in the Dock → <strong>Options</strong> → <strong>Keep in Dock</strong>.', 'Dock में Narad आइकन पर राइट‑क्लिक → <strong>Options</strong> → <strong>Keep in Dock</strong>।')}
    ${step('Start it at login: <strong>System Settings → General → Login Items → +</strong> and pick Narad (Chrome: <code>chrome://apps</code> → right‑click → <strong>Start app when you sign in</strong>).', 'लॉग‑इन पर अपने‑आप खुले: <strong>System Settings → General → Login Items → +</strong> और Narad चुनें (Chrome: <code>chrome://apps</code> → राइट‑क्लिक → <strong>Start app when you sign in</strong>)।')}
    ${step('Minimise it instead of quitting: it stays connected and other devices can reach you.', 'बंद (Quit) करने की जगह छोटा करें: यह जुड़ा रहता है और दूसरे डिवाइस आप तक पहुँच सकते हैं।')}
  </ol>`,
)

const other = device(
  'other',
  'browser',
  bi('Linux & Chromebook', 'Linux और Chromebook'),
  bi('Chrome, Edge, Chromium', 'Chrome, Edge, Chromium'),
  `<ol>
    ${step(`Open <a href="${INSTALL}" data-app-link>${APP_LABEL}</a> and click <strong>Install Narad</strong> (or the install icon in the address bar).`, `<a href="${INSTALL}" data-app-link>${APP_LABEL}</a> खोलें और <strong>Narad इंस्टॉल करें</strong> दबाएँ (या एड्रेस बार का इंस्टॉल आइकन)।`)}
    ${step('It appears with your other apps and opens in its own window. Pin it to the shelf or dock.', 'यह आपके बाकी ऐप्स के साथ दिखता है और अपनी विंडो में खुलता है। इसे shelf या dock में पिन करें।')}
  </ol>`,
)

const FAQ = [
  ['Is the installed Narad a real app?', 'It is the same Narad, installed by your browser as an app: its own icon, its own window, Start menu / Dock / home‑screen entry, and on Android a place in the Share menu. No app store, no download of an installer, and it updates itself.', 'क्या इंस्टॉल किया Narad असली ऐप है?', 'यह वही Narad है, जिसे आपका ब्राउज़र ऐप की तरह इंस्टॉल करता है: अपना आइकन, अपनी विंडो, Start मेन्यू / Dock / होम‑स्क्रीन में जगह, और Android पर Share मेन्यू में भी। कोई app store नहीं, कोई installer नहीं, और यह अपने‑आप अपडेट होता है।'],
  ['Does it keep running in the background?', 'While its window is open, yes, even minimised or behind other windows: other devices see you and can send to you. When you close it completely, it stops. Phones pause apps that are in the background; Narad then shows you as “Away” to others, keeps their messages waiting, and delivers them the moment you open it again.', 'क्या यह पीछे (बैकग्राउंड में) चलता रहता है?', 'जब तक इसकी विंडो खुली है, हाँ, छोटी करने पर या दूसरी विंडो के पीछे भी: दूसरे डिवाइस आपको देखते हैं और भेज सकते हैं। पूरा बंद करने पर यह रुक जाता है। फोन पीछे वाले ऐप रोक देते हैं; तब Narad दूसरों को आपको “दूर” दिखाता है, उनके संदेश रोक कर रखता है और खोलते ही पहुँचा देता है।'],
  ['How do I uninstall it?', 'Like any app: long‑press the icon → Uninstall / Remove (Android, iPhone). On a computer open Narad, click ⋮ in its title bar → Uninstall, or remove it from chrome://apps (edge://apps).', 'इसे हटाएँ कैसे?', 'किसी भी ऐप की तरह: आइकन पर देर तक दबाएँ → Uninstall / Remove (Android, iPhone)। कंप्यूटर पर Narad खोलें, टाइटल बार में ⋮ → Uninstall, या chrome://apps (edge://apps) से हटाएँ।'],
  ['Does installing change privacy?', 'No. Installed or not, files go straight from device to device, end‑to‑end encrypted, and nothing is stored on a server. Installing only gives Narad an icon and a window.', 'क्या इंस्टॉल करने से प्राइवेसी बदलती है?', 'नहीं। इंस्टॉल हो या न हो, फाइलें सीधे डिवाइस से डिवाइस जाती हैं, end‑to‑end encrypted, और सर्वर पर कुछ store नहीं होता। इंस्टॉल करने से Narad को बस एक आइकन और विंडो मिलती है।'],
]

const body = `
<article class="article">
  <div class="wrap article-grid"><div class="article-in">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Narad</a> › <span>${bi('Download app', 'ऐप डाउनलोड')}</span></nav>
    <h1><span data-en>Install Narad on every device</span><span data-hi>हर डिवाइस पर Narad इंस्टॉल करें</span></h1>
    <p class="lede">${bi('One minute per device, no app store. Narad gets its own icon and window on Android, iPhone, Windows and Mac, shows up in the Share menu on Android, and stays one tap away.', 'हर डिवाइस पर एक मिनट, कोई app store नहीं। Android, iPhone, Windows और Mac पर Narad को अपना आइकन और विंडो मिलती है, Android पर Share मेन्यू में दिखता है, और हमेशा एक टैप दूर रहता है।')}</p>
    <div class="install-actions">
      <a class="btn btn-primary" href="${INSTALL}" data-app-link>${i('install')}${bi('Install on this device', 'इस डिवाइस पर इंस्टॉल करें')}</a>
      <a class="btn" href="#devices">${bi('Steps for each device', 'हर डिवाइस के steps')}</a>
    </div>
    <p class="tip" data-detected hidden>${bi('Your device:', 'आपका डिवाइस:')} <strong data-detected-name></strong></p>
    <div class="devices" id="devices">
      ${android}${ios}${windows}${mac}${other}
    </div>
    <div class="prose">
      <div class="note">${bi('Set it up on two devices and they find each other on the same Wi‑Fi straight away. On different networks, use <strong>Share with code</strong> once, then <strong>Add as contact</strong>: from then on they see each other anywhere.', 'दो डिवाइस पर लगाएँ और एक ही Wi‑Fi पर वे तुरंत एक‑दूसरे को ढूँढ लेते हैं। अलग नेटवर्क पर एक बार <strong>कोड से भेजें</strong>, फिर <strong>संपर्क में जोड़ें</strong>: उसके बाद वे कहीं भी एक‑दूसरे को देखते हैं।')}</div>
      <h2>FAQ</h2>
    </div>
    ${faqHtml(FAQ)}
    ${related([['/share-files-with-anyone', 'Share files with anyone', 'the 6‑digit code, explained'], ['/airdrop-alternative', 'AirDrop for Windows and Android', 'any device to any device'], ['/receive', 'Receive with a code', 'type six digits, done']])}
  </div>${sideCard()}</div>
</article>
<script>
(function () {
  var ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
  var id = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'ios'
    : /Android/.test(ua) ? 'android'
    : /Windows/.test(ua) ? 'windows'
    : /Macintosh/.test(ua) ? 'mac'
    : 'other';
  var el = document.getElementById(id), list = document.getElementById('devices');
  if (!el || !list) return;
  el.open = true;
  list.insertBefore(el, list.firstChild); // your device first
  var note = document.querySelector('[data-detected]'), name = document.querySelector('[data-detected-name]');
  var sum = el.querySelector('summary span');
  if (note && name && sum) { name.textContent = sum.firstChild.textContent; note.hidden = false; }
  if (location.hash && document.getElementById(location.hash.slice(1))) document.getElementById(location.hash.slice(1)).open = true;
})();
</script>
`

export default {
  path: '/install',
  title: 'Download Narad App — Install on Android, iPhone, Windows & Mac | Free',
  description: 'Install Narad as an app on Android, iPhone, iPad, Windows and Mac in a minute, no app store. Own icon and window, Share menu on Android, starts with your computer.',
  llmTitle: 'Install the Narad app',
  body,
  jsonld: [
    crumbs([['Narad', '/'], ['Download app', '/install']]),
    howTo('Install Narad as an app', [['Open Narad', `Open ${HOST}/app in Chrome, Edge or Safari.`], ['Install', 'Tap Install Narad (Android, Windows, Mac), or Share → Add to Home Screen (iPhone).'], ['Pin it', 'Pin it to the taskbar or Dock, or find it on your home screen and in the Share menu (Android).']], 'Install Narad as an app on any device, no app store.'),
    faqLd(FAQ),
  ],
}
