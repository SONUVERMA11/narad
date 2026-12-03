import { APP_LABEL, APP_LD, EMAIL, GITHUB, HOST, ORG, SITE, bi, codeEntry, ctaBand, faqHtml, faqLd, i, ico, openBtn } from '../layout.mjs'
import { stageHtml } from '../stage.mjs'

const FAQ = [
  ['Is Narad really free to send files online?', 'Yes. Personal use is free with no size limit, no account and no ads. Teams pay ₹149 per user per month for shared spaces, priority relays and an admin console.', 'क्या Narad से फाइल भेजना सच में मुफ़्त है?', 'हाँ। Personal use मुफ़्त है: न size limit, न अकाउंट, न ads। टीमें shared spaces, priority relay और admin console के लिए ₹149/user/महीना देती हैं।'],
  ['How do I share a file with someone who does not have Narad?', `Open Narad, add the file or text and tap Share with code. Tell them the 6‑digit code; they type it at ${HOST}/receive in any browser. Nothing to install on either side.`, 'जिसके पास Narad नहीं है उसे फाइल कैसे भेजूँ?', `Narad खोलें, फाइल या टेक्स्ट जोड़ें और “कोड से भेजें” दबाएँ। उन्हें 6 अंकों का कोड बताएँ; वे ${HOST}/receive पर किसी भी ब्राउज़र में डालें। दोनों तरफ़ कुछ install नहीं।`],
  ['Is there a file size limit?', 'No. Files stream from one device to the other and are written to disk as they arrive, on phones too, so a 20 GB video works as well as a 2 KB note. If the Wi‑Fi drops, the transfer resumes from the last byte.', 'क्या file size की limit है?', 'नहीं। फाइल एक डिवाइस से दूसरे पर stream होकर आते ही disk पर लिखी जाती है, फ़ोन पर भी, इसलिए 20 GB वीडियो भी 2 KB note जितनी आसानी से जाता है। Wi‑Fi टूटे तो उसी byte से आगे चलता है।'],
  ['How do I know the file really arrived?', 'The sender shows Done only after the receiving device confirms that every byte is written. Each chunk is authenticated and must arrive in order; anything else stops the transfer and resumes it cleanly.', 'कैसे पता चले कि फाइल सच में पहुँच गई?', 'भेजने वाले को Done तभी दिखता है जब पाने वाला डिवाइस पुष्टि करे कि हर byte लिख गई। हर chunk authenticate होता है और क्रम में ही आना चाहिए; वरना transfer रुककर साफ़ तरीके से resume होता है।'],
  ['Do both devices need to be online?', 'Yes. Narad is device to device; there is no cloud copy. That is exactly why nothing is stored anywhere. If a contact is offline you can nudge them with a push notification.', 'क्या दोनों डिवाइस ऑनलाइन होने चाहिए?', 'हाँ। Narad डिवाइस‑से‑डिवाइस है; कोई cloud copy नहीं। इसीलिए कुछ भी कहीं store नहीं होता। Contact offline हो तो push notification से nudge कर सकते हैं।'],
  ['What does the Narad server see?', 'Your IP address, a random session id, your device name and a hash of the room you are in. Never file names, sizes, text or content: all of that travels inside an AES‑256‑GCM channel between the two devices.', 'Narad का सर्वर क्या देखता है?', 'आपका IP address, एक random session id, डिवाइस का नाम और room का hash। फाइल के नाम, size, टेक्स्ट या content कभी नहीं: वह सब दो डिवाइस के बीच AES‑256‑GCM चैनल में जाता है।'],
  ['What if my office network blocks it?', 'Some firewalls block direct connections. Narad then falls back to a relay that only forwards encrypted bytes; it cannot read them. The Team plan includes priority relays.', 'अगर मेरा ऑफिस नेटवर्क इसे रोक दे?', 'कुछ firewall सीधा connection रोकते हैं। तब Narad relay पर चला जाता है जो सिर्फ़ encrypted bytes आगे बढ़ाता है; उन्हें पढ़ नहीं सकता। Team plan में priority relay शामिल है।'],
  ['Does it work on iPhone and Android?', `Yes, in Safari and Chrome. There is nothing to install: open ${APP_LABEL} and add it to your home screen if you like. iPhone, Android, Windows, Mac and Linux all talk to each other.`, 'क्या iPhone और Android पर चलता है?', `हाँ, Safari और Chrome में। कुछ install नहीं करना: ${APP_LABEL} खोलें और चाहें तो home screen पर जोड़ें। iPhone, Android, Windows, Mac और Linux सब आपस में बात करते हैं।`],
]

