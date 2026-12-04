// Guides: one page per search intent (file transfer, phone to PC, Android ↔ iPhone, clipboard, text, P2P,
// alternatives, the brand itself, Hindi). Each answers the question in its first paragraph (what search snippets and
// AI answers quote), shows the steps, compares honestly, and links to its neighbours. Facts only: what Narad does today.
import { APP, APP_LABEL, DEVELOPER, HOST, crumbs, faqHtml, faqLd, howTo, i, receiveBox, related, sideCard } from '../layout.mjs'

const yes = (t = '') => `<span class="y">${i('check')}${t}</span>`
const no = (t = '') => `<span class="n">${i('x')}${t}</span>`
const open = (label = 'Open Narad') => `<a class="btn btn-primary" href="${APP}" data-app-link>${label}</a>`
const appLink = `<a href="${APP}" data-app-link>${APP_LABEL}</a>`

/** Narad vs one or more alternatives. rows: [label, narad, ...others] */
const table = (others, rows) => `<div class="tablewrap"><table data-vs="3">
  <thead><tr><th></th><th class="us">Narad</th>${others.map((o) => `<th>${o}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(([label, us, ...o]) => `<tr><td>${label}</td><td class="us">${us}</td>${o.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody>
</table></div>`

function guide({ path, crumb, h1, lede, actions, body, faq, rel, title, description, steps, stepsName, lang, llmTitle }) {
  return {
    path,
    title,
    description,
    lang,
    llmTitle,
    body: `
<article class="article">
  <div class="wrap article-grid"><div class="article-in">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Narad</a> › <span>${crumb}</span></nav>
    <h1>${h1}</h1>
    <p class="lede">${lede}</p>
    <div class="actions">${actions ?? `${open()}<a class="btn" href="/receive">I have a code</a>`}</div>
    <div class="prose">
      ${body}
      <h2>${lang === 'hi' ? 'सवाल‑जवाब' : 'FAQ'}</h2>
    </div>
    ${faqHtml(faq)}
    ${receiveBox()}
    ${related(rel)}
  </div>${sideCard()}</div>
</article>`,
    jsonld: [crumbs([['Narad', '/'], [crumb, path]]), ...(steps ? [howTo(stepsName, steps, description)] : []), faqLd(faq)],
  }
}

const SAME = 'Same Wi‑Fi: open Narad on both devices and they appear on each other’s screen within seconds, no code needed.'
const CODE = `Anywhere else: tap <strong>Share with code</strong>, add files or text, and read out the 6 digits. The other person types them at <a href="/receive">${HOST}/receive</a>.`
const LIMIT = 'Both devices have to be online at the same time: Narad sends straight from one device to the other and keeps no copy anywhere, so there is nothing to collect later.'

export default [
  guide({
    path: '/file-transfer',
    crumb: 'Online file transfer',
    title: 'Free Online File Transfer Between Any Devices, No Size Limit | Narad',
    description: 'Transfer files online between phone, laptop and PC, free. No sign‑up, no size limit, no upload: files go device to device, end‑to‑end encrypted.',
    llmTitle: 'Online file transfer with Narad',
    h1: 'Online file transfer between any two devices',
    lede: 'Narad is a free online file transfer that sends files straight from one device to another, in the browser. No upload, no size limit, no account: open it on both devices, and the file goes across encrypted end to end, with nothing stored on any server.',
    body: `
      <h2>How to transfer a file online</h2>
      <ol>
        <li>Open ${appLink} on the device that has the file. Phone, laptop, PC, tablet: any modern browser.</li>
        <li>${SAME}</li>
        <li>${CODE}</li>
        <li>Pick the file (or a whole folder, or drag it in). The other device taps <strong>Accept</strong> and the transfer starts, with live progress on both screens.</li>
      </ol>
      <h2>Three ways devices find each other</h2>
      <ul>
        <li><strong>Nearby.</strong> Devices on the same Wi‑Fi see each other automatically, and the bytes stay inside your network.</li>
        <li><strong>A 6‑digit code.</strong> For anyone, anywhere, for 15 minutes. Several people can use the same code.</li>
        <li><strong>Contacts.</strong> Pair two devices once and they find each other on any network from then on, without codes. Good for your own phone and laptop.</li>
      </ul>
      <h2>Narad compared with the usual ways</h2>
      ${table(['Upload‑and‑link services', 'Email', 'USB cable'], [
        ['Size limit', yes('None'), no('Capped on free plans'), no('About 25 MB'), yes('None')],
        ['Copy kept on a server', yes('Never'), no('Until the link expires'), no('Forever'), yes('No')],
        ['Wait to upload, then download', yes('No, one direct trip'), no('Yes, twice the time'), no('Yes'), yes('No')],
        ['Works phone ↔ computer, any brand', yes(), yes(), yes(), no('Needs the right cable')],
        ['Account needed', yes('No'), no('Often'), no('Yes'), yes('No')],
        ['Resumes after a dropped connection', yes(), no('Usually not'), no(), no()],
      ])}
      <h2>Why it is fast</h2>
      <p>An upload‑and‑link service moves every byte twice: up to its server, then down to the other person. Narad moves it once, directly. On the same Wi‑Fi the file never touches the internet at all, so a big video goes as fast as your router allows. Files stream straight to disk on the receiving side, so even 50 GB does not have to fit in memory, and if the Wi‑Fi drops the transfer picks up from the same byte.</p>
      <h2>Is it safe?</h2>
      <p>Every transfer is encrypted end to end (AES‑256‑GCM, on top of WebRTC’s own encryption). The signaling server only introduces the two devices; it never sees a file name, a size or a byte. Both screens show the same four emojis, so you can check that nobody is in the middle. See <a href="/peer-to-peer-file-transfer">how peer‑to‑peer transfer works</a>.</p>
      <div class="note">${LIMIT}</div>`,
    steps: [['Open Narad', `Open ${APP_LABEL} on both devices.`], ['Connect', 'Same Wi‑Fi: devices appear automatically. Elsewhere: share a 6‑digit code.'], ['Send', 'Pick the file or folder; the other device taps Accept.']],
    stepsName: 'Transfer a file online with Narad',
    faq: [
      ['Is Narad’s file transfer really free?', 'Yes. Personal use is free, with no size limit and no account. There is a paid Team plan for organisations that want bigger rooms; transfers between your own devices and with friends stay free.'],
      ['What is the maximum file size?', 'There is none. Files stream straight to disk on the receiving device, so the limit is the free space there. 10 GB and 100 GB transfers are normal.'],
      ['Do I need to install an app?', `No. It works in any modern browser at ${APP_LABEL}. You can install it as an app for a home‑screen icon and the Android Share menu, but you do not have to.`],
      ['Can I transfer a whole folder?', 'Yes. Drag a folder in (or use the folder button) and its structure is kept on the other side.'],
      ['Does the other person need Narad too?', 'They only need a browser. With a code they open the receive page, type six digits and accept.'],
      ['What happens if the connection drops?', 'The transfer pauses and continues from the same byte when the devices reconnect, for up to 10 minutes.'],
    ],
    rel: [['/send-large-files', 'Send large files free', 'no size limit, resumes on drop'], ['/transfer-files-phone-to-pc', 'Phone to PC without a cable', 'Android and iPhone to Windows'], ['/wetransfer-alternative', 'WeTransfer alternative', 'no upload, no cap']],
  }),

  guide({
    path: '/transfer-files-phone-to-pc',
    crumb: 'Phone to PC',
    title: 'Transfer Files from Phone to PC Without a Cable (Free) | Narad',
    description: 'Move photos, videos and files from your Android or iPhone to a Windows PC or laptop without a cable or app. Free, wireless, full quality, encrypted.',
    llmTitle: 'Transfer files from phone to PC with Narad',
    h1: 'Transfer files from your phone to your PC, without a cable',
    lede: 'To move files from a phone to a PC wirelessly, open Narad in the browser on both, and send. On the same Wi‑Fi the phone and the PC find each other automatically; photos and videos arrive at full quality, and nothing is uploaded anywhere.',
    body: `
      <h2>Android to Windows PC</h2>
      <ol>
        <li>On the PC, open ${appLink} in Chrome, Edge or Firefox.</li>
        <li>On the Android phone, open the same address in Chrome. Both are on the same Wi‑Fi, so each shows the other within a few seconds.</li>
        <li>On the phone, tap the PC’s card and choose photos, videos or any file. Or, once Narad is <a href="/install">installed</a>, share straight from Gallery: <strong>Share → Narad</strong>.</li>
        <li>Accept on the PC. Files land in your Downloads folder (or a folder you pick).</li>
      </ol>
      <h2>iPhone to Windows PC</h2>
      <ol>
        <li>Open ${appLink} on the PC and in Safari on the iPhone.</li>
        <li>Tap the PC on the iPhone, tap the paperclip and pick photos or files.</li>
        <li>Accept on the PC. Videos come across as the original file, not a compressed copy.</li>
      </ol>
      <p>Not on the same Wi‑Fi (say, the phone is on mobile data)? Use <strong>Share with code</strong> on the phone and type the 6 digits on the PC.</p>
      <h2>PC to phone works the same way</h2>
      <p>Drag a file onto the phone’s card on the PC screen, or onto the page. The phone asks to accept and saves it. Text and links can go across as well: see <a href="/send-text-to-phone">send text to your phone</a>.</p>
      <h2>Make it one tap next time</h2>
      <ul>
        <li><strong>Pair them once</strong> (Pair device → enter the code). Your phone and PC then see each other on any network, home Wi‑Fi or not.</li>
        <li><strong>Install Narad</strong> on the phone for an icon and a place in the Share menu, and pin it to the taskbar on the PC. <a href="/install">Setup guide</a>.</li>
        <li>Turn on <strong>clipboard sync</strong> between the two to <a href="/copy-paste-between-devices">copy on one and paste on the other</a>.</li>
      </ul>
      <div class="note">Why not a cable? A cable needs the right connector, a driver on Windows for iPhones, and someone to find it. Narad needs a browser.</div>`,
    steps: [['Open Narad on both', `Open ${APP_LABEL} on the phone and the PC.`], ['Tap the PC on the phone', 'On the same Wi‑Fi it appears automatically; otherwise use a 6‑digit code.'], ['Send and accept', 'Pick photos or files on the phone; accept on the PC.']],
    stepsName: 'Transfer files from a phone to a PC wirelessly',
    faq: [
      ['How do I transfer files from phone to PC without USB?', `Open ${APP_LABEL} on both, tap the PC on your phone and pick the files. On the same Wi‑Fi they find each other automatically; otherwise use a 6‑digit code.`],
      ['Does it reduce photo or video quality?', 'No. Narad sends the original file, byte for byte. Nothing is re‑encoded or compressed.'],
      ['Do I need an app on the PC?', 'No, the browser is enough. You can install Narad as an app on Windows for a taskbar icon if you like.'],
      ['Can I send hundreds of photos at once?', 'Yes. Select them all, or send a whole folder from the PC. The progress for each file shows on both screens.'],
      ['Does this work on a Mac too?', 'Yes. Mac, Windows, Linux and Chromebook all work the same way in the browser.'],
    ],
    rel: [['/android-to-iphone', 'Android ↔ iPhone', 'cross‑platform, full quality'], ['/file-transfer', 'Online file transfer', 'any device to any device'], ['/install', 'Install the app', 'Share menu on Android']],
  }),

  guide({
    path: '/android-to-iphone',
    crumb: 'Android ↔ iPhone',
    title: 'Share Files Between Android and iPhone, Free and Wireless | Narad',
    description: 'Send photos, videos and files from Android to iPhone (and iPhone to Android) at full quality, wirelessly, in the browser. Free, no app, encrypted.',
    llmTitle: 'Share files between Android and iPhone with Narad',
    h1: 'Share files between Android and iPhone',
    lede: 'Android and iPhone don’t share files with each other on their own: AirDrop only talks to Apple devices and Quick Share mostly to Android. Narad works in the browser on both, so you can send photos, videos and files either way, at full quality, without installing anything.',
    body: `
      <h2>Android to iPhone</h2>
      <ol>
        <li>Open ${appLink} in Chrome on the Android phone and in Safari on the iPhone.</li>
        <li>On the same Wi‑Fi, each phone shows the other. On different networks, tap <strong>Share with code</strong> on Android and type the 6 digits on the iPhone.</li>
        <li>Pick the photos, videos or files and send. On the iPhone, tap <strong>Accept</strong>, then save to Photos or Files.</li>
      </ol>
      <h2>iPhone to Android</h2>
      <ol>
        <li>Open Narad on both phones as above.</li>
        <li>On the iPhone, tap the Android phone, then the paperclip, and pick photos or files.</li>
        <li>Accept on Android; files go to Downloads.</li>
      </ol>
      <h2>Why not WhatsApp or email?</h2>
      ${table(['Messaging apps', 'Email'], [
        ['Original quality', yes('Yes, the exact file'), no('Often compressed'), yes()],
        ['Size limit', yes('None'), no('About 2 GB'), no('About 25 MB')],
        ['Copy kept elsewhere', yes('No'), no('In the chat and backups'), no('In both mailboxes')],
        ['Account needed', yes('No'), no('Yes'), no('Yes')],
      ])}
      <h2>Tips</h2>
      <ul>
        <li>Big video from an iPhone? Keep Narad open on screen until it finishes: iOS pauses apps in the background. If it does pause, Narad continues from the same byte when you come back.</li>
        <li>Doing this often? Pair the two phones once and they find each other anywhere, no codes.</li>
        <li>On Android, <a href="/install">install Narad</a> to send straight from the Gallery’s Share button.</li>
      </ul>`,
    steps: [['Open Narad on both phones', `Open ${APP_LABEL} in Chrome on Android and Safari on iPhone.`], ['Connect', 'Same Wi‑Fi: tap the other phone. Otherwise share a 6‑digit code.'], ['Send', 'Pick photos or files; accept on the other phone.']],
    stepsName: 'Share files between Android and iPhone',
    faq: [
      ['Can I AirDrop from Android to iPhone?', 'Not with AirDrop itself, which only works between Apple devices. Narad does the same job between Android and iPhone in the browser.'],
      ['Do both phones need the same Wi‑Fi?', 'No. On the same Wi‑Fi they find each other automatically; anywhere else, a 6‑digit code connects them over the internet.'],
      ['Will my photos lose quality?', 'No. Narad sends the original files, not compressed copies.'],
      ['Is there an app to install?', 'No. Safari on iPhone and Chrome on Android are enough. Installing it as an app is optional.'],
      ['Can I send live photos and long videos?', 'Yes. Narad sends whatever file you pick, at any size.'],
    ],
    rel: [['/airdrop-alternative', 'AirDrop for Windows and Android', 'every device, one tool'], ['/transfer-files-phone-to-pc', 'Phone to PC', 'no cable'], ['/send-large-files', 'Send large files', 'no size limit']],
  }),

  guide({
    path: '/wetransfer-alternative',
    crumb: 'WeTransfer alternative',
    title: 'WeTransfer Alternative: Free, No Size Limit, No Upload | Narad',
    description: 'A free WeTransfer alternative with no size limit and no upload: files go straight to the other person’s device, encrypted. No account, nothing stored.',
    llmTitle: 'Narad as a WeTransfer alternative',
    h1: 'A WeTransfer alternative with no size limit and no upload',
    lede: 'Narad sends files directly from your device to the other person’s, instead of uploading them to a server first. That means no size limit, no monthly cap, no waiting for an upload, and no copy of your files sitting on someone else’s server until a link expires.',
    body: `
      <h2>Narad and WeTransfer, side by side</h2>
      ${table(['WeTransfer (free)'], [
        ['Size limit', yes('None'), no('3 GB a month on the free plan')],
        ['How it moves', yes('Device to device, once'), no('Upload to a server, then download')],
        ['Stored on a server', yes('Never'), no('Until the link expires')],
        ['Recipient can download later, while you are offline', no('No, both must be online'), yes('Yes, until it expires')],
        ['Account', yes('None'), no('Depends on plan')],
        ['End‑to‑end encrypted', yes(), no()],
        ['Resumes after a drop', yes(), no()],
      ])}
      <h2>When Narad is the better choice</h2>
      <ul>
        <li><strong>Big files.</strong> A 40 GB shoot does not have to fit in a quota, and it does not upload first.</li>
        <li><strong>Private files.</strong> Contracts, ID scans, medical reports: nothing is stored anywhere but the two devices.</li>
        <li><strong>Right now.</strong> The other person is on a call with you, at the next desk, or on the same Wi‑Fi.</li>
      </ul>
      <h2>When an upload service is better</h2>
      <p>If the recipient will only download tomorrow, while your computer is off, you need a service that keeps a copy. Narad deliberately keeps none, so both devices have to be online at the same time. For everything else, a direct transfer is faster and more private.</p>
      <h2>How to send with Narad instead</h2>
      <ol>
        <li>Open ${appLink} and tap <strong>Share with code</strong>.</li>
        <li>Add the files (or a folder) and get a 6‑digit code and a link.</li>
        <li>Send the code or link. They open it, tap Accept, and the files stream straight to their disk.</li>
      </ol>`,
    steps: [['Share with code', `Open ${APP_LABEL}, tap Share with code, add files.`], ['Send the code', 'Share the 6 digits or the link with the recipient.'], ['They accept', 'Files stream directly to their device.']],
    stepsName: 'Send files with Narad instead of an upload service',
    faq: [
      ['Is Narad a free WeTransfer alternative?', 'Yes. It is free for personal use, with no size limit and no account.'],
      ['Why is there no size limit?', 'Because nothing is stored on a server. The file goes straight to the receiving device, so the only limit is its free disk space.'],
      ['Can the recipient download it later?', 'No. Both devices must be online at the same time. That is the trade for never keeping a copy anywhere.'],
      ['Is it faster than uploading?', 'Usually much faster: the file travels once, directly, instead of up to a server and back down.'],
      ['Can several people receive the same files?', 'Yes. Everyone who types the code while it is open gets the files over their own encrypted connection.'],
    ],
    rel: [['/send-large-files', 'Send large files free', '10 GB, 100 GB, folders'], ['/share-files-with-anyone', 'Share with anyone', 'a 6‑digit code'], ['/file-transfer', 'Online file transfer', 'how it works']],
  }),

  guide({
    path: '/peer-to-peer-file-transfer',
    crumb: 'Peer‑to‑peer transfer',
    title: 'Peer‑to‑Peer File Transfer in Your Browser, No Upload | Narad',
    description: 'How browser peer‑to‑peer file transfer works: WebRTC, end‑to‑end encryption, no server storage. Send files device to device with Narad, free.',
    llmTitle: 'How Narad’s peer-to-peer file transfer works',
    h1: 'Peer‑to‑peer file transfer, right in your browser',
    lede: 'Peer‑to‑peer (P2P) file transfer sends a file directly between two devices instead of through a storage server. Narad does it in any modern browser with WebRTC: the server only helps the two devices find each other, then the encrypted file goes straight across.',
    body: `
      <h2>What happens when you send a file</h2>
      <ol>
        <li><strong>Introduction.</strong> Both browsers connect to Narad’s small signaling server and join the same room: your Wi‑Fi network, a 6‑digit code, a paired contact or a space.</li>
        <li><strong>Handshake.</strong> They exchange connection offers through that server. This is the only thing it relays, and it never sees content.</li>
        <li><strong>Direct channel.</strong> The devices open a WebRTC data channel to each other, on your local network when they share one, or across the internet.</li>
        <li><strong>Encryption.</strong> They agree on a fresh key (P‑256 ECDH → HKDF → AES‑256‑GCM) on top of WebRTC’s DTLS. Four emojis derived from the key appear on both screens; if they match, nobody is in the middle.</li>
        <li><strong>Transfer.</strong> The file streams in chunks with back‑pressure, straight to disk, and resumes from the same byte if the connection drops.</li>
      </ol>
      <h2>What about strict networks?</h2>
      <p>Some office, college and mobile networks block direct connections. Then traffic can go through a TURN relay, which only forwards encrypted packets it cannot read. The file is still never stored.</p>
      <h2>P2P compared with cloud transfer</h2>
      ${table(['Cloud upload'], [
        ['Trips per byte', yes('One, direct'), no('Two: up, then down')],
        ['Server holds the file', yes('Never'), no('Yes, for days or more')],
        ['Who can read it in transit', yes('Only the two devices'), no('The service, in most cases')],
        ['Works offline later', no('No, both online'), yes('Yes')],
      ])}
      <h2>Why it matters</h2>
      <p>Files that never sit on a server cannot leak from one. And since there is no storage to pay for, there is no reason to cap file sizes. The full threat model is in the <a href="/security">security notes</a>.</p>`,
    faq: [
      ['Is browser P2P file transfer safe?', 'With Narad, yes: transfers are end‑to‑end encrypted with a fresh key per session, the server never sees content, and you can compare four emojis to rule out interception.'],
      ['Does peer‑to‑peer work across different networks?', 'Yes. WebRTC connects devices across the internet; when a network blocks direct connections, an encrypted relay forwards the packets.'],
      ['Does Narad store my files?', 'No. Nothing is stored on any server, ever. Files exist only on the two devices.'],
      ['Which browsers support it?', 'Current Chrome, Edge, Firefox, Safari and Samsung Internet on Android, iPhone, Windows, Mac and Linux.'],
      ['What does the server know?', 'Your IP address, a random session id, a device name and a room hash. Never file names, sizes or content.'],
    ],
    rel: [['/file-transfer', 'Online file transfer', 'step by step'], ['/what-is-narad', 'What is Narad?', 'facts in one place'], ['/snapdrop-alternative', 'Snapdrop alternative', 'across networks too']],
  }),

  guide({
    path: '/copy-paste-between-devices',
    crumb: 'Copy paste between devices',
    title: 'Copy Paste Between Phone and PC: Universal Clipboard for Any Device | Narad',
    description: 'Copy on your phone, paste on your PC (and back): a universal clipboard for Android, iPhone, Windows and Mac. Free, encrypted, no sign‑up.',
    llmTitle: 'Copy and paste between phone and computer with Narad',
    h1: 'Copy on one device, paste on another',
    lede: 'Narad gives every device a shared clipboard: pair your phone and computer once, turn on clipboard sync, and whatever you copy on one is ready to paste on the other. It works across Android, iPhone, Windows and Mac, end‑to‑end encrypted, with no account.',
    body: `
      <h2>Set it up once (two minutes)</h2>
      <ol>
        <li>Open ${appLink} on both devices.</li>
        <li>On one, tap <strong>Pair device</strong> to show a 6‑digit code; on the other, tap <strong>Pair device → Enter their code</strong>.</li>
        <li>Open the contact on each device and turn on <strong>clipboard sync</strong> (the clipboard switch). Each side opts in.</li>
        <li>Copy something. It appears on the other device, ready to paste.</li>
      </ol>
      <h2>Just once, without pairing</h2>
      <p>Tap the <strong>clipboard</strong> button next to a device to send what you have copied right now, or paste text into the message box and send. For someone else’s device, use <strong>Share with code</strong>.</p>
      <h2>Good to know</h2>
      <ul>
        <li><strong>Browsers ask first.</strong> Reading the clipboard needs your permission, and a web page can only watch it while it is open and focused. The Chrome extension can sync in the background.</li>
        <li><strong>Images too.</strong> Screenshots and copied images go across as files.</li>
        <li><strong>Private.</strong> Clips go device to device, encrypted. Nothing is stored on a server or in a history.</li>
      </ul>
      <p>More on the shared clipboard: <a href="/online-clipboard">online clipboard</a>.</p>`,
    steps: [['Pair the devices', 'Pair device on one, enter its code on the other.'], ['Turn on clipboard sync', 'On each device, switch on clipboard sync for the other.'], ['Copy and paste', 'Copy on one device; paste on the other.']],
    stepsName: 'Copy and paste between phone and computer',
    faq: [
      ['How do I copy and paste from my phone to my PC?', `Pair them once in ${APP_LABEL}, turn on clipboard sync on both, then copy on the phone and paste on the PC. For a one‑off, tap the clipboard button next to the PC.`],
      ['Does it work between iPhone and Windows?', 'Yes. Any combination of iPhone, Android, Windows, Mac and Linux works.'],
      ['Is my clipboard stored anywhere?', 'No. Clips go directly between your devices, end‑to‑end encrypted, and are not kept in any history.'],
      ['Does it sync in the background?', 'In a browser tab it syncs while Narad is open and focused, because browsers only allow clipboard reading then. The Chrome extension syncs in the background.'],
    ],
    rel: [['/online-clipboard', 'Online clipboard', 'the full guide'], ['/send-text-to-phone', 'Send text to your phone', 'links, notes, addresses'], ['/install', 'Install the app', 'one tap away']],
  }),

  guide({
    path: '/send-text-to-phone',
    crumb: 'Send text to your phone',
    title: 'Send Text or a Link from PC to Phone Instantly, Free | Narad',
    description: 'Send text, links, addresses or notes from your computer to your phone (or back) in a second. No email to yourself, no chat app. Free and encrypted.',
    llmTitle: 'Send text from computer to phone with Narad',
    h1: 'Send text or a link from your computer to your phone',
    lede: 'The fastest way to get text from a PC to a phone: open Narad on both, type or paste the text, and send it to the phone. It arrives in a second, end‑to‑end encrypted, without emailing yourself or using a chat app.',
    body: `
      <h2>How to send text to your phone</h2>
      <ol>
        <li>Open ${appLink} on the computer and the phone.</li>
        <li>On the computer, click your phone, paste or type the text in the message box, press Enter.</li>
        <li>It shows on the phone instantly. Tap <strong>Copy</strong> or open the link.</li>
      </ol>
      <p>Phone not on the same Wi‑Fi? Use <strong>Share with code</strong>: paste the text, get a code, type it on the phone.</p>
      <h2>Things people send this way</h2>
      <ul>
        <li>A long link you found on the laptop and want to read on the phone.</li>
        <li>An address to open in maps, or a phone number to call.</li>
        <li>A Wi‑Fi password for a guest’s phone.</li>
        <li>A paragraph to finish writing on the go.</li>
      </ul>
      <h2>Better than emailing yourself</h2>
      ${table(['Email to yourself', 'Chat with yourself'], [
        ['Speed', yes('About a second'), no('Sync delays'), yes('Fast')],
        ['Leaves a copy behind', yes('No'), no('In your mailbox'), no('In chat history and backups')],
        ['Works for someone else’s phone', yes('With a code'), no('Needs their email'), no('Needs their number')],
        ['Account needed', yes('No'), no('Yes'), no('Yes')],
      ])}
      <p>Doing it every day? <a href="/copy-paste-between-devices">Turn on clipboard sync</a> and skip the typing: copy on one, paste on the other.</p>`,
    steps: [['Open Narad on both', `Open ${APP_LABEL} on the computer and phone.`], ['Paste the text', 'Click your phone and paste the text into the message box.'], ['Send', 'Press Enter; it arrives on the phone instantly.']],
    stepsName: 'Send text from a computer to a phone',
    faq: [
      ['How do I send a link from my PC to my phone?', `Open ${APP_LABEL} on both, click your phone on the PC, paste the link and press Enter. It appears on the phone, ready to open.`],
      ['Can I send text to someone else’s phone?', 'Yes. Tap Share with code, paste the text and give them the 6 digits. They type them in any browser.'],
      ['Is the text stored anywhere?', 'No. It goes directly between the devices, encrypted, and is not kept on a server.'],
      ['Does it work from phone to computer too?', 'Yes, in either direction and between any devices.'],
    ],
    rel: [['/copy-paste-between-devices', 'Copy paste between devices', 'shared clipboard'], ['/online-clipboard', 'Online clipboard', 'text, links, screenshots'], ['/share-files-with-anyone', 'Share with anyone', 'a 6‑digit code']],
  }),

  guide({
    path: '/snapdrop-alternative',
    crumb: 'Snapdrop alternative',
    title: 'Snapdrop & PairDrop Alternative That Works Across Networks | Narad',
    description: 'Like Snapdrop or PairDrop, Narad shares files between devices in the browser. It also works across networks with a 6‑digit code, syncs clipboard, resumes.',
    llmTitle: 'Narad compared with Snapdrop-style tools',
    h1: 'A Snapdrop alternative that works across networks too',
    lede: 'Snapdrop‑style tools made browser file sharing easy on one Wi‑Fi: open the page on two devices and they appear on each other’s screen. Narad works the same way nearby, and adds what you need beyond one network: 6‑digit codes, paired contacts, clipboard sync, chat and transfers that resume.',
    body: `
      <h2>What stays the same</h2>
      <p>Open ${appLink} on two devices on the same Wi‑Fi and they show up for each other, with friendly names and nothing to install. Drop a file on a device and it goes across, peer to peer.</p>
      <h2>What Narad adds</h2>
      ${table(['Local‑network sharing pages'], [
        ['Same Wi‑Fi discovery', yes(), yes()],
        ['Send to someone on another network', yes('6‑digit code or link'), no('Not in the basic setup')],
        ['Your own devices, on any network', yes('Pair once, find each other anywhere'), no()],
        ['Clipboard sync between devices', yes('Opt‑in per contact'), no()],
        ['Resume after a dropped connection', yes('From the same byte'), no()],
        ['Huge files straight to disk', yes('No size limit'), no('Often limited by memory')],
        ['Emoji check against interception', yes(), no()],
        ['Install as an app, Android Share menu', yes(), no('Varies')],
      ])}
      <h2>Moving over</h2>
      <p>There is nothing to migrate: open ${appLink} on your devices instead. If you shared on one Wi‑Fi before, it works the same here. For your own phone and laptop, pair them once so they also find each other at work, on mobile data or on a hotel Wi‑Fi.</p>
      <div class="note">Snapdrop and PairDrop are open‑source projects by their own authors. Narad is a separate product and is not affiliated with them.</div>`,
    faq: [
      ['Is Narad like Snapdrop?', 'On the same Wi‑Fi it works the same way: devices appear on each other’s screen in the browser. It also connects devices on different networks with a code or pairing.'],
      ['Does Narad work if devices are on different Wi‑Fi?', 'Yes. Use a 6‑digit code for anyone, or pair your own devices once so they find each other on any network.'],
      ['Is it free?', 'Yes, free for personal use, with no account and no size limit.'],
      ['Does it store files?', 'No. Like other peer‑to‑peer tools, files go directly between devices; nothing is kept on a server.'],
    ],
    rel: [['/airdrop-alternative', 'AirDrop alternative', 'iPhone ↔ Windows ↔ Android'], ['/peer-to-peer-file-transfer', 'Peer‑to‑peer transfer', 'how it works'], ['/file-transfer', 'Online file transfer', 'any device']],
  }),

  guide({
    path: '/what-is-narad',
    crumb: 'What is Narad?',
    title: 'What Is Narad? Free Peer‑to‑Peer File Transfer and Online Clipboard',
    description: 'Narad (नारद) is a free, browser‑based app to send files of any size, text and clipboard between devices, peer to peer, encrypted, nothing stored.',
    llmTitle: 'What is Narad',
    h1: 'What is Narad?',
    lede: `Narad (नारद) is a free web app for sending files of any size, text, links, clipboard and chat directly between devices: phones, laptops and PCs, on Android, iPhone, Windows, Mac and Linux. It runs in the browser at ${APP_LABEL}, uses peer‑to‑peer WebRTC with end‑to‑end encryption, needs no account, and stores nothing on any server.`,
    body: `
      <h2>Narad in ten facts</h2>
      <ul>
        <li><strong>What it does:</strong> file transfer, online clipboard, text and link sharing, and 1:1 chat between devices.</li>
        <li><strong>How devices connect:</strong> automatically on the same Wi‑Fi; with a 6‑digit code anywhere; or as paired contacts on any network.</li>
        <li><strong>Size limit:</strong> none. Files stream straight to disk; transfers resume after a dropped connection.</li>
        <li><strong>Privacy:</strong> end‑to‑end encrypted (AES‑256‑GCM over WebRTC DTLS). Nothing is stored on a server. Four matching emojis confirm the connection.</li>
        <li><strong>Account:</strong> none needed.</li>
        <li><strong>Platforms:</strong> any modern browser on Android, iPhone, iPad, Windows, macOS, Linux and ChromeOS; installable as an app; Chrome extension.</li>
        <li><strong>Price:</strong> free for personal use. A Team plan (₹149 per user per month) and self‑hosting are available for organisations.</li>
        <li><strong>Languages:</strong> English and Hindi.</li>
        <li><strong>Limitation:</strong> both devices must be online at the same time, since no copy is kept anywhere.</li>
        <li><strong>Who makes it:</strong> ${DEVELOPER.name ? `developed by ${DEVELOPER.name}, in India.` : 'an independent team in India.'}</li>
      </ul>
      <h2>Why it is called Narad</h2>
      <p>In Indian mythology, Narad (Narada) is the sage who travels between worlds carrying messages. Narad the app carries files and messages between your devices, directly, with nothing in between: hence the line <em>“Here to there. Nothing in between.”</em></p>
      <h2>Where to start</h2>
      <ul>
        <li>Send a file now: open ${appLink}.</li>
        <li>Got a code? <a href="/receive">Receive here</a>.</li>
        <li>Install it on your phone and computer: <a href="/install">setup guide</a>.</li>
        <li>How it works under the hood: <a href="/peer-to-peer-file-transfer">peer‑to‑peer transfer</a>.</li>
      </ul>`,
    faq: [
      ['What is Narad used for?', 'Sending files of any size, text, links and clipboard between your own devices or to anyone else, directly and encrypted, from the browser.'],
      ['Is Narad free?', 'Yes, free for personal use with no account and no size limit. Organisations can choose a Team plan or self‑host.'],
      ['Is Narad safe?', 'Transfers are end‑to‑end encrypted, nothing is stored on a server, and both screens show matching emojis to confirm there is no one in the middle.'],
      ['Is there a Narad app?', `Narad runs in any browser at ${APP_LABEL} and can be installed as an app on Android, iPhone, Windows and Mac from the browser, plus a Chrome extension.`],
      ['What does Narad mean?', 'Narad is the travelling messenger‑sage of Indian mythology, who carries messages between worlds.'],
    ],
    rel: [['/file-transfer', 'Online file transfer', 'how to send'], ['/online-clipboard', 'Online clipboard', 'copy here, paste there'], ['/install', 'Download the app', 'every device']],
  }),

  guide({
    path: '/hi',
    lang: 'hi',
    crumb: 'हिंदी',
    title: 'ऑनलाइन फाइल ट्रांसफर और क्लिपबोर्ड — मुफ़्त, बिना साइन‑अप | Narad (नारद)',
    description: 'फ़ोन, लैपटॉप और PC के बीच फाइल, टेक्स्ट और क्लिपबोर्ड भेजें। मुफ़्त, कोई साइज़ लिमिट नहीं, कोई अकाउंट नहीं, end‑to‑end encrypted।',
    llmTitle: 'Narad in Hindi (ऑनलाइन फाइल ट्रांसफर)',
    h1: 'ऑनलाइन फाइल ट्रांसफर — एक डिवाइस से दूसरे पर, सीधे',
    lede: 'Narad (नारद) एक मुफ़्त वेब ऐप है जिससे आप फ़ोन, लैपटॉप और कंप्यूटर के बीच किसी भी साइज़ की फाइल, टेक्स्ट, लिंक और क्लिपबोर्ड भेज सकते हैं। फाइल सीधे एक डिवाइस से दूसरे पर जाती है, end‑to‑end encrypted, और किसी सर्वर पर कुछ store नहीं होता। न अकाउंट, न ऐप डाउनलोड।',
    actions: `${open('Narad खोलें')}<a class="btn" href="/receive">मेरे पास कोड है</a>`,
    body: `
      <h2>फाइल कैसे भेजें</h2>
      <ol>
        <li>दोनों डिवाइस पर ब्राउज़र में ${appLink} खोलें।</li>
        <li>एक ही Wi‑Fi पर हैं तो डिवाइस अपने‑आप एक‑दूसरे को दिख जाते हैं।</li>
        <li>अलग नेटवर्क पर हैं तो <strong>कोड से भेजें</strong> दबाएँ और 6 अंकों का कोड सामने वाले को बताएँ। वे <a href="/receive">${HOST}/receive</a> पर कोड डालें।</li>
        <li>फाइल या पूरा फ़ोल्डर चुनें, दूसरी तरफ़ <strong>Accept</strong> दबाएँ। बस।</li>
      </ol>
      <h2>Narad क्यों</h2>
      <ul>
        <li><strong>कोई साइज़ लिमिट नहीं।</strong> 10 GB, 100 GB, पूरे फ़ोल्डर। Wi‑Fi टूटे तो वहीं से आगे चलता है।</li>
        <li><strong>ऑनलाइन क्लिपबोर्ड।</strong> फ़ोन पर कॉपी करें, कंप्यूटर पर पेस्ट करें। <a href="/copy-paste-between-devices">कैसे</a>।</li>
        <li><strong>हर डिवाइस।</strong> Android, iPhone, Windows, Mac, Linux — Android से iPhone भी।</li>
        <li><strong>प्राइवेट।</strong> End‑to‑end encrypted, सर्वर पर कुछ नहीं रुकता, दोनों स्क्रीन पर एक जैसे चार emoji।</li>
        <li><strong>मुफ़्त।</strong> निजी इस्तेमाल के लिए पूरी तरह मुफ़्त, कोई अकाउंट नहीं।</li>
      </ul>
      <h2>ऐप की तरह इंस्टॉल करें</h2>
      <p>फ़ोन और कंप्यूटर पर Narad को ब्राउज़र से ही ऐप की तरह इंस्टॉल कर सकते हैं — Android पर हर ऐप के Share मेन्यू में Narad दिखेगा। <a href="/install">इंस्टॉल गाइड</a>।</p>
      <div class="note">ध्यान दें: भेजते समय दोनों डिवाइस ऑनलाइन होने चाहिए, क्योंकि Narad फाइल की कोई कॉपी कहीं नहीं रखता।</div>`,
    steps: [['Narad खोलें', `दोनों डिवाइस पर ${APP_LABEL} खोलें।`], ['जोड़ें', 'एक ही Wi‑Fi पर अपने‑आप; वरना 6 अंकों का कोड।'], ['भेजें', 'फाइल चुनें; दूसरी तरफ़ Accept।']],
    stepsName: 'Narad से फाइल भेजें',
    faq: [
      ['क्या Narad मुफ़्त है?', 'हाँ, निजी इस्तेमाल के लिए पूरी तरह मुफ़्त, कोई साइज़ लिमिट नहीं और कोई अकाउंट नहीं।'],
      ['फ़ोन से लैपटॉप पर फाइल कैसे भेजें?', `दोनों पर ${APP_LABEL} खोलें, फ़ोन पर लैपटॉप चुनें और फाइल भेजें। एक ही Wi‑Fi पर वे अपने‑आप दिखते हैं, वरना 6 अंकों का कोड इस्तेमाल करें।`],
      ['क्या मेरी फाइल कहीं store होती है?', 'नहीं। फाइल सीधे एक डिवाइस से दूसरे पर जाती है, end‑to‑end encrypted, किसी सर्वर पर कुछ नहीं रुकता।'],
      ['क्या iPhone और Android के बीच चलता है?', 'हाँ, किसी भी दो डिवाइस के बीच — iPhone, Android, Windows, Mac, Linux।'],
    ],
    rel: [['/file-transfer', 'Online file transfer', 'English guide'], ['/online-clipboard', 'ऑनलाइन क्लिपबोर्ड', 'copy here, paste there'], ['/install', 'ऐप इंस्टॉल करें', 'हर डिवाइस पर']],
  }),
]
