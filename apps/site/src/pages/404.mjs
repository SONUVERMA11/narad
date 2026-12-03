import { bi, i, receiveBox, related, sideCard } from '../layout.mjs'

const body = `
<article class="article">
  <div class="wrap article-grid"><div class="article-in">
    <h1><span data-en>This page does not exist</span><span data-hi>यह page मौजूद नहीं है</span></h1>
    <p class="lede">${bi('The link may be mistyped, or the page has moved. Narad stores nothing on its servers, so nothing of yours is lost. These are the places people usually want.', 'हो सकता है link गलत टाइप हुआ हो, या page हट गया हो। Narad अपने सर्वर पर कुछ store नहीं करता, इसलिए आपका कुछ खोया नहीं। लोग आम तौर पर यहाँ जाना चाहते हैं।')}</p>
    <div class="actions"><a class="btn btn-primary" href="/">${bi('Go to the home page', 'Home page पर जाएँ')}</a><a class="btn" href="/receive">${bi('I have a code', 'मेरे पास कोड है')}</a></div>
    ${receiveBox()}
    ${related([['/share-files-with-anyone', 'Share with a code', 'anyone, anywhere'], ['/send-large-files', 'Send large files', 'no limit'], ['/online-clipboard', 'Online clipboard', 'copy here, paste there']])}
  </div>${sideCard()}</div>
</article>
`
export default { path: '/404', title: 'Page not found | Narad', description: 'That page does not exist. Go home, or enter a share code.', body, noindex: true, jsonld: [] }
