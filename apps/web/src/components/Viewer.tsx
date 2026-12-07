import { useEffect, useMemo, useState } from 'react'
import { Icon } from '@narad/icons'
import { useStore } from '../store'
import { t } from '../i18n'
import { formatBytes } from '../format'

/**
 * The live / view-once viewer. The file is shown from memory (a blob URL that is revoked when this closes) and is
 * never offered as a download unless the sender allowed it. Saving is made awkward, not impossible: no context menu,
 * no dragging, no picture-in-picture or download controls on video, no long-press save on phones. A browser cannot
 * stop screenshots or screen recording, and the sharing screen says so.
 */
export function Viewer() {
  const { viewer, closeViewer, received, transfers, peers, lang, downloadReceived } = useStore()
  const d = t(lang)
  const file = viewer ? received[viewer.transferId]?.find((f) => f.meta.index === viewer.index) : undefined
  const transfer = viewer ? transfers[viewer.transferId] : undefined
  const url = useMemo(() => (file?.blob ? URL.createObjectURL(file.blob) : undefined), [file?.blob])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  const [text, setText] = useState<string>()
  useEffect(() => {
    setText(undefined)
    if (file?.blob && (file.meta.kind === 'text' || file.meta.type.startsWith('text/'))) void file.blob.text().then(setText)
  }, [file?.blob, file?.meta.kind, file?.meta.type])
  useEffect(() => {
    if (!viewer) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeViewer()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewer, closeViewer])

  if (!viewer || !file || !transfer?.opts || !url) return null
  const once = transfer.opts.mode === 'once'
  const from = peers.find((p) => p.info.id === transfer.peerId)?.info.name ?? ''
  const type = file.meta.type
  const isText = text !== undefined
  const guard = { onContextMenu: (e: React.SyntheticEvent) => e.preventDefault(), onDragStart: (e: React.SyntheticEvent) => e.preventDefault(), draggable: false }

  return (
    <div className="fade fixed inset-0 z-50 flex flex-col bg-night-950/95 backdrop-blur-sm" role="dialog" aria-modal data-testid="viewer" data-mode={transfer.opts.mode}>
      <div className="flex items-center gap-3 border-b border-line/[0.08] px-4 py-3">
        <span className={once ? 'pill-warn' : 'pill-neel'}>
          <Icon name={once ? 'flame' : 'globe'} size={12} /> {once ? d.badgeOnce : d.badgeLive}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{file.meta.kind === 'text' ? from : file.meta.name}</div>
          <div className="truncate text-[11px] text-ash">{once ? d.onceCloseHint : d.liveViewHint}</div>
        </div>
        {!once && transfer.opts.allowDownload && (
          <button className="btn-ghost !py-1.5 text-xs" onClick={() => downloadReceived(transfer.id, file.meta.index)} data-testid="viewer-download">
            <Icon name="download" size={14} /> <span className="hidden sm:inline">{d.download}</span>
          </button>
        )}
        <button className="btn-icon" onClick={closeViewer} aria-label="close" data-testid="viewer-close">
          <Icon name="x" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 select-none items-center justify-center overflow-auto p-4 [-webkit-touch-callout:none]" {...guard}>
        {isText ? (
          <pre className="max-h-full w-full max-w-3xl overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-line/[0.08] bg-line/[0.04] p-5 font-sans text-base leading-relaxed" data-testid="viewer-text">
            {text}
          </pre>
        ) : type.startsWith('image/') ? (
          <img src={url} alt={file.meta.name} className="pointer-events-none max-h-full max-w-full rounded-xl object-contain" {...guard} data-testid="viewer-image" />
        ) : type.startsWith('video/') ? (
          <video src={url} controls autoPlay playsInline disablePictureInPicture controlsList="nodownload noremoteplayback" className="max-h-full max-w-full rounded-xl" {...guard} />
        ) : type.startsWith('audio/') ? (
          <audio src={url} controls autoPlay controlsList="nodownload" {...guard} />
        ) : type === 'application/pdf' ? (
          // #toolbar=0 hides the built-in viewer's save and print buttons in Chromium browsers
          <iframe src={`${url}#toolbar=0&navpanes=0`} title={file.meta.name} className="h-full w-full max-w-4xl rounded-xl bg-white" />
        ) : (
          <div className="text-center text-sm text-ash" data-testid="viewer-nopreview">
            <Icon name="file" size={40} className="mx-auto mb-3 opacity-50" />
            <div className="font-semibold text-ivory">{file.meta.name}</div>
            <div className="mt-1">{formatBytes(file.meta.size)}</div>
            <div className="mt-3">{d.noPreview}</div>
            {!transfer.opts.allowDownload && <div className="mt-1 text-ash-dim">{d.noPreviewDl}</div>}
          </div>
        )}
        {/* a faint watermark: who shared it, so a screenshot carries its origin */}
        <div className="pointer-events-none absolute bottom-3 right-4 font-mono text-[11px] text-ivory/25">Narad · {from}</div>
      </div>
    </div>
  )
}