const way = (en, hi, pe, ph, art) => `<div class="way"><h3>${bi(en, hi)}</h3><p>${bi(pe, ph)}</p><div class="art" aria-hidden="true">${art}</div></div>`
const yes = (e = '', h = '') => `<span class="y">${i('check')}${e ? bi(e, h || e) : ''}</span>`
const no = (e = '', h = '') => `<span class="n">${i('x')}${e ? bi(e, h || e) : ''}</span>`

const body = `
<section class="hero">
  <div class="wrap">
    <h1><span data-en><span class="l l1">Here to there.</span><span class="l l2">Nothing in between.</span></span><span data-hi><span class="l l1">यहाँ से वहाँ।</span><span class="l l2">बीच में कोई नहीं।</span></span></h1>
    <div class="hero-row">
      <p class="lede">${bi('Narad sends files of any size, text and your clipboard straight from one device to another. Encrypted end to end. No account, no upload, no copy left on any server.', 'Narad किसी भी साइज़ की फाइल, टेक्स्ट और क्लिपबोर्ड सीधे एक डिवाइस से दूसरे पर भेजता है। End‑to‑end encrypted। न अकाउंट, न upload, न किसी सर्वर पर कोई copy।')}</p>
      <div class="hero-actions">
        ${openBtn()}
        ${codeEntry()}
      </div>
    </div>
    ${stageHtml()}
  </div>
</section>

<section class="sec" id="carries"><div class="wrap">
  <div class="sec-head"><h2>${bi('Send whatever you are holding', 'जो हाथ में है, भेज दो')}</h2><p>${bi('Four kinds of things travel on the same direct, encrypted line.', 'चार तरह की चीज़ें उसी सीधी, encrypted line पर जाती हैं।')}</p></div>
  <div class="tiles" data-swipe>
    <article class="tile t-file k-file">
      <h3>${bi('Files, any size', 'फाइलें, किसी भी साइज़ की')}</h3>
      <p>${bi('A 2 KB note or a 20 GB film, and whole folders too. It streams from disk to disk, so nothing uploads first and memory never fills. <a class="ulink" href="/send-large-files">Sending large files</a>', '2 KB का note हो या 20 GB की फ़िल्म, पूरे फ़ोल्डर भी। Disk से disk stream होता है, इसलिए पहले कुछ upload नहीं होता और memory नहीं भरती। <a class="ulink" href="/send-large-files">बड़ी फाइलें भेजना</a>')}</p>
      <div class="art" data-seen><div class="panel">
        <div class="run-file">${ico('film')}<b>wedding‑film.mkv</b><span>18.6 GB</span></div>
        <div class="run-track" aria-hidden="true"><u></u><em></em></div>
        <ol class="run-marks">
          <li><b>0%</b>${bi('Starts at once', 'तुरंत शुरू')}</li>
          <li><b>42%</b>${bi('Wi‑Fi drops. It carries on from the last byte.', 'Wi‑Fi गया। आख़िरी byte से आगे चलता है।')}</li>
          <li><b>100%</b>${bi('Their device confirms it', 'उनका डिवाइस पुष्टि करता है')}</li>
        </ol>
      </div></div>
    </article>
    <article class="tile t-text k-text">
      <h3>${bi('Text and links', 'टेक्स्ट और links')}</h3>
      <p>${bi('An address, a Wi‑Fi password, a meeting link. It appears on the other screen, ready to copy.', 'पता, Wi‑Fi password, meeting link। दूसरी स्क्रीन पर आ जाता है, copy के लिए तैयार।')}</p>
      <div class="art" aria-hidden="true"><div class="panel note-card">
        <p>${bi('Gate 2, Tower B, 9th floor. Call when you reach.', 'Gate 2, Tower B, 9वीं मंज़िल। पहुँचकर call करना।')}</p>
        <span class="lnk">maps.app/tower-b</span><br>
        <span class="copy">${i('copy')}${bi('Copy', 'Copy')}</span>
      </div></div>
    </article>
    <article class="tile t-clip k-clip">
      <h3>${bi('Your clipboard', 'आपका क्लिपबोर्ड')}</h3>
      <p>${bi('Copy on the phone, paste on the laptop. Switched on per contact, from both sides. <a class="ulink" href="/online-clipboard">How clipboard sync works</a>', 'फ़ोन पर copy, लैपटॉप पर paste। हर contact के लिए, दोनों तरफ़ से चालू। <a class="ulink" href="/online-clipboard">Clipboard sync कैसे चलता है</a>')}</p>
      <div class="art clip-flow" aria-hidden="true">
        <div class="panel"><small>${i('phone')}${bi('Copied', 'Copy किया')}</small><b>447 109</b></div>
        ${i('arrow')}
        <div class="panel"><small>${i('laptop')}${bi('Paste', 'Paste करो')}</small><b>447 109</b></div>
      </div>
    </article>
    <article class="tile t-chat k-chat">
      <h3>${bi('Chat that is not kept', 'चैट जो रखी नहीं जाती')}</h3>
      <p>${bi('Quick messages on the same line. Close the tab and they are gone.', 'उसी line पर छोटे मैसेज। Tab बंद करो और वे ख़त्म।')}</p>
      <div class="art bubbles" aria-hidden="true">
        <p class="them">${bi('Sent the film. 18.6 GB, original quality.', 'फ़िल्म भेज दी। 18.6 GB, असली quality।')}</p>
        <p class="me">${bi('Got it. Playing now.', 'मिल गई। चला रहा हूँ।')}</p>
      </div>
    </article>
  </div>
</div></section>

<section class="sec" id="connect"><div class="wrap">
  <div class="sec-head"><h2>${bi('Four ways to find each other', 'एक‑दूसरे तक पहुँचने के चार तरीके')}</h2><p>${bi('However two devices meet, the bytes travel on one direct line between them.', 'दो डिवाइस चाहे जैसे मिलें, bytes उनके बीच एक सीधी line पर जाती हैं।')}</p></div>
  <div class="ways">
    ${way('A six‑digit code', 'छह अंकों का कोड',
      `For anyone, anywhere. Say it out loud or send the link; they type it at ${HOST}/receive in any browser. <a class="ulink" href="/share-files-with-anyone">How sharing with a code works</a>`,
      `किसी के लिए भी, कहीं भी। बोलकर बताओ या link भेजो; वे उसे ${HOST}/receive पर किसी भी ब्राउज़र में डालें। <a class="ulink" href="/share-files-with-anyone">कोड से भेजना कैसे चलता है</a>`,
      '<div class="digits">482 <b>913</b></div>')}
    ${way('The same Wi‑Fi', 'एक ही Wi‑Fi',
      'Devices just appear, and the bytes never leave your router. If one is missing, a network tag on both screens explains why. <a class="ulink" href="/airdrop-alternative">AirDrop, for every device</a>',
      'डिवाइस अपने आप दिखते हैं, और bytes राउटर से बाहर नहीं जातीं। कोई न दिखे तो दोनों स्क्रीन पर network tag वजह बता देता है। <a class="ulink" href="/airdrop-alternative">हर डिवाइस के लिए AirDrop</a>',
      `<div class="near"><span class="me">${i('phone')}</span><span>${i('laptop')}</span><span>${i('laptop')}</span><em>3F9A</em></div>`)}
    ${way('Paired devices', 'जोड़े हुए डिवाइस',
      'After one transfer, tap Add as contact. Your devices then find each other on any network, with no code and no account.',
      'एक transfer के बाद “संपर्क में जोड़ें” दबाओ। फिर आपके डिवाइस किसी भी नेटवर्क पर एक‑दूसरे को ढूँढ लेते हैं, बिना कोड, बिना अकाउंट।',
      '<div class="pairs"><span>Neela Morni</span><span>Shyam Mayur</span></div>')}
    ${way('A team space', 'टीम स्पेस',
      'One invite link for the whole office. Everyone with it sees everyone else, at the office or at home. The secret lives in the link, not on our server.',
      'पूरे ऑफिस के लिए एक invite link। जिसके पास है, वह सबको देखता है, ऑफिस में या घर से। Secret link में रहता है, हमारे सर्वर पर नहीं।',
      `<div class="faces"><i>🦚</i><i>🐘</i><i>🦜</i><i>🐅</i><i>🦢</i><em>${bi('12 online', '12 online')}</em></div>`)}
  </div>
</div></section>

<section class="sec" id="security"><div class="wrap">
  <div class="sec-head"><h2>${bi('Private by construction', 'बनावट से private')}</h2><p>${bi(`The server introduces two devices and can do no more than that. The <a class="ulink" href="${GITHUB}/blob/main/SECURITY.md">security model</a> is public.`, `सर्वर दो डिवाइस का परिचय कराता है, इससे ज़्यादा कुछ नहीं कर सकता। <a class="ulink" href="${GITHUB}/blob/main/SECURITY.md">Security model</a> सार्वजनिक है।`)}</p></div>
  <div class="ledger">
    <div class="sees">
      <h3>${i('eye')}${bi('The server sees', 'सर्वर देखता है')}</h3>
      <ul>
        <li><b>${bi('Your IP address', 'आपका IP address')}</b>${bi('Needed to introduce two devices.', 'दो डिवाइस मिलाने के लिए ज़रूरी।')}</li>
        <li><b>${bi('A random session id', 'एक random session id')}</b>${bi('New on every reload.', 'हर reload पर नया।')}</li>
        <li><b>${bi('Your device name', 'आपके डिवाइस का नाम')}</b>${bi('So the other side knows who is calling.', 'ताकि दूसरी तरफ़ पता हो कौन है।')}</li>
        <li><b>${bi('Which room you are in', 'आप किस room में हैं')}</b>${bi('As a hash, and only while you are in it.', 'Hash के रूप में, और सिर्फ़ जब तक आप उसमें हैं।')}</li>
      </ul>
    </div>
    <div class="never">
      <h3>${i('eyeoff')}${bi('The server never sees', 'सर्वर कभी नहीं देखता')}</h3>
      <ul>
        <li><b>${bi('File contents', 'फाइल का content')}</b>${bi('Bytes go device to device under AES‑256‑GCM.', 'Bytes डिवाइस‑से‑डिवाइस AES‑256‑GCM में जाती हैं।')}</li>
        <li><b>${bi('File names and sizes', 'फाइल के नाम और साइज़')}</b>${bi('Metadata rides inside the encrypted channel.', 'Metadata भी encrypted चैनल के अंदर जाता है।')}</li>
        <li><b>${bi('Messages and clipboard', 'मैसेज और क्लिपबोर्ड')}</b>${bi('Same channel, same keys.', 'वही चैनल, वही keys।')}</li>
        <li><b>${bi('Contacts and codes', 'Contacts और कोड')}</b>${bi('Secrets live on your devices and in links.', 'Secrets आपके डिवाइस और links में रहते हैं।')}</li>
      </ul>
    </div>
  </div>
</div></section>

<section class="sec" id="compare"><div class="wrap">
  <div class="sec-head"><h2>${bi('Next to what you use now', 'जो अभी इस्तेमाल करते हो, उसके सामने')}</h2><p>${bi('Email, chat apps and cloud drives were built to keep a copy. That copy is the problem.', 'Email, chat app और cloud drive एक copy रखने के लिए बने हैं। वही copy समस्या है।')}</p></div>
  <div class="vs-pick" data-vs-pick aria-label="Compare Narad with">
    <button type="button" data-col="3" aria-pressed="true">WeTransfer</button><button type="button" data-col="4" aria-pressed="false">WhatsApp</button><button type="button" data-col="5" aria-pressed="false">Email</button><button type="button" data-col="6" aria-pressed="false">AirDrop</button>
  </div>
  <div class="tablewrap"><table data-vs="3">
    <thead><tr><th></th><th class="us">Narad</th><th>WeTransfer</th><th>WhatsApp</th><th>Email</th><th>AirDrop</th></tr></thead>
    <tbody>
      <tr><td>${bi('Size limit', 'Size limit')}</td><td class="us">${bi('None', 'कोई नहीं')}</td><td>${bi('3 GB a month on the free plan', 'Free plan पर 3 GB प्रति महीना')}</td><td>2 GB</td><td>25 MB</td><td>${bi('None', 'कोई नहीं')}</td></tr>
      <tr><td>${bi('Stored on a server', 'सर्वर पर store')}</td><td class="us">${yes('Never', 'कभी नहीं')}</td><td>${no('Until the link expires', 'Link expire होने तक')}</td><td>${no('Yes', 'हाँ')}</td><td>${no('Forever', 'हमेशा')}</td><td>${yes('No', 'नहीं')}</td></tr>
      <tr><td>${bi('Needs an account', 'अकाउंट चाहिए')}</td><td class="us">${yes('No', 'नहीं')}</td><td>${bi('Varies by plan', 'Plan पर निर्भर')}</td><td>${no('Yes', 'हाँ')}</td><td>${no('Yes', 'हाँ')}</td><td>${yes('No', 'नहीं')}</td></tr>
      <tr><td>${bi('iPhone, Android, Windows, Mac', 'iPhone, Android, Windows, Mac')}</td><td class="us">${yes('Any browser', 'कोई भी ब्राउज़र')}</td><td>${yes()}</td><td>${yes()}</td><td>${yes()}</td><td>${no('Apple only', 'सिर्फ़ Apple')}</td></tr>
      <tr><td>${bi('End‑to‑end encrypted', 'End‑to‑end encrypted')}</td><td class="us">${yes('You can verify it', 'आप जाँच सकते हैं')}</td><td>${no()}</td><td>${yes()}</td><td>${no()}</td><td>${yes()}</td></tr>
      <tr><td>${bi('Resumes after a drop', 'टूटने पर resume')}</td><td class="us">${yes()}</td><td>${no()}</td><td>${no()}</td><td>${no()}</td><td>${no()}</td></tr>
      <tr><td>${bi('Keeps original quality', 'असली quality रहती है')}</td><td class="us">${yes()}</td><td>${yes()}</td><td>${no('Compresses media', 'Media compress करता है')}</td><td>${yes()}</td><td>${yes()}</td></tr>
    </tbody>
  </table></div>
</div></section>

<section class="sec" id="extension"><div class="wrap">
  <div class="sec-head"><h2>${bi('Runs on what you already have', 'जो आपके पास है, उसी पर चलता है')}</h2><p>${bi('No app store and no installer. A browser is enough; the rest is there if you want it.', 'न app store, न installer। ब्राउज़र काफ़ी है; बाकी सब चाहो तो है।')}</p></div>
  <div class="plats">
    <div class="plat">${ico('browser')}<div><h3>${bi('Any browser', 'कोई भी ब्राउज़र')}</h3><p>${bi('iPhone, Android, Windows, Mac and Linux all talk to each other. Nothing to install.', 'iPhone, Android, Windows, Mac और Linux सब आपस में बात करते हैं। कुछ install नहीं।')}</p></div></div>
    <div class="plat">${ico('install')}<div><h3>${bi('Install it', 'Install कर लो')}</h3><p>${bi('Add Narad to your home screen or dock. It then shows up in the system share menu.', 'Narad को home screen या dock पर जोड़ो। फिर वह system के share menu में दिखता है।')}</p></div></div>
    <div class="plat">${ico('cursor')}<div><h3>${bi('Chrome extension', 'Chrome extension')}</h3><p>${bi('Right‑click any text, link or image and send it. Your devices stay connected in the background.', 'किसी भी टेक्स्ट, link या image पर right‑click करके भेजो। आपके डिवाइस background में जुड़े रहते हैं।')}</p></div></div>
    <div class="plat next">${ico('phone')}<div><h3>${bi('Android and iOS apps', 'Android और iOS app')}</h3><p>${bi('For transfers that keep going in the background, and for sending with no internet at all.', 'उन transfer के लिए जो background में चलते रहें, और बिना internet के भेजने के लिए।')}</p></div><span class="state">${bi('Being built now', 'अभी बन रहे हैं')}</span></div>
  </div>
</div></section>

<section class="sec" id="pricing"><div class="wrap">
  <div class="sec-head"><h2>${bi('Free for people', 'लोगों के लिए मुफ़्त')}</h2><p>${bi('Teams pay for the things teams need. Nobody pays for size or speed.', 'टीमें उन चीज़ों के लिए देती हैं जो टीमों को चाहिए। Size या speed के लिए कोई नहीं देता।')}</p></div>
  <div class="plans" data-swipe>
    <div class="plan">
      <div class="top"><span class="name">Personal</span></div>
      <div class="price">₹0<small>${bi('forever', 'हमेशा')}</small></div>
      <p class="who">${bi('For you and the people you share with.', 'आपके और आपके लोगों के लिए।')}</p>
      <ul><li>${i('check')}${bi('No size limit, no transfer limit', 'न size limit, न transfer limit')}</li><li>${i('check')}${bi('Codes, same Wi‑Fi, contacts', 'कोड, same Wi‑Fi, contacts')}</li><li>${i('check')}${bi('Clipboard sync and chat', 'Clipboard sync और chat')}</li><li>${i('check')}${bi('Chrome extension', 'Chrome extension')}</li></ul>
      ${openBtn('btn')}
    </div>
    <div class="plan pick">
      <div class="top"><span class="name">Team</span><span class="note">${bi('Most offices', 'ज़्यादातर ऑफिस')}</span></div>
      <div class="price">₹149<small>${bi('per user, per month', 'प्रति user, प्रति महीना')}</small></div>
      <p class="who">${bi('For offices that share all day and want it managed.', 'उन ऑफिसों के लिए जो दिन भर share करते हैं और manage चाहते हैं।')}</p>
      <ul><li>${i('check')}${bi('Everything in Personal', 'Personal का सब कुछ')}</li><li>${i('check')}${bi('Spaces with 200 or more members', '200 या ज़्यादा सदस्यों वाले spaces')}</li><li>${i('check')}${bi('Priority relays for strict firewalls', 'सख़्त firewall के लिए priority relay')}</li><li>${i('check')}${bi('Admin console and device management', 'Admin console और device management')}</li></ul>
      <a class="btn" href="mailto:${EMAIL}?subject=Narad%20Team">${bi('Talk to us', 'बात करें')}</a>
    </div>
    <div class="plan">
      <div class="top"><span class="name">Self‑host</span></div>
      <div class="price">₹14,999<small>${bi('per year', 'प्रति साल')}</small></div>
      <p class="who">${bi('For teams that keep everything inside their own walls.', 'उन टीमों के लिए जो सब कुछ अपनी दीवारों के अंदर रखती हैं।')}</p>
      <ul><li>${i('check')}${bi('The whole stack on your servers', 'पूरा stack आपके सर्वर पर')}</li><li>${i('check')}${bi('Works in air‑gapped offices', 'बिना‑इंटरनेट ऑफिस में भी')}</li><li>${i('check')}${bi('A year of updates', 'एक साल के updates')}</li></ul>
      <a class="btn" href="${GITHUB}/tree/main/infra/selfhost">${bi('Read the guide', 'गाइड पढ़ें')}</a>
    </div>
  </div>
</div></section>

<section class="sec" id="faq"><div class="wrap">
  <div class="sec-head"><h2>${bi('Questions', 'सवाल')}</h2><p>${bi(`Something else? <a class="ulink" href="mailto:${EMAIL}">Write to us</a>.`, `कुछ और पूछना है? <a class="ulink" href="mailto:${EMAIL}">हमें लिखें</a>।`)}</p></div>
  ${faqHtml(FAQ, 2)}
</div></section>
${ctaBand()}
`

export default {
  path: '/',
  title: 'Narad: Send Files Online Free, No Sign‑Up. Share Files, Text and Clipboard with a Code',
  llmTitle: 'Narad home',
  description: 'Free online file sharing: send files of any size, text and your clipboard straight to any device with a 6‑digit code or over Wi‑Fi. No account, end‑to‑end encrypted, nothing stored on a server. iPhone, Android, Windows, Mac.',
  body,
  scripts: ['/ribbon.js'],
  jsonld: [ORG, { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Narad', url: SITE, inLanguage: ['en', 'hi'] }, APP_LD, faqLd(FAQ.map(([q, a]) => [q, a]))],
}
