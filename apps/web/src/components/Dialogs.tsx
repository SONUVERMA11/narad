import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { Icon } from '@narad/icons'
import type { ShareMode } from '@narad/core'
import { APP_URL, SITE_HOST, useStore } from '../store'
import { t } from '../i18n'
import { QrScanner } from './Scanner'
import { RoomDialogBody } from './Header'
import { promptInstall, useInstall } from '../install'

function Modal({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fade fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-night-950/70 p-3 backdrop-blur-sm sm:p-4" role="dialog" aria-modal data-testid={testId} onClick={onClose}>
      <div className="card-float modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full min-w-0 max-w-md space-y-4 overflow-y-auto break-words p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="text-lg font-bold tracking-tight">{title}</div>
          <button className="btn-icon h-8 w-8 text-sm" onClick={onClose} aria-label="close">
            <Icon name="x" size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    void QRCode.toDataURL(text, { margin: 1, width: 192, color: { dark: '#0b0a18', light: '#ffffff' } }).then(setSrc)
  }, [text])
  return src ? (
    <img src={src} alt="QR" className="mx-auto h-40 w-40 rounded-2xl bg-white p-1.5 shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_20px_40px_-20px_rgb(45_212_191/0.5)]" />
  ) : (
    <div className="mx-auto h-40 w-40 animate-pulse rounded-2xl bg-line/10" />
  )
}

export function PairDialog() {
  const { dialog, openDialog, pairing, showPairCode, enterPairCode, setPairing, lang, myId } = useStore()
  const d = t(lang)
  const [code, setCode] = useState('')
  if (dialog !== 'pair') return null
  const close = () => openDialog(undefined)

  return (
    <Modal title={d.pair} onClose={close} testId="pair-dialog">
      {myId && (
        <div className="flex items-center justify-between rounded-xl bg-night-950/50 px-3 py-2 text-xs text-ash">
          <span>{d.myId}</span>
          <span className="font-mono text-ivory" data-testid="my-id">{myId}</span>
        </div>
      )}
      {pairing.mode === 'idle' && (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-primary py-3" onClick={showPairCode} data-testid="pair-show">
            <Icon name="qr" size={15} /> {d.pairShow}
          </button>
          <button className="btn-ghost py-3" onClick={() => setPairing({ mode: 'enter', code: '', status: 'idle' })} data-testid="pair-enter">
            {d.pairEnter}
          </button>
        </div>
      )}
      {pairing.mode === 'show' && (
        <div className="space-y-4 text-center">
          <div className="text-gradient font-mono text-5xl font-bold tracking-[0.3em]" data-testid="pair-code">
            {pairing.code}
          </div>
          <Qr text={`${APP_URL}/#pair=${pairing.code}`} />
          <p className="text-sm text-ash">{d.pairHint}</p>
          <div className="pill-warn mx-auto">{pairing.status === 'waiting' ? d.pairWaiting : d.pairing}</div>
        </div>
      )}
      {pairing.mode === 'enter' && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void enterPairCode(code)
          }}
        >
          <p className="text-sm text-ash">{d.pairEnterHint}</p>
          <input
            className="input py-3 text-center font-mono text-3xl tracking-[0.3em]"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            placeholder="000000"
            value={code}
            data-testid="pair-input"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            disabled={pairing.status === 'pairing'}
          />
          <button className="btn-primary w-full py-3" type="submit" disabled={code.length !== 6 || pairing.status === 'pairing'} data-testid="pair-submit">
            {pairing.status === 'pairing' ? d.pairing : d.pair}
          </button>
          <button type="button" className="btn-ghost w-full py-3" onClick={() => openDialog('scan')} disabled={pairing.status === 'pairing'}>
            <Icon name="qr" size={16} /> {d.scan}
          </button>
        </form>
      )}
      {pairing.mode === 'done' && (
        <div className="space-y-3 text-center" data-testid="pair-done">
          <div className="float mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent-400/15 text-accent-300 shadow-glow"><Icon name="checkCircle" size={34} /></div>
          <div className="text-lg font-bold tracking-tight">
            {d.paired} <span className="text-gradient">{pairing.contact.name}</span>
          </div>
          <button className="btn-primary w-full" onClick={close}>
            OK
          </button>
        </div>
      )}
      {pairing.mode === 'error' && (
        <div className="space-y-3 text-center" data-testid="pair-error">
          <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">
            {d.pairFailed}: {pairing.message}
          </div>
          <button className="btn-ghost w-full" onClick={() => setPairing({ mode: 'idle' })}>
            <Icon name="rotate" size={14} /> OK
          </button>
        </div>
      )}
    </Modal>
  )
}

