import { useEffect, useState } from 'react'
import { Header } from './components/Header'
import { PeerGrid } from './components/PeerGrid'
import { PeerPanel } from './components/PeerPanel'
import { DropOverlay, IncomingModal, Toasts, TrayBar } from './components/Overlays'
import { Viewer } from './components/Viewer'
import { ContactsDialog, InstallDialog, PairDialog, ReceiveDialog, RoomDialog, ScanDialog, ShareDialog, SpacesDialog } from './components/Dialogs'
import { useStore } from './store'
import { t } from './i18n'
import { filesFromDrop } from './sinks'
import { Icon } from '@narad/icons'

const DEVELOPER = (import.meta.env.VITE_DEVELOPER_NAME as string | undefined) || 'SONU VERMA'
/**
 * Browsers embedded in other apps (WhatsApp, Instagram, Facebook, Android WebViews) often throw away site data when
 * they close: contacts and this device's identity would be gone on the next visit. Worth a warning, once per session.
 */
const IN_APP_BROWSER = /FBAN|FBAV|Instagram|Line\/|Snapchat|Twitter|; wv\)|\bwv\b|GSA\//.test(navigator.userAgent)
const DEVELOPER_URL = (import.meta.env.VITE_DEVELOPER_URL as string | undefined) || ''

export default function App() {
  const { init, selected, lang, setDragging, sendFiles, sendClipboard } = useStore()
  const d = t(lang)

  useEffect(() => {
    void init()
    if ('Notification' in window && Notification.permission === 'default') {
      const ask = () => {
        void Notification.requestPermission()
        window.removeEventListener('pointerdown', ask)
      }
      window.addEventListener('pointerdown', ask)
    }
  }, [init])

  useEffect(() => {
    let depth = 0
    const onEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      depth++
      setDragging(true)
    }
    const onLeave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (e: DragEvent) => e.preventDefault()
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      depth = 0
      setDragging(false)
      const sel = useStore.getState().selected
      if (!e.dataTransfer) return
      void filesFromDrop(e.dataTransfer).then(({ files, paths }) => {
        if (!files.length) return
        // A device is open → send to it. Otherwise keep the files in the tray until a destination is chosen.
        if (sel) void sendFiles(sel, files, paths)
        else useStore.getState().stage(files, paths)
      })
    }
    const onPaste = (e: ClipboardEvent) => {
      const st = useStore.getState()
      const sel = st.selected
      const files = Array.from(e.clipboardData?.files ?? [])
      const inField = !!(e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if (files.length) {
        e.preventDefault()
        if (sel) void sendFiles(sel, files)
        else st.stage(files)
      } else if (!sel && !inField && !st.dialog) {
        const text = e.clipboardData?.getData('text/plain')
        if (text?.trim()) {
          e.preventDefault()
          st.stage([], [], text)
        }
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
        const sel = useStore.getState().selected
        if (sel) {
          e.preventDefault()
          void sendClipboard(sel)
        }
      }
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKey)
    }
  }, [setDragging, sendFiles, sendClipboard])

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main className="flex min-h-0 flex-1 gap-4 px-4 pb-4 pt-4 sm:px-6">
        <div className={`min-h-0 flex-1 overflow-y-auto ${selected ? 'hidden lg:block' : ''}`}>
          <PeerGrid />
        </div>
        {selected && (
          <div className="min-h-0 w-full lg:w-[420px] xl:w-[480px]">
            <PeerPanel />
          </div>
        )}
      </main>
      {IN_APP_BROWSER && <StorageWarning />}
      <footer className="flex flex-wrap items-center justify-center gap-2 px-4 pb-3 text-[11px] text-ash-dim sm:px-6">
        <span className="h-px w-8 bg-gradient-to-r from-transparent to-line/10" />
        <Icon name="lock" size={11} /> {d.nothingStored}
        <span className="h-px w-8 bg-gradient-to-l from-transparent to-line/10" />
        {DEVELOPER && (
          <span className="text-ash-dim">
            · Developed by {DEVELOPER_URL ? <a className="underline underline-offset-2 hover:text-accent-300" href={DEVELOPER_URL} rel="author">{DEVELOPER}</a> : DEVELOPER}
          </span>
        )}
        <span className="text-ash-dim/80" title={d.build} data-testid="build-stamp">
          · {d.build} {__NARAD_BUILD__}
        </span>
      </footer>
      <IncomingModal />
      <PairDialog />
      <SpacesDialog />
      <ShareDialog />
      <ReceiveDialog />
      <RoomDialog />
      <ScanDialog />
      <ContactsDialog />
      <InstallDialog />
      <Viewer />
      <DropOverlay />
      <TrayBar />
      <Toasts />
    </div>
  )
}

function StorageWarning() {
  const { lang, toast } = useStore()
  const d = t(lang)
  const [gone, setGone] = useState(false)
  if (gone) return null
  return (
    <div className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100 sm:mx-6" data-testid="storage-warning">
      <span className="flex-1">{d.storageWarn}</span>
      <button className="shrink-0 rounded-lg bg-amber-300/20 px-2 py-1 font-semibold" onClick={() => navigator.clipboard.writeText(location.href).then(() => toast(d.linkCopied, 'success')).catch(() => {})}>
        {d.copyLinkShort}
      </button>
      <button className="shrink-0 px-1 text-amber-200/80" onClick={() => setGone(true)} aria-label="close">
        ×
      </button>
    </div>
  )
}
