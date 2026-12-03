import { useState } from 'react'
import { randomRoomCode } from '@narad/core'
import { Icon } from '@narad/icons'
import { APP_URL, ICON_URL, useStore } from '../store'
import { t } from '../i18n'
import { useInstall } from '../install'

export function Header() {
  const { me, myId, lang, setLang, theme, setTheme, networkTag, rooms, leaveRoom, rename, toast, peers, spaces, contacts, openDialog, sabhaEnabled, push, togglePush } = useStore()
  const d = t(lang)
  const install = useInstall()
  const codeRooms = Object.keys(rooms).filter((k) => !['sabha'].includes(k) && !k.startsWith('p-') && !k.startsWith('s-') && !k.startsWith('pair-') && !k.startsWith('share-'))
  const sabha = rooms.sabha
  const inviteLink = (c: string) => `${APP_URL}/?room=${encodeURIComponent(c)}`

  const rename_ = () => {
    if (!me) return
    const n = prompt(d.namePrompt, me.name)
    if (n && n.trim() && n !== me.name) void rename(n)
  }
  const nearby = peers.filter((p) => p.via.sabha).length
  const contactsOnline = contacts.filter((c) => c.online.length > 0).length
  // On a phone the five actions are a row of labelled tiles under the title bar; from `sm` up they sit inline.
  const tile = 'relative min-w-0 flex-col gap-1 !rounded-2xl !px-0.5 !py-2 h-[60px] text-[10.5px] leading-tight sm:h-auto sm:flex-row sm:gap-2 sm:!rounded-xl sm:!px-4 sm:!py-2 sm:text-sm'

  return (
    <header className="glass sticky top-0 z-20">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img src={ICON_URL} alt="" className="relative h-10 w-10 shrink-0 rounded-2xl shadow-[0_0_0_1px_rgb(255_255_255/0.08)]" />
          <div className="min-w-0">
            <div className="text-gradient text-xl font-extrabold leading-tight tracking-tight">Narad</div>
            <div className="hidden text-[11px] font-medium tracking-wide text-ash sm:block">{d.tagline}</div>
            {me && (
              <button className="block max-w-[46vw] truncate text-left text-xs text-ash sm:hidden" onClick={rename_} title={d.rename}>
                {d.youAre} <span className="font-semibold text-ivory">{me.name}</span>
              </button>
            )}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2 sm:order-3 sm:ml-0">
          {sabhaEnabled ? (
            <span className={sabha === 'open' ? 'pill-ok' : 'pill-warn'} title={networkTag ? `${d.sabha} · ${d.networkTag} ${networkTag}` : d.sabha} data-testid="nearby-pill">
              <span className={`relative flex h-2 w-2 ${sabha === 'open' ? 'pulse-ring' : ''}`}>
                <span className={`h-2 w-2 rounded-full ${sabha === 'open' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              </span>
              <Icon name="wifi" size={12} />
              <span className="sm:hidden">{sabha === 'open' ? nearby : '…'}</span>
              <span className="hidden sm:inline">{sabha === 'open' ? d.devicesOnline(nearby) : d.reconnecting}</span>
            </span>
          ) : (
            <span className="pill-dim" title={d.sabhaOff}>
              <Icon name="ban" size={12} /> <span className="hidden sm:inline">{d.sabha}</span>
            </span>
          )}
          {(push === 'off' || push === 'on') && (
            <button className={`btn-icon ${push === 'on' ? 'text-accent-300 shadow-glow' : 'text-ash'}`} onClick={() => void togglePush()} title={`${push === 'on' ? d.pushOn : d.pushOff} · ${d.pushHint}`} data-testid="push-toggle">
              <Icon name={push === 'on' ? 'bell' : 'bellOff'} />
            </button>
          )}
          {!install.installed && (
            <button className="btn-ghost !px-2.5 text-xs sm:!px-3" onClick={() => openDialog('install')} title={d.installTitle} data-testid="open-install">
              <Icon name="download" size={15} className="text-accent-300" /> <span className="hidden sm:inline">{d.installApp}</span>
            </button>
          )}
          <button className="btn-icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="theme" title={theme === 'dark' ? 'Light theme' : 'Dark theme'} data-testid="theme-toggle">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <button className="btn-icon text-xs font-bold" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} aria-label="language">
            {lang === 'en' ? 'हिं' : 'EN'}
          </button>
          {me && (
            <button className="btn-ghost hidden sm:inline-flex" title={`${d.rename} · ${myId ?? ''}`} onClick={rename_}>
              <span className="text-xs font-medium text-ash">{d.youAre}</span>
              <span className="font-semibold">{me.name}</span>
            </button>
          )}
        </div>

        <nav className="grid w-full grid-cols-6 gap-1.5 sm:order-2 sm:ml-auto sm:flex sm:w-auto sm:flex-wrap sm:items-center" aria-label="Actions">
          <button className={`btn-primary ${tile}`} onClick={() => openDialog('share')} title={d.shareTitle} data-testid="open-share">
            <Icon name="send" size={18} /> <span className="max-w-full truncate sm:hidden">{d.navShare}</span>
            <span className="hidden sm:inline">{d.share}</span>
          </button>
          <button className={`btn-ghost ${tile}`} onClick={() => openDialog('receive')} title={d.receiveTitle} data-testid="open-receive">
            <Icon name="download" size={18} className="text-sona-400" /> <span className="max-w-full truncate sm:hidden">{d.navReceive}</span>
            <span className="hidden sm:inline">{d.receive}</span>
          </button>
          <button className={`btn-ghost ${tile}`} onClick={() => openDialog('pair')} title={d.pair} data-testid="open-pair">
            <Icon name="pair" size={18} className="text-accent-300" /> <span className="max-w-full truncate sm:hidden">{d.navPair}</span>
            <span className="hidden sm:inline">{d.pair}</span>
          </button>
          <button className={`btn-ghost ${tile}`} onClick={() => openDialog('spaces')} title={d.spaces} data-testid="open-spaces">
            <Icon name="spaces" size={18} className="text-neel-300" /> <span className="max-w-full truncate sm:hidden">{d.navSpaces}</span>
            <span className="hidden sm:inline">{d.spaces}</span>
          </button>
          <button className={`btn-ghost ${tile}`} onClick={() => openDialog('contacts')} title={d.contacts} data-testid="open-contacts">
            <Icon name="users" size={18} className="text-emerald-300" /> <span className="max-w-full truncate sm:hidden">{d.navContacts}</span>
            <span className="hidden sm:inline">{d.contacts}</span>
            {contactsOnline > 0 && (
              <span className="absolute right-1 top-1 min-w-4 rounded-full bg-emerald-500 px-1 text-[10px] font-bold leading-4 text-white sm:static sm:ml-0.5" data-testid="contacts-online-count">
                {contactsOnline}
              </span>
            )}
          </button>
          <button className={`btn-ghost ${tile}`} onClick={() => openDialog('room')} title={d.joinRoom} data-testid="open-room">
            <Icon name="link" size={18} className="text-kesar-300" /> <span className="max-w-full truncate sm:hidden">{d.navRoom}</span>
            <span className="hidden sm:inline">{d.joinRoom}</span>
          </button>
        </nav>

        {(spaces.length > 0 || codeRooms.length > 0) && (
          <div className="flex w-full flex-wrap gap-2 sm:order-4">
            {spaces.map((s) => (
              <button key={s.secret} className="pill-neel transition hover:bg-neel-400/20" onClick={() => openDialog('spaces')} data-testid="space-chip">
                <Icon name="spaces" size={12} />@{s.name} · {s.members.length}
              </button>
            ))}
            {codeRooms.map((c) => (
              <span key={c} className="pill-kesar">
                <Icon name="link" size={12} />#{c}
                <button className="ml-1 opacity-70 transition hover:opacity-100" title={d.copyLink} onClick={() => navigator.clipboard.writeText(inviteLink(c)).then(() => toast(d.linkCopied, 'success'))}>
                  <Icon name="copy" size={12} />
                </button>
                <button className="opacity-70 transition hover:opacity-100" title={d.leave} onClick={() => leaveRoom(c)}>
                  <Icon name="x" size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </header>
  )
}

/** Room names travel as they are typed, cleaned the way the server accepts them: a-z, 0-9 and dashes, 3 to 40 long. */
export const cleanRoomName = (v: string) =>
  v
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 40)

/** Join or create a named room: a centred dialog. The name is the person's choice; a suggestion is one tap away. */
export function RoomDialogBody({ onDone }: { onDone: () => void }) {
  const { lang, joinRoom, toast } = useStore()
  const d = t(lang)
  const [name, setName] = useState('')
  const clean = cleanRoomName(name).replace(/^-+|-+$/g, '')
  const valid = clean.length >= 3
  const inviteLink = (c: string) => `${APP_URL}/?room=${encodeURIComponent(c)}`
  const create = () => {
    if (!valid) return
    joinRoom(clean)
    navigator.clipboard
      .writeText(inviteLink(clean))
      .then(() => toast(`${d.linkCopied}: #${clean}`, 'success'))
      .catch(() => toast(`#${clean}`, 'success'))
    onDone()
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        joinRoom(clean)
        onDone()
      }}
    >
      <p className="text-sm text-ash">{d.roomHint}</p>
      <div className="flex items-end justify-between gap-2">
        <label className="eyebrow" htmlFor="room-name">{d.roomName}</label>
        <button type="button" className="text-xs font-semibold text-accent-300 hover:underline" onClick={() => setName(randomRoomCode())} data-testid="room-suggest">
          <Icon name="sparkles" size={12} className="mr-1 inline" />
          {d.roomSuggest}
        </button>
      </div>
      <input
        id="room-name"
        className="input font-mono"
        autoFocus
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={d.roomNamePlaceholder}
        value={name}
        onChange={(e) => setName(cleanRoomName(e.target.value))}
        data-testid="room-input"
      />
      <p className={`text-xs ${name && !valid ? 'text-amber-300' : 'text-ash-dim'}`}>{name && !valid ? d.roomNameRule : d.roomCreateHint}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-primary" disabled={!valid} onClick={create} data-testid="room-create">
          <Icon name="plus" size={14} /> {d.createRoom}
        </button>
        <button type="submit" className="btn-ghost" disabled={!valid} data-testid="room-join">
          {d.joinRoom}
        </button>
      </div>
    </form>
  )
}