export function SpacesDialog() {
  const { dialog, openDialog, spaces, createSpace, joinSpaceLink, leaveSpace, spaceInvite, toast, lang, selectAllIn, narad } = useStore()
  const [license, setLicense] = useState('')
  const d = t(lang)
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [qrFor, setQrFor] = useState<string>()
  if (dialog !== 'spaces') return null
  const close = () => openDialog(undefined)

  return (
    <Modal title={d.spaces} onClose={close} testId="spaces-dialog">
      <p className="text-xs leading-relaxed text-ash">{d.spaceHint}</p>
      <ul className="space-y-2">
        {spaces.map((s) => (
          <li key={s.secret} className="rounded-xl border border-neel-400/15 bg-neel-400/[0.06] p-3" data-testid="space-item">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-semibold tracking-tight text-neel-300"><Icon name="spaces" size={13} />@{s.name}</div>
                <div className="text-xs text-ash">
                  {s.members.length} {d.members}
                  {s.status !== 'open' ? ' · ' + d.connecting : ''}
                </div>
              </div>
              <div className="flex gap-1">
                {s.members.length > 0 && (
                  <button className="btn-icon h-8 w-8 text-sm" title={d.sendToAll} onClick={() => selectAllIn(s.members.map((m) => m.id))} data-testid="space-send-all">
                    <Icon name="users" size={14} />
                  </button>
                )}
                <button className="btn-icon h-8 w-8 text-sm" title={d.copyLink} onClick={() => navigator.clipboard.writeText(spaceInvite(s)).then(() => toast(d.linkCopied, 'success'))}>
                  <Icon name="copy" size={14} />
                </button>
                <button className="btn-icon h-8 w-8 text-sm" title="QR" onClick={() => setQrFor(qrFor === s.secret ? undefined : s.secret)}>
                  <Icon name="qr" size={14} />
                </button>
                <button className="btn-icon h-8 w-8 text-sm text-rose-300" title={d.spaceLeave} onClick={() => void leaveSpace(s.secret)}>
                  <Icon name="logout" size={14} />
                </button>
              </div>
            </div>
            {qrFor === s.secret && (
              <div className="mt-3">
                <Qr text={spaceInvite(s)} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void createSpace(name)
          setName('')
        }}
      >
        <input className="input" placeholder={d.spaceName} value={name} onChange={(e) => setName(e.target.value)} data-testid="space-name" />
        <button className="btn-primary shrink-0" type="submit" disabled={!name.trim()} data-testid="space-create">
          <Icon name="plus" size={14} /> {d.spaceCreate}
        </button>
      </form>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void joinSpaceLink(link)
          setLink('')
        }}
      >
        <input className="input" placeholder={d.spaceLinkPlaceholder} value={link} onChange={(e) => setLink(e.target.value)} data-testid="space-link" />
        <button className="btn-ghost shrink-0" type="submit" disabled={!link.trim()} data-testid="space-join">
          {d.spaceJoin}
        </button>
      </form>
      <div className="border-t border-line/[0.06] pt-3">
        <div className="eyebrow mb-2">Team</div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void narad?.setLicense(license.trim() || undefined).then(() => toast(license.trim() ? 'Team license saved · reconnects apply it' : 'License removed', 'success'))
            setLicense('')
          }}
        >
          <input className="input font-mono text-xs" placeholder="Team license (paste token)" value={license} onChange={(e) => setLicense(e.target.value)} />
          <button className="btn-ghost shrink-0" type="submit">
            Save
          </button>
        </form>
      </div>
    </Modal>
  )
}

