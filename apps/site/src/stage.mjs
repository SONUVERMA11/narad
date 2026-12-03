// The hero picture: a phone sending four things to a laptop. The ribbon between them is drawn by /ribbon.js.
// Shared by the home page and the share card (scripts/make-icons.mjs), so the card always shows the real thing.
import { bi, i, ico } from './layout.mjs'

const tick = `<span class="tick">${i('check')}</span>`
/** One row on a mock screen. `land` is the point in the transfer (0 to 1) at which the row has arrived. */
const row = (kind, icon, title, sub, land) =>
  `<li class="k-${kind}"${land === undefined ? '' : ` data-land="${land}"`}>${ico(icon)}<span><b>${title}</b><small${kind === 'file' && land !== undefined ? ' data-size' : ''}>${sub}</small></span>${land === undefined ? '' : tick}${kind === 'file' && land !== undefined ? '<span class="meter"><u></u></span>' : ''}</li>`

/** `still: true` draws one finished frame instead of animating. */
export const stageHtml = ({ still = false } = {}) => `<div class="stage" data-stage${still ? ' data-still' : ''} role="img" aria-label="A phone sends a film, a note, a clipboard item and a chat message straight to a laptop, along a ribbon of four coloured strands">
  <canvas aria-hidden="true"></canvas>
  <div class="dev dev-a phone" data-dev="a" aria-hidden="true"><div class="scr">
    <div class="ui-top"><svg class="mark"><use href="#mark"/></svg>Narad<small>${bi('4 to send', '4 भेजने हैं')}</small></div>
    <ul class="ui-list">
      ${row('file', 'film', 'wedding‑film.mkv', '18.6 GB')}
      ${row('clip', 'clip', '447 109', bi('From your clipboard', 'आपके clipboard से'))}
      ${row('chat', 'chat', bi('On my way', 'निकल गया हूँ'), bi('Chat', 'चैट'))}
      ${row('text', 'text', bi('Venue address', 'Venue का पता'), bi('Text and a link', 'टेक्स्ट और link'))}
    </ul>
    <div class="ui-code"><small>${bi('Code', 'कोड')}</small><b>482 913</b></div>
  </div></div>
  <div class="dev dev-b laptop" data-dev="b" aria-hidden="true">
    <div class="chrome"><i></i><i></i><i></i><span>Narad</span></div>
    <div class="scr">
      <div class="ui-from"><span class="av">🦚</span><span><b>Shyam Mayur</b><small>Android, Chrome</small></span><span class="sas">🔑 🌙 🪁 🌊</span></div>
      <ul class="ui-list recv-list">
        ${row('file', 'film', 'wedding‑film.mkv', '18.6 / 18.6 GB', 0)}
        ${row('clip', 'clip', '447 109', bi('Now on this clipboard', 'अब इस clipboard में'), 0.12)}
        ${row('chat', 'chat', bi('On my way', 'निकल गया हूँ'), bi('Chat', 'चैट'), 0.24)}
        ${row('text', 'text', bi('Venue address', 'Venue का पता'), bi('Text and a link', 'टेक्स्ट और link'), 0.36)}
      </ul>
      <div class="ui-state"><span data-s="run">${bi('Receiving, device to device', 'आ रहा है, डिवाइस से डिवाइस')} <span data-pct>0%</span></span><span data-s="done">${i('check')}${bi('Delivered. This device confirmed every byte.', 'पहुँच गया। इस डिवाइस ने हर byte की पुष्टि की।')}</span></div>
    </div>
  </div>
</div>`
