import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import css from './styles.css'
import { attachmentDescriptions, MAX_RETURN_SUMMARY, validateReturnDraft } from './return-logic.js'
import { returnById, returnForHandoff } from './ledger-client.js'

function fill(template, values) {
  let out = String(template == null ? '' : template)
  for (const key of Object.keys(values || {})) out = out.split('{' + key + '}').join(String(values[key]))
  return out
}

function errorText(error) {
  if (!error) return 'unknown error'
  return typeof error.message === 'string' ? error.message : String(error)
}

function returnDraftError(t, code) {
  if (code === 'summary_required') return t('returnSummaryRequired')
  if (code === 'summary_too_long') return t('returnSummaryTooLong')
  if (code === 'handoff_not_found') return t('returnNoHandoff')
  if (code === 'return_append_failed') return t('returnNoHandoff')
  return t('returnFailedPrefix') + code
}

function formatHandoffTime(timestamp) {
  if (!Number.isFinite(timestamp)) return ''
  try {
    return new Date(timestamp).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  } catch (error) { return '' }
}

function BackArrowIcon({ size = 15 }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M15.5 10H4.5m5-5-5 5 5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function RightArrowIcon({ size = 15 }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.5 10h11m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function CloseIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
}
function CheckIcon({ size = 12 }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m3.5 10.7 4.2 4.2 8.8-9.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function CircleIcon() {
  return <svg width="12" height="12" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="6.4" stroke="currentColor" strokeWidth="1.5" /></svg>
}
function InfoIcon() {
  return <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" strokeWidth="1.4" /><path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="10" cy="6.3" r="0.9" fill="currentColor" /></svg>
}

/**
 * Persistent source bar for a handoff recipient. It is rendered from the
 * conversation header utility seat and anchored directly below the header;
 * the data attribute reserves its flow space only while a recipient is shown.
 */
export function HandoffSourceBar({ t, handoff, sourceTitle, ledgerState, openSession, onReturn, anchorRef }) {
  const [briefOpen, setBriefOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const barRef = useRef(null)
  const returned = returnForHandoff(ledgerState, handoff.id)

  useLayoutEffect(function () {
    const anchor = anchorRef && anchorRef.current
    const header = (anchor && typeof anchor.closest === 'function' ? (anchor.closest('header[data-window-drag]') || anchor.closest('header')) : null)
      || document.querySelector('header[data-window-drag]') || document.querySelector('header')
    if (!header) return undefined
    header.setAttribute('data-dsh-tabw-sourcebar', 'true')
    function update() {
      const rect = header.getBoundingClientRect()
      const margin = Math.max(12, Math.min(30, rect.width * 0.03))
      const next = { left: Math.round(rect.left + margin), top: Math.round(rect.bottom + 8), width: Math.max(240, Math.round(rect.width - margin * 2)) }
      setPosition(function (previous) {
        if (previous && previous.left === next.left && previous.top === next.top && previous.width === next.width) return previous
        return next
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    let observer = null
    try { if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(update); observer.observe(header) } } catch (error) { observer = null }
    return function () {
      if (header.getAttribute('data-dsh-tabw-sourcebar') === 'true') header.removeAttribute('data-dsh-tabw-sourcebar')
      window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true)
      if (observer) { try { observer.disconnect() } catch (error) {} }
    }
  }, [])

  useEffect(function () {
    if (!briefOpen) return undefined
    function onPointer(event) {
      const bar = barRef.current
      if (!bar || bar.contains(event.target)) return
      setBriefOpen(false)
    }
    function onKey(event) { if (event.key === 'Escape') setBriefOpen(false) }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    return function () {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [briefOpen])

  const modeLabel = handoff.mode === 'full' ? t('returnSourceModeFull') : t('returnSourceModeLatest')
  const briefTime = formatHandoffTime(handoff.createdAt)
  const style = position ? { left: position.left + 'px', top: position.top + 'px', width: position.width + 'px' } : { left: '-9999px', top: '0px', width: '240px' }

  return createPortal(
    <div className="ahb-sourcebar" ref={barRef} style={style} role="region" aria-label={t('returnSourceFrom') + ' ' + sourceTitle}>
      <style>{css}</style>
      <span className="ahb-sourceIcon" aria-hidden="true"><BackArrowIcon size={14} /></span>
      <span className="ahb-sourceFrom">{t('returnSourceFrom')}</span>
      <button type="button" className="ahb-sourceName" title={fill(t('returnOpenSourceTitle'), { title: sourceTitle })}
        onClick={function () { openSession(handoff.sourceSessionId) }}>{sourceTitle}</button>
      <span className="ahb-sourceDot" aria-hidden="true">·</span>
      <span className="ahb-sourceMode">{modeLabel}</span>
      <button type="button" className="ahb-briefToggle" aria-expanded={briefOpen ? 'true' : 'false'} aria-controls="ahb-brief-pop"
        onClick={function () { setBriefOpen(!briefOpen) }}>
        {briefOpen ? t('returnSourceHideBrief') : t('returnSourceBrief')}<span className="ahb-briefChevron" aria-hidden="true">›</span>
      </button>
      <span className="ahb-sourceSpacer" />
      <button type="button" className="ahb-returnBtn" disabled={!!returned}
        title={returned ? t('returnReturned') + ' · ' + t('returnAlreadyReturnedHint') : t('returnOpen')}
        aria-describedby={returned ? 'ahb-returned-reason' : undefined}
        onClick={function () { if (!returned) onReturn() }}>
        <BackArrowIcon size={13} />{returned ? t('returnReturned') : t('returnOpen')}
      </button>
      {returned ? <span className="ahb-srOnly" id="ahb-returned-reason">{t('returnAlreadyReturnedHint')}</span> : null}
      {briefOpen ? (
        <div className="ahb-briefPop" id="ahb-brief-pop" role="note">
          <div className="ahb-briefTitle">{t('returnSourceBriefTitle')}</div>
          <div className="ahb-briefMeta">{fill(t('returnSourceBriefMeta'), { time: briefTime, mode: modeLabel })}</div>
          <div className="ahb-briefText">{handoff.mode === 'full' ? t('returnSourceBriefFull') : t('returnSourceBriefLatest')}</div>
          <div className="ahb-briefNote">{t('returnSourceBriefNote')}</div>
        </div>
      ) : null}
    </div>,
    document.body,
  )
}

/** Compact retry bar shown when the host ledger cannot be read for this session. */
export function HandoffSourceStatusBar({ t, anchorRef, onRetry }) {
  const [position, setPosition] = useState(null)
  const barRef = useRef(null)
  useLayoutEffect(function () {
    const anchor = anchorRef && anchorRef.current
    const header = (anchor && typeof anchor.closest === 'function' ? (anchor.closest('header[data-window-drag]') || anchor.closest('header')) : null)
      || document.querySelector('header[data-window-drag]') || document.querySelector('header')
    if (!header) return undefined
    header.setAttribute('data-dsh-tabw-sourcebar', 'true')
    function update() {
      const rect = header.getBoundingClientRect()
      const margin = Math.max(12, Math.min(30, rect.width * 0.03))
      const next = { left: Math.round(rect.left + margin), top: Math.round(rect.bottom + 8), width: Math.max(240, Math.round(rect.width - margin * 2)) }
      setPosition(function (previous) {
        if (previous && previous.left === next.left && previous.top === next.top && previous.width === next.width) return previous
        return next
      })
    }
    update()
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true)
    let observer = null
    try { if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(update); observer.observe(header) } } catch (error) { observer = null }
    return function () {
      if (header.getAttribute('data-dsh-tabw-sourcebar') === 'true') header.removeAttribute('data-dsh-tabw-sourcebar')
      window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true)
      if (observer) { try { observer.disconnect() } catch (error) {} }
    }
  }, [])
  const style = position ? { left: position.left + 'px', top: position.top + 'px', width: position.width + 'px' } : { left: '-9999px', top: '0px', width: '240px' }
  return createPortal(
    <div className="ahb-sourcebar ahb-sourcebar--status" ref={barRef} style={style} role="status">
      <style>{css}</style>
      <span className="ahb-sourceFrom">{t('returnSourceUnavailable')}</span>
      <span className="ahb-sourceSpacer" />
      <button type="button" className="ahb-btn ahb-btn--ghost ahb-btn--compact" onClick={onRetry}>{t('returnStatusRetry')}</button>
    </div>,
    document.body,
  )
}

/** Editable return dialog: confirm append-only delivery into the original session. */
export function HandoffReturnDialog({ t, handoff, fromTitle, toTitle, draftDefault, ledger, onClose, onDelivered }) {
  const [summary, setSummary] = useState(function () { return String(draftDefault || '') })
  const [attachments, setAttachments] = useState({ keyResults: true, filesAndCommits: true, fullRecord: false })
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [alreadyReturned, setAlreadyReturned] = useState(false)
  const dialogRef = useRef(null)
  const textareaRef = useRef(null)
  const overlayRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(function () {
    previousFocusRef.current = document.activeElement
    const overlay = overlayRef.current
    const inerted = []
    if (overlay && document.body && document.body.children) {
      for (const node of Array.from(document.body.children)) {
        if (node === overlay || node.hasAttribute('inert')) continue
        const previousAria = node.getAttribute('aria-hidden')
        node.setAttribute('inert', ''); node.setAttribute('aria-hidden', 'true'); inerted.push({ node: node, previousAria: previousAria })
      }
    }
    return function () {
      for (const entry of inerted) {
        entry.node.removeAttribute('inert')
        if (entry.previousAria === null) entry.node.removeAttribute('aria-hidden')
        else entry.node.setAttribute('aria-hidden', entry.previousAria)
      }
      const previous = previousFocusRef.current
      if (previous && previous.isConnected && typeof previous.focus === 'function') { try { previous.focus() } catch (error) {} }
    }
  }, [])

  useEffect(function () {
    function onKey(event) {
      if (event.key !== 'Escape' || busy) return
      event.preventDefault(); event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return function () { window.removeEventListener('keydown', onKey, true) }
  }, [busy, onClose])

  function onDialogKeyDown(event) {
    if (event.key !== 'Tab' || !dialogRef.current) return
    const focusables = Array.from(dialogRef.current.querySelectorAll('button:not([disabled]),textarea:not([disabled]),input:not([disabled]),[tabindex="0"]'))
      .filter(function (node) { return node.tabIndex !== -1 })
    if (focusables.length === 0) return
    const first = focusables[0]; const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  useEffect(function () {
    const input = textareaRef.current
    if (input && typeof input.focus === 'function') {
      input.focus()
      try { input.setSelectionRange(input.value.length, input.value.length) } catch (error) {}
    } else if (dialogRef.current) dialogRef.current.focus({ preventScroll: true })
  }, [])

  function toggle(key) {
    setFailure('')
    setAttachments(function (previous) { return { ...previous, [key]: !previous[key] } })
  }

  async function confirm() {
    if (busy) return
    const draft = validateReturnDraft({ summary: summary, attachments: attachments })
    if (!draft.ok) { setFailure(returnDraftError(t, draft.code)); return }
    setFailure(''); setBusy(true)
    try {
      const payload = await ledger.deliverReturn({
        handoffId: handoff.id, summary: draft.value.summary, attachments: draft.value.attachments,
      })
      if (payload && payload.alreadyReturned) {
        setAlreadyReturned(true); setBusy(false)
        setFailure(t('returnAlreadyDelivered') + ' ' + t('returnAlreadyReturnedHint'))
        return
      }
      onDelivered(payload)
    } catch (error) {
      setFailure(returnDraftError(t, error && error.code ? error.code : errorText(error)))
      setBusy(false)
    }
  }

  const options = [
    { key: 'keyResults', label: t('returnAttKeyResults'), hint: t('returnAttKeyResultsHint') },
    { key: 'filesAndCommits', label: t('returnAttFilesCommits'), hint: t('returnAttFilesCommitsHint') },
    { key: 'fullRecord', label: t('returnAttFullRecord'), hint: t('returnAttFullRecordHint') },
  ]

  const content = (
    <div className="ahb-returnOverlay" ref={overlayRef} onMouseDown={function (event) { if (event.target === event.currentTarget && !busy) onClose() }}>
      <style>{css}</style>
      <div className="ahb-returnDialog" role="dialog" aria-modal="true" aria-labelledby="ahb-return-title" aria-describedby="ahb-return-lead"
        tabIndex={-1} ref={dialogRef} onKeyDown={onDialogKeyDown} onMouseDown={function (event) { event.stopPropagation() }}>
        <div className="ahb-returnHead">
          <span className="ahb-returnKicker">{t('returnCardKicker')}</span>
          <button type="button" className="ahb-returnClose" aria-label={t('returnModalClose')} title={t('returnModalClose')} disabled={busy} onClick={onClose}><CloseIcon /></button>
        </div>
        <h2 className="ahb-returnTitle" id="ahb-return-title">{t('returnModalTitle')}</h2>
        <p className="ahb-returnLead" id="ahb-return-lead">{t('returnModalLead')}</p>

        <div className="ahb-recipientCard">
          <span className="ahb-avatar" aria-hidden="true">DS</span>
          <div className="ahb-recipientMain">
            <div className="ahb-recipientLabel">{t('returnRecipientLabel')}</div>
            <div className="ahb-recipientName">{toTitle}</div>
          </div>
          <span className="ahb-recipientTag">{t('returnKeepContext')}</span>
        </div>

        <div className="ahb-summaryHead">
          <label className="ahb-summaryLabel" htmlFor="ahb-return-summary">{t('returnSummaryLabel')}</label>
          <span className="ahb-summaryHint">{t('returnSummaryHint')}</span>
        </div>
        <div className="ahb-summaryBox">
          <textarea id="ahb-return-summary" ref={textareaRef} className="ahb-summaryInput" aria-label={t('returnSummaryAria')}
            placeholder={t('returnSummaryPlaceholder')} value={summary} spellCheck={false} disabled={busy || alreadyReturned}
            onChange={function (event) { setSummary(event.target.value); setFailure('') }} />
          <div className="ahb-summaryFoot">
            <span>{t('returnEditableHint')}</span>
            <span className={summary.length > MAX_RETURN_SUMMARY ? 'ahb-overLimit' : ''}>{summary.length}/{MAX_RETURN_SUMMARY}</span>
          </div>
        </div>

        <div className="ahb-attachHead">
          <span className="ahb-attachTitle">{t('returnAttachTitle')}</span>
          <span className="ahb-attachHint">{t('returnAttachHint')}</span>
        </div>
        <div className="ahb-attachRow">
          {options.map(function (option) {
            const on = attachments[option.key] === true
            return (
              <button key={option.key} type="button" role="checkbox" aria-checked={on ? 'true' : 'false'} title={option.hint}
                className={'ahb-attachChip' + (on ? ' is-on' : '')} data-attachment={option.key} disabled={busy || alreadyReturned}
                onClick={function () { toggle(option.key) }}>
                <span className="ahb-attachMark" aria-hidden="true">{on ? <CheckIcon size={12} /> : <CircleIcon />}</span>{option.label}
              </button>
            )
          })}
        </div>

        <div className="ahb-infoNote"><span className="ahb-infoIcon" aria-hidden="true"><InfoIcon /></span><span>{t('returnInfo')}</span></div>
        {failure ? <p className="ahb-error ahb-returnError" role="alert">{failure}</p> : null}

        <div className="ahb-returnFoot">
          <button type="button" className="ahb-btn ahb-btn--ghost" disabled={busy} onClick={onClose}>{t('returnCancel')}</button>
          <button type="button" className="ahb-btn ahb-btn--blue" disabled={busy || alreadyReturned || !summary.trim()} aria-busy={busy ? 'true' : 'false'} onClick={confirm}>
            {busy ? t('returnSending') : alreadyReturned ? t('returnReturned') : <React.Fragment><BackArrowIcon size={14} />{t('returnConfirm')}</React.Fragment>}
          </button>
        </div>
      </div>
    </div>
  )
  return createPortal(content, document.body)
}

/**
 * Rendered inside DSH's Chat flow for our source-attributed return message.
 * The card shows the editable summary that was delivered and the explicit
 * keep / continue decision while no agent has been started by delivery itself.
 */
export function HandoffReturnNodeView({ node, t, ledger, onKeep, onContinue }) {
  const record = node && node.data ? node.data : null
  const ledgerState = ledger ? useSyncExternalStore(ledger.subscribe, ledger.getSnapshot) : null
  const [statusOverride, setStatusOverride] = useState(null)
  const [busy, setBusy] = useState(null)
  const [failure, setFailure] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const recordId = record ? record.returnId : null

  useEffect(function () {
    if (!ledger || !record || typeof ledger.refreshSession !== 'function') { setLoadError(true); return undefined }
    let alive = true
    setLoadError(false)
    Promise.resolve().then(function () { return ledger.refreshSession(record.toSessionId) }).catch(function (error) {
      if (!alive) return
      setLoadError(true)
      console.warn('[dsh-tab-workspace] return status refresh unavailable', error)
    })
    return function () { alive = false }
  }, [ledger, recordId, refreshTick])

  const stored = record ? ((ledgerState && returnById(ledgerState, record.returnId)) || (ledgerState && returnForHandoff(ledgerState, record.handoffId))) : null
  if (!record) return null
  const loaded = !!(ledgerState && ledgerState.loadedSessions && ledgerState.loadedSessions[record.toSessionId])
  const status = statusOverride || (stored && typeof stored.status === 'string' ? stored.status : null)
  const statusUnavailable = !status && (loadError || loaded)
  const blocks = []
  let firstParagraph = true
  const lines = String(record.summary || '').split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line) continue
    const bullet = /^(?:[-*•]|\d+[.)、])\s+(.*)$/.exec(line)
    if (bullet) {
      blocks.push(<div className="ahb-returnBullet" key={index}><span className="ahb-returnCheck" aria-hidden="true"><CheckIcon size={11} /></span><span>{bullet[1]}</span></div>)
    } else {
      blocks.push(<p className={'ahb-returnPara' + (firstParagraph ? ' ahb-returnParaLead' : '')} key={index}>{line}</p>)
      firstParagraph = false
    }
  }
  const labels = attachmentDescriptions(record.attachments, t)
  const footer = labels.length > 0
    ? t('returnCardFooterPrefix') + labels.join('、') + t('returnCardFooterSuffix')
    : t('returnCardFooterNone')

  async function keep() {
    if (busy) return
    setBusy('keep'); setFailure('')
    try {
      if (typeof onKeep === 'function') await onKeep(record)
      else if (ledger) await ledger.setReturnAction(record.returnId, 'keep')
      setStatusOverride('kept')
    } catch (error) {
      setFailure(t('returnActionFailed') + errorText(error))
    } finally { setBusy(null) }
  }

  async function proceed() {
    if (busy) return
    setBusy('continue'); setFailure('')
    try {
      if (typeof onContinue === 'function') await onContinue(record)
      else throw new Error('continue handler unavailable')
      setStatusOverride('continued')
    } catch (error) {
      setFailure(t('returnActionFailed') + errorText(error))
    } finally { setBusy(null) }
  }

  return (
    <div className="ahb-returnNode" data-return-id={record.returnId} data-return-status={status || 'unknown'}>
      <style>{css}</style>
      <div className="ahb-returnCard" role="group" aria-label={t('returnCardAria')}>
        <div className="ahb-returnCardTop">
          <span className="ahb-returnPill">{t('returnCardKicker')}</span>
          <span className="ahb-returnOrigin">{t('returnCardOrigin')}</span>
        </div>
        <div className="ahb-returnSummary">{blocks.length > 0 ? blocks : <p className="ahb-returnPara">{record.summary}</p>}</div>
        <div className="ahb-returnRule" />
        <div className="ahb-returnMeta">{footer}</div>
      </div>

      {status === 'delivered' ? (
        <div className="ahb-returnActions" role="group" aria-label={t('returnActionsAria')}>
          <div className="ahb-returnActionsText">
            <div className="ahb-returnActionsTitle">{t('returnSentTitle')}</div>
            <div className="ahb-returnActionsLead">{t('returnSentLead')}</div>
          </div>
          <div className="ahb-returnActionsButtons">
            <button type="button" className="ahb-btn ahb-btn--ghost" disabled={!!busy} onClick={keep}>{busy === 'keep' ? t('returnKeeping') : t('returnKeep')}</button>
            <button type="button" className="ahb-btn ahb-btn--blue ahb-btn--continue" disabled={!!busy} onClick={proceed}>
              {busy === 'continue' ? t('returnContinuing') : <React.Fragment>{t('returnContinue')}<RightArrowIcon size={15} /></React.Fragment>}
            </button>
          </div>
        </div>
      ) : status === 'kept' || status === 'continued' ? (
        <div className="ahb-returnSettledRow">
          <div className="ahb-returnSettled" role="status">{status === 'continued' ? t('returnContinued') : t('returnKept')}</div>
          {status === 'kept' ? (
            <button type="button" className="ahb-btn ahb-btn--blue ahb-btn--continue ahb-btn--compact" disabled={!!busy} onClick={proceed}>
              {busy === 'continue' ? t('returnContinuing') : <React.Fragment>{t('returnContinue')}<RightArrowIcon size={15} /></React.Fragment>}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="ahb-returnPending" role="status">
          {statusUnavailable ? (
            <React.Fragment>
              <span>{loadError ? t('returnStatusUnknown') : t('returnStatusMissing')}</span>
              <button type="button" className="ahb-btn ahb-btn--ghost ahb-btn--compact" onClick={function () { setRefreshTick(function (n) { return n + 1 }) }}>{t('returnStatusRetry')}</button>
            </React.Fragment>
          ) : (
            <React.Fragment><span className="ahb-spinnerInline" aria-hidden="true" />{t('returnStatusLoading')}</React.Fragment>
          )}
        </div>
      )}
      {failure ? <p className="ahb-error ahb-returnError" role="alert">{failure}</p> : null}
    </div>
  )
}