export function ShareDialog() {
  const { dialog, openDialog, lang, share, startShare, stopShare, shareLink, toast, tray, stage, unstage, setTrayText, clearTray, transfers } = useStore()
  const d = t(lang)
  const fileInput = useRef<HTMLInputElement>(null)
  const dirInput = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<ShareMode>('download')
  const [allowDownload, setAllowDownload] = useState(false)
  if (dialog !== 'share') return null
  const modes: { id: ShareMode; label: string; hint: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
    { id: 'download', label: d.modeDownload, hint: d.modeDownloadHint, icon: 'download' },
    { id: 'live', label: d.modeLive, hint: d.modeLiveHint, icon: 'globe' },
    { id: 'once', label: d.modeOnce, hint: d.modeOnceHint, icon: 'flame' },
  ]
  /** Peers who opened a view-once item of the current share. */
  const seenBy = new Set(Object.values(transfers).filter((x) => x.direction === 'send' && x.opts && (x.viewed?.length ?? 0) > 0).map((x) => x.peerId))
  const close = () => openDialog(undefined)
  const addFiles = (list: FileList | null, withPaths = false) => {
    if (!list) return
    const picked = Array.from(list)
    stage(picked, picked.map((file) => (withPaths ? (file as File & { webkitRelativePath?: string }).webkitRelativePath || undefined : undefined)))
  }
  const empty = tray.files.length === 0 && !tray.text.trim()
  const link = share ? shareLink(share.code) : ''
  const live = share && share.status === 'open'

  return (
    <Modal title={d.shareTitle} onClose={close} testId="share-dialog">
      {!live ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            // An empty tray is fine: the code then just connects the two devices and either side can send.
            startShare({ files: tray.files, paths: tray.paths, text: tray.text, opts: mode === 'download' ? undefined : { mode, allowDownload: mode === 'live' && allowDownload } })
            clearTray()
          }}
        >
          <p className="text-sm text-ash">{d.shareHint.replace('narad.sh', SITE_HOST)}</p>
          <textarea className="input min-h-20 resize-none" placeholder={d.shareText} value={tray.text} onChange={(e) => setTrayText(e.target.value)} data-testid="share-text" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => fileInput.current?.click()}>
              <Icon name="paperclip" size={14} /> {d.shareFiles}
            </button>
            <button type="button" className="btn-ghost" onClick={() => dirInput.current?.click()}>
              <Icon name="folder" size={14} /> {d.shareFolder}
            </button>
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} data-testid="share-files" />
            <input ref={dirInput} type="file" hidden {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => addFiles(e.target.files, true)} />
          </div>
          {tray.files.length > 0 && (
            <ul className="max-h-28 space-y-1 overflow-y-auto text-xs text-ash" data-testid="share-list">
              {tray.files.map((f, i) => (
                <li key={i} className="flex items-center gap-2 truncate">
                  <Icon name="file" size={12} /> <span className="truncate text-ivory">{tray.paths[i] ?? f.name}</span>
                  <button type="button" className="ml-auto opacity-60 hover:opacity-100" onClick={() => unstage(i)} aria-label="remove"><Icon name="x" size={12} /></button>
                </li>
              ))}
            </ul>
          )}
          {empty && <p className="text-xs text-ash-dim">{d.shareEmptyHint}</p>}
          <fieldset className="space-y-2" data-testid="share-mode">
            <legend className="eyebrow mb-1">{d.modeLabel}</legend>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.id}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition ${mode === m.id ? 'border-accent-400 bg-accent-400/15 text-ivory' : 'border-line/10 text-ash hover:text-ivory'}`}
                  onClick={() => setMode(m.id)}
                  data-testid={`share-mode-${m.id}`}
                >
                  <Icon name={m.icon} size={16} /> {m.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-ash">{modes.find((m) => m.id === mode)!.hint}</p>
            {mode === 'live' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ash">
                <input type="checkbox" className="accent-accent-400" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} data-testid="share-allow-download" />
                {d.allowDownload}
              </label>
            )}
            {mode !== 'download' && <p className="text-[11px] text-ash-dim">{d.liveNote}</p>}
          </fieldset>
          <button className="btn-primary w-full py-3" type="submit" data-testid="share-start">
            <Icon name="sparkles" size={15} /> {d.shareStart}
          </button>
        </form>
      ) : (
        <div className="space-y-4 text-center">
          <div className="text-xs text-ash">{d.shareCodeHint.replace('narad.sh', SITE_HOST)}</div>
          <div className="text-gradient font-mono text-5xl font-bold tracking-[0.3em]" data-testid="share-code">{share.code}</div>
          <Qr text={link} />
          <div className="flex items-center justify-center gap-2 text-xs">
            <span className="truncate font-mono text-ash" data-testid="share-link">{link}</span>
            <button className="btn-icon h-7 w-7" title={d.copyLink} onClick={() => navigator.clipboard.writeText(link).then(() => toast(d.linkCopied, 'success'))}><Icon name="copy" size={12} /></button>
          </div>
          <div className="rounded-xl bg-night-950/50 p-3 text-left text-xs">
            <div className="truncate text-ash">{share.summary}</div>
            {share.sent.length === 0 ? (
              <div className="pill-warn mt-2">{d.shareWaiting}</div>
            ) : (
              <ul className="mt-2 space-y-1" data-testid="share-sent">
                {share.sent.map((s) => (
                  <li key={s.peerId} className="flex items-center gap-2 text-ivory">
                    <Icon name="checkCircle" size={13} className="text-accent-300" /> {d.shareSentTo} {s.name}
                    {seenBy.has(s.peerId) && <span className="pill-dim ml-auto px-1.5 py-0.5 text-[10px]" data-testid="share-seen">{d.seen}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {share.opts && (
            <div className="pill-neel mx-auto" data-testid="share-live-badge">
              <Icon name={share.opts.mode === 'live' ? 'globe' : 'flame'} size={12} /> {share.opts.mode === 'live' ? d.liveSharing : d.modeOnceHint}
            </div>
          )}
          <button className="btn-ghost w-full" onClick={stopShare} data-testid="share-stop">{d.shareStop}</button>
        </div>
      )}
      {share && share.status !== 'open' && (
        <div className="text-center text-xs text-ash">{share.status === 'expired' ? d.shareExpired : d.shareStopped}</div>
      )}
    </Modal>
  )
}

export function ReceiveDialog() {
  const { dialog, openDialog, lang, receive, joinShare } = useStore()
  const d = t(lang)
  const [code, setCode] = useState('')
  if (dialog !== 'receive') return null
  const close = () => openDialog(undefined)
  const busy = receive?.status === 'joining'
  return (
    <Modal title={d.receiveTitle} onClose={close} testId="receive-dialog">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 6) void joinShare(code)
        }}
      >
        <p className="text-sm text-ash">{d.receiveHint}</p>
        <input
          className="input text-center font-mono text-3xl tracking-[0.4em]"
          inputMode="numeric"
          autoFocus
          maxLength={6}
          placeholder="••••••"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          data-testid="receive-input"
        />
        <button className="btn-primary w-full py-3" type="submit" disabled={code.length !== 6 || busy} data-testid="receive-join">
          {busy ? d.receiveJoining : d.receiveJoin}
        </button>
        <button type="button" className="btn-ghost w-full py-3" onClick={() => openDialog('scan')} data-testid="receive-scan">
          <Icon name="qr" size={16} /> {d.scan}
        </button>
        {receive?.status === 'error' && <div className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-2 text-xs text-rose-200" data-testid="receive-error">{d.receiveFailed}</div>}
      </form>
    </Modal>
  )
}

export function RoomDialog() {
  const { dialog, openDialog, lang } = useStore()
  const d = t(lang)
  if (dialog !== 'room') return null
  const close = () => openDialog(undefined)
  return (
    <Modal title={d.roomTitle} onClose={close} testId="room-dialog">
      <RoomDialogBody onDone={close} />
    </Modal>
  )
}

/** Camera → QR → whatever the code means (receive a share, pair, join a space or room). */
export function ScanDialog() {
  const { dialog, openDialog, lang, applyScan, toast } = useStore()
  const d = t(lang)
  const [problem, setProblem] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const onResult = useCallback(
    (text: string) => {
      void applyScan(text).then((ok) => {
        if (ok) return
        toast(d.scanNotNarad, 'error')
        setAttempt((n) => n + 1) // scan again
      })
    },
    [applyScan, toast, d.scanNotNarad],
  )
  const onError = useCallback((kind: 'camera' | 'unsupported') => setProblem(kind === 'camera' ? d.scanNoCamera : d.scanUnsupported), [d.scanNoCamera, d.scanUnsupported])
  if (dialog !== 'scan') return null
  const close = () => {
    setProblem(undefined)
    openDialog(undefined)
  }
  return (
    <Modal title={d.scanTitle} onClose={close} testId="scan-dialog">
      {problem ? (
        <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm text-amber-200" data-testid="scan-problem">{problem}</div>
      ) : (
        <>
          <QrScanner key={attempt} onResult={onResult} onError={onError} />
          <p className="text-center text-sm text-ash">{d.scanHint}</p>
        </>
      )}
      <button className="btn-ghost w-full" onClick={() => openDialog('receive')}>
        <Icon name="download" size={15} /> {d.enterCode}
      </button>
    </Modal>
  )
}

/** Saved contacts with live status. Online ones open the chat; offline ones can be nudged or removed. */
export function ContactsDialog() {
  const { dialog, openDialog, lang, contacts, select, nudge, removeContact, push } = useStore()
  const d = t(lang)
  if (dialog !== 'contacts') return null
  const close = () => openDialog(undefined)
  const list = [...contacts].sort((a, b) => Number(b.online.length > 0) - Number(a.online.length > 0) || a.name.localeCompare(b.name))
  const onlineCount = contacts.filter((c) => c.online.length > 0).length
  const date = (ts: number) => new Date(ts).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  return (
    <Modal title={d.contacts} onClose={close} testId="contacts-dialog">
      {list.length === 0 ? (
        <div className="space-y-4 text-center" data-testid="contacts-empty">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-line/[0.06] text-ash">
            <Icon name="users" size={26} />
          </div>
          <div className="font-semibold">{d.contactsEmpty}</div>
          <p className="text-sm text-ash">{d.contactsEmptyHint}</p>
          <button className="btn-primary w-full" onClick={() => openDialog('pair')}>
            <Icon name="pair" size={15} /> {d.pair}
          </button>
        </div>
      ) : (
        <>
          <div className="text-xs text-ash" data-testid="contacts-summary">{d.contactsOnline(onlineCount, list.length)}</div>
          <ul className="-mx-1 space-y-1.5">
            {list.map((c) => {
              const on = c.online.length > 0
              return (
                <li key={c.deviceId} className="flex items-center gap-3 rounded-2xl border border-line/[0.08] bg-line/[0.03] p-2.5" data-testid="contact-row" data-online={on ? '1' : '0'}>
                  <div className={`avatar relative h-11 w-11 shrink-0 text-2xl ${on ? '' : 'grayscale'}`}>
                    {c.emoji}
                    <span className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-night-900 ${on ? 'bg-emerald-400' : 'bg-ash-dim'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{c.name}</div>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className={on ? 'font-semibold text-emerald-300' : 'text-ash-dim'} data-testid="contact-status">{on ? d.online : d.offline}</span>
                      <span className="truncate text-ash-dim">· {d.contactSince(date(c.addedAt))}</span>
                    </div>
                  </div>
                  {on ? (
                    <button
                      className="btn-primary shrink-0 !px-3 !py-1.5 text-xs"
                      onClick={() => {
                        select(c.online[0]!)
                        close()
                      }}
                      data-testid="contact-message"
                    >
                      <Icon name="send" size={13} /> {d.contactMessage}
                    </button>
                  ) : (
                    (push === 'off' || push === 'on') && (
                      <button className="btn-ghost shrink-0 !px-3 !py-1.5 text-xs" onClick={() => void nudge(c.deviceId)} title={d.nudge}>
                        <Icon name="bell" size={13} /> {d.nudge}
                      </button>
                    )
                  )}
                  <button
                    className="btn-icon h-8 w-8 shrink-0 text-ash-dim hover:text-rose-300"
                    title={d.removeContact}
                    aria-label={d.removeContact}
                    onClick={() => {
                      if (confirm(d.contactRemoveConfirm(c.name))) void removeContact(c.deviceId)
                    }}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Modal>
  )
}

/**
 * "Install Narad as an app". Where the browser offers installation (Chrome / Edge on Android, Windows, Mac)
 * the button opens its own dialog; elsewhere (iPhone, Safari, Firefox) the steps for that device are shown.
 * Opened from the header, and by the website's Download button (/app/#install).
 */
export function InstallDialog() {
  const { dialog, openDialog, lang, toast } = useStore()
  const { platform, installed, canPrompt } = useInstall()
  const d = t(lang)
  if (dialog !== 'install') return null
  const close = () => openDialog(undefined)
  const install = async () => {
    const outcome = await promptInstall()
    if (outcome === 'accepted') {
      toast(d.installDone, 'success')
      close()
    }
  }
  return (
    <Modal title={d.installTitle} onClose={close} testId="install-dialog">
      {installed ? (
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-300" data-testid="install-done">
          <Icon name="checkCircle" size={16} /> {d.installedAlready}
        </p>
      ) : (
        <>
          <p className="text-sm text-ash">{d.installWhy}</p>
          {canPrompt ? (
            <button className="btn-primary w-full" onClick={() => void install()} data-testid="install-now">
              <Icon name="download" size={16} /> {d.installNow}
            </button>
          ) : (
            <ol className="list-decimal space-y-1.5 pl-5 text-sm" data-testid="install-steps" data-platform={platform}>
              {d.installSteps[platform].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
        </>
      )}
      {platform !== 'ios' && (
        <p className="rounded-xl border border-line/[0.08] bg-line/[0.03] p-3 text-xs text-ash">{platform === 'android' ? d.installTipAndroid : d.installTipDesktop}</p>
      )}
      <a className="block text-center text-xs font-semibold text-accent-300 hover:underline" href="/install" target="_blank" rel="noopener">
        {d.installGuide} →
      </a>
    </Modal>
  )
}