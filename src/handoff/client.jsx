import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import css from './styles.css'
import { NS, zh, en } from './i18n.js'
import {
  buildHandoffPrompt, defaultEffortOf, effortNameOf, effortsOf,
  extractLatestFromEntries, extractSourcePath, findModelSelection,
  flattenModels,
} from './logic.js'
import { launchHandoff, refreshSummaryTitle } from './handoff.js'
import { HANDOFF_ICON } from './icon.js'
import { createHandoffLedgerClient, handoffForTarget } from './ledger-client.js'
import { buildContinuePrompt, draftReturnSummary } from './return-logic.js'
import { createHandoffReturnNodeDefinition } from './return-node.js'
import { HandoffSourceBar, HandoffSourceStatusBar, HandoffReturnDialog, HandoffReturnNodeView } from './return-ui.jsx'
import { RETURN_NODE_KIND } from './return-node.js'

export const inject = ['slots', 'locale', 'sessions', 'uiWorkspace', 'modelDirectories']

function failureOf(error) {
  return error && typeof error.message === 'string' ? error.message : String(error)
}

async function fetchTranscript(sessionId, signal) {
  const query = new URLSearchParams({ sessionId }).toString()
  // Same document-relative route as DSH's built-in Copy Session as Markdown.
  const response = await fetch('api/session.markdown?' + query, { signal })
  if (!response.ok) throw new Error('HTTP ' + String(response.status))
  return response.text()
}

function latestFromContext(ctx, sessionId) {
  const binding = ctx.sessions.binding(sessionId)
  const window = binding && binding.eventSource ? binding.eventSource.getSnapshot() : undefined
  return extractLatestFromEntries(window && window.entries ? window.entries : [])
}

function withEffort(selection, effort) {
  const next = { provider: selection.provider, model: selection.model }
  if (effort !== undefined && effort !== null) next.reasoningEffort = effort
  return next
}

function entriesFromContext(ctx, sessionId) {
  try {
    const binding = ctx.sessions.binding(sessionId)
    const window = binding && binding.eventSource ? binding.eventSource.getSnapshot() : undefined
    return window && Array.isArray(window.entries) ? window.entries : []
  } catch (error) { return [] }
}

function overviewKeysFromCatalog(catalog) {
  try {
    const entry = Array.isArray(catalog) ? catalog.find(function (item) { return item && item.id === 'tab-workspace.overview' }) : undefined
    return entry && Array.isArray(entry.keys) && entry.keys.length > 0 ? entry.keys.join(' ') : ''
  } catch (error) { return '' }
}
function fallbackOverviewShortcutText() {
  try {
    const platform = typeof navigator !== 'undefined' ? String(navigator.platform || navigator.userAgent || '') : ''
    return /mac|iphone|ipad/i.test(platform) ? '⌘ ⇧ K' : 'Ctrl ⇧ K'
  } catch (error) { return 'Ctrl ⇧ K' }
}

/** Explicit follow-up: send the continue prompt through the normal user-input path. */
async function continueOriginalSession(ctx, sessionId, fromTitle) {
  const reference = ctx.sessions.retain(sessionId, { source: 'controllerOperation', connection: true })
  try {
    const binding = await reference.ready
    if (!binding || !binding.session || typeof binding.session.prompt !== 'function') throw new Error('session input unavailable')
    const accepted = await binding.session.prompt([{ type: 'text', text: buildContinuePrompt(fromTitle) }], 'queue')
    if (!accepted || accepted.ok !== true) {
      const detail = accepted && accepted.error ? (accepted.error.code || accepted.error.message || 'prompt rejected') : 'prompt rejected'
      throw new Error(detail)
    }
    return accepted
  } finally {
    try { reference.release() } catch (error) {}
  }
}

export function apply(ctx, options = {}) {
  const overviewRuntime = options.runtime || null
  const shortcutCatalog = ctx.shortcuts && ctx.shortcuts.catalog && typeof ctx.shortcuts.catalog.subscribe === 'function' ? ctx.shortcuts.catalog : null
  const ledger = createHandoffLedgerClient()
  ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }) }, 'dsh-tab-workspace: handoff dictionaries')

  try {
    if (ctx.uiConversation && ctx.uiConversation.events && typeof ctx.uiConversation.events.register === 'function') {
      ctx.effect(function () {
        return ctx.uiConversation.events.register(createHandoffReturnNodeDefinition())
      }, 'dsh-tab-workspace: handoff return conversation node')
    }
  } catch (error) {
    console.warn('[dsh-tab-workspace] handoff return conversation node unavailable', error)
  }

  async function keepReturn(record) {
    return ledger.setReturnAction(record.returnId, 'keep')
  }
  async function continueReturn(record) {
    await continueOriginalSession(ctx, record.toSessionId, record.fromTitle)
    try { await ledger.setReturnAction(record.returnId, 'continue') } catch (error) {
      console.warn('[dsh-tab-workspace] handoff return continue state unavailable', error)
    }
  }
  function HandoffReturnNode(props) {
    return <HandoffReturnNodeView {...props} ledger={ledger} onKeep={keepReturn} onContinue={continueReturn} />
  }
  try {
    ctx.effect(function () {
      return ctx.slots.inject('conversation.chat.node', function () {
        return ctx.slots.register({
          name: 'conversation.chat.node', key: RETURN_NODE_KIND, locale: NS, order: 100,
        }, HandoffReturnNode)
      })
    }, 'dsh-tab-workspace: handoff return chat card')
  } catch (error) {
    console.warn('[dsh-tab-workspace] handoff return chat card unavailable', error)
  }

  ctx.effect(function () {
    return ctx.slots.inject('conversation.session.header.utilities', function () {
      return ctx.slots.register({
        name: 'conversation.session.header.utilities',
        id: 'tab-workspace-handoff-action',
        order: 100,
        locale: NS,
        inject: function (sessionId) {
          let directory
          try { directory = ctx.modelDirectories.directoryFor(sessionId) } catch (error) {
            console.warn('[dsh-tab-workspace] handoff model directory unavailable for', sessionId, error)
          }
          return {
            sessionId: sessionId,
            modelStore: directory ? directory.store : undefined,
            loadModels: function () { return ctx.modelDirectories.directoryFor(sessionId).load() },
            fetchTranscript: function (signal) { return fetchTranscript(sessionId, signal) },
            getLatest: function () { return latestFromContext(ctx, sessionId) },
            getReturnDraft: function () { return draftReturnSummary(entriesFromContext(ctx, sessionId)) },
            ledger: ledger,
            overviewRuntime: overviewRuntime,
            shortcutCatalog: shortcutCatalog,
            openSession: function (targetId) {
              try { ctx.uiWorkspace.openSession(targetId) } catch (error) { console.warn('[dsh-tab-workspace] could not open source session', error) }
            },
            launch: async function (spec) {
              const newId = await launchHandoff(ctx, sessionId, spec)
              try {
                await ledger.recordLink({ sourceSessionId: sessionId, targetSessionId: newId, mode: spec.mode === 'full' ? 'full' : 'latest' })
              } catch (error) {
                console.warn('[dsh-tab-workspace] handoff link ledger unavailable', error)
              }
              // Let DSH's summary provider name the session instead of the model name.
              refreshSummaryTitle(newId).catch(function (error) {
                console.warn('[dsh-tab-workspace] handoff summary title refresh unavailable', error)
              })
              return newId
            },
          }
        },
      }, HandoffAction)
    })
  }, 'dsh-tab-workspace: handoff conversation header action')
}

/** Figma proposal v0.2: borderless trigger with a redrawn 16×16 bare-arrow glyph. */
function HandoffIcon() {
  return (
    <svg width={HANDOFF_ICON.size} height={HANDOFF_ICON.size} viewBox={HANDOFF_ICON.viewBox} fill="none" aria-hidden="true" focusable="false">
      <path
        d={HANDOFF_ICON.path}
        stroke="currentColor"
        strokeWidth={HANDOFF_ICON.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
function CloseIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
}
function ChevronIcon({ open }) {
  return <svg className="aph-chevron" data-open={open ? 'true' : 'false'} width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function CheckIcon({ size = 15 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function SearchIcon() {
  return <svg className="aph-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" /><path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
}
function Spinner() { return <span className="aph-spinner" aria-hidden="true" /> }
function OverviewIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <rect x="2.2" y="2.6" width="11.6" height="3.1" rx="1.1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="2.2" y="6.9" width="11.6" height="3.1" rx="1.1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.1 12.2h6.2M3.1 13.8h3.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}
function OverviewTriggerButton({ runtime, t, shortcutCatalog }) {
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const subscribeShortcut = useCallback(function (onChange) { return shortcutCatalog && typeof shortcutCatalog.subscribe === 'function' ? shortcutCatalog.subscribe(onChange) : function () {} }, [shortcutCatalog])
  const getShortcutCatalog = useCallback(function () { return shortcutCatalog && typeof shortcutCatalog.getSnapshot === 'function' ? shortcutCatalog.getSnapshot() : null }, [shortcutCatalog])
  const shortcutList = useSyncExternalStore(subscribeShortcut, getShortcutCatalog)
  const shortcut = overviewKeysFromCatalog(shortcutList) || fallbackOverviewShortcutText()
  const title = t('overviewTitle') + (shortcut ? ' · ' + shortcut : '')
  return (
    <button type="button" className="aph-trigger aph-trigger--overview" aria-label={t('overviewTitle')} aria-haspopup="dialog"
      aria-expanded={snapshot && snapshot.overviewOpen ? 'true' : 'false'} title={title} onClick={function () { runtime.openOverview() }}>
      <OverviewIcon />
    </button>
  )
}

function HandoffAction(props) {
  const { t, sessionId, useSessions, useWorkspaces, modelStore, loadModels, fetchTranscript: readTranscript, getLatest, getReturnDraft, launch, ledger, overviewRuntime, shortcutCatalog, openSession, unread = false } = props
  const sessions = useSessions(function (state) { return state })
  const workspaces = useWorkspaces(function (state) { return state })
  const [open, setOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnDraft, setReturnDraft] = useState('')
  const [ledgerFailure, setLedgerFailure] = useState(false)
  const [ledgerTick, setLedgerTick] = useState(0)
  const triggerRef = useRef(null)
  const subscribe = useCallback(function (onChange) { return modelStore ? modelStore.subscribe(onChange) : function () {} }, [modelStore])
  const getSnapshot = useCallback(function () { return modelStore ? modelStore.getSnapshot() : undefined }, [modelStore])
  const modelState = useSyncExternalStore(subscribe, getSnapshot)
  const ledgerState = useSyncExternalStore(ledger.subscribe, ledger.getSnapshot)
  useEffect(function () {
    if (!sessionId) return undefined
    let alive = true
    setLedgerFailure(false)
    Promise.resolve().then(function () { return ledger.refreshSession(sessionId) }).catch(function (error) {
      if (!alive) return
      setLedgerFailure(true)
      console.warn('[dsh-tab-workspace] handoff ledger unavailable', error)
    })
    return function () { alive = false }
  }, [ledger, sessionId, ledgerTick])
  if (!sessionId) return null
  const session = sessions && sessions.byId ? sessions.byId[sessionId] : undefined
  if (!session) return null
  const workspace = workspaces && Array.isArray(workspaces.items)
    ? workspaces.items.find(function (item) { return Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId) })
    : undefined
  const handoff = handoffForTarget(ledgerState, sessionId)
  const sourceSummary = handoff && sessions && sessions.byId ? sessions.byId[handoff.sourceSessionId] : undefined
  const sourceTitle = sourceSummary && typeof sourceSummary.displayTitle === 'string' && sourceSummary.displayTitle.trim()
    ? sourceSummary.displayTitle : (handoff ? handoff.sourceSessionId : '')
  const draftSessionTitle = typeof session.displayTitle === 'string' && session.displayTitle.trim() ? session.displayTitle : t('returnUntitled')

  function openReturnDialog() {
    setReturnDraft(typeof getReturnDraft === 'function' ? getReturnDraft() : '')
    setReturnOpen(true)
  }
  function handleDelivered(payload) {
    setReturnOpen(false)
    const target = payload && payload.handoff ? payload.handoff : handoff
    if (target && typeof openSession === 'function') openSession(target.sourceSessionId)
  }

  return (
    <React.Fragment>
      <style>{css}</style>
      {overviewRuntime ? <OverviewTriggerButton runtime={overviewRuntime} t={t} shortcutCatalog={shortcutCatalog} /> : null}
      <button type="button" ref={triggerRef} className="aph-trigger" aria-label={t('action')} title={t('action')} onClick={function () { setOpen(true) }}>
        <HandoffIcon />
        {unread ? <span className="aph-trigger-dot" aria-hidden="true" /> : null}
      </button>
      {handoff ? (
        <HandoffSourceBar t={t} handoff={handoff} sourceTitle={sourceTitle} ledgerState={ledgerState}
          anchorRef={triggerRef} openSession={openSession} onReturn={openReturnDialog} />
      ) : ledgerFailure ? (
        <HandoffSourceStatusBar t={t} anchorRef={triggerRef} onRetry={function () { setLedgerTick(function (n) { return n + 1 }) }} />
      ) : null}
      {open ? createPortal(
        <HandoffDialog
          t={t}
          session={session}
          workspace={workspace}
          sessions={sessions}
          modelState={modelState}
          loadModels={loadModels}
          readTranscript={readTranscript}
          getLatest={getLatest}
          launch={launch}
          onClose={function () { setOpen(false) }}
        />,
        document.body,
      ) : null}
      {returnOpen && handoff ? (
        <HandoffReturnDialog
          t={t} handoff={handoff} fromTitle={draftSessionTitle} toTitle={sourceTitle}
          draftDefault={returnDraft} ledger={ledger}
          onClose={function () { setReturnOpen(false) }} onDelivered={handleDelivered}
        />
      ) : null}
    </React.Fragment>
  )
}

function HandoffDialog({ t, session, workspace, sessions, modelState, loadModels, readTranscript, getLatest, launch, onClose }) {
  const [pane, setPane] = useState(null)
  const [mode, setMode] = useState('latest')
  const [query, setQuery] = useState('')
  const [pick, setPick] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [loadFailure, setLoadFailure] = useState('')
  const [loadTick, setLoadTick] = useState(0)
  const dialogRef = useRef(null)
  const searchRef = useRef(null)

  useEffect(function () { if (dialogRef.current) dialogRef.current.focus({ preventScroll: true }) }, [])
  useEffect(function () {
    let alive = true
    setLoadFailure('')
    Promise.resolve().then(function () { return loadModels() }).catch(function (error) {
      if (alive) setLoadFailure(failureOf(error))
    })
    return function () { alive = false }
  }, [loadTick])
  useEffect(function () {
    function onKey(event) {
      if (event.key !== 'Escape') return
      if (busy) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return function () { window.removeEventListener('keydown', onKey, true) }
  }, [busy, onClose])
  useEffect(function () { if (pane === 'agent' && searchRef.current) searchRef.current.focus() }, [pane])

  const groups = modelState && Array.isArray(modelState.groups) ? modelState.groups : []
  const choices = flattenModels(groups)
  const currentFound = findModelSelection(groups, modelState ? modelState.current : null)
  const pickFound = findModelSelection(groups, pick)
  let activeChoice = pickFound || currentFound || (choices.length > 0 ? choices[0] : null)
  let activeSelection = null
  if (pick && pickFound) activeSelection = { provider: pick.provider, model: pick.model, ...(pick.reasoningEffort === undefined ? {} : { reasoningEffort: pick.reasoningEffort }) }
  else if (currentFound) activeSelection = { provider: modelState.current.provider, model: modelState.current.model, ...(modelState.current.reasoningEffort === undefined ? {} : { reasoningEffort: modelState.current.reasoningEffort }) }
  else if (activeChoice) activeSelection = { provider: activeChoice.provider, model: activeChoice.modelId }
  const activeModel = activeChoice ? activeChoice.model : null
  const activeEffort = activeSelection && activeSelection.reasoningEffort !== undefined
    ? activeSelection.reasoningEffort : defaultEffortOf(activeModel)
  const effortOptions = effortsOf(activeModel)
  const effortName = effortNameOf(activeModel, activeEffort) || t('effortDefault')
  const activeProvider = activeChoice ? (activeChoice.group.name || activeChoice.group.provider && activeChoice.group.provider.name || activeChoice.provider) : ''
  const providerShort = activeProvider && activeProvider.length > 0 ? activeProvider.slice(0, 2).toUpperCase() : 'DS'
  const loading = !!(modelState && modelState.status === 'loading' && choices.length === 0)
  const loadError = loadFailure || (modelState && modelState.status === 'error' && choices.length === 0 ? (modelState.error || t('modelLoadFailed')) : '')
  const normalizedQuery = query.trim().toLowerCase()
  const visibleGroups = []
  let visibleCount = 0
  for (const group of groups) {
    const models = (group.models || []).filter(function (model) {
      if (!normalizedQuery) return true
      return [model.name, model.id, group.name, group.id].some(function (value) { return String(value || '').toLowerCase().includes(normalizedQuery) })
    })
    if (models.length > 0) { visibleGroups.push({ group: group, models: models }); visibleCount += models.length }
  }
  const sessionTitles = workspace && Array.isArray(workspace.sessionIds) && sessions && sessions.byId
    ? workspace.sessionIds.map(function (id) { return sessions.byId[id] && sessions.byId[id].displayTitle }).filter(Boolean)
    : []
  const canStart = !busy && !!workspace && !!activeSelection && !!activeChoice

  function chooseModel(choice) {
    setPick(withEffort({ provider: choice.provider, model: choice.modelId }, defaultEffortOf(choice.model)))
  }
  function chooseEffort(effort) {
    if (activeSelection) setPick(withEffort(activeSelection, effort))
  }
  async function confirm() {
    if (!canStart) return
    setFailure('')
    setBusy(true)
    setPane(null)
    let transcript = ''
    try {
      transcript = await readTranscript()
    } catch (error) {
      setBusy(false)
      setFailure(t('transcriptFailed') + failureOf(error))
      return
    }
    const sourcePath = extractSourcePath(transcript)
    const latest = mode === 'latest' ? getLatest() : { latestInstruction: '', latestReport: '' }
    const prompt = buildHandoffPrompt({
      mode: mode,
      sessionTitle: session.displayTitle,
      sessionId: session.id,
      workspaceTitle: workspace.title,
      workspacePath: workspace.path,
      sessionTitles: sessionTitles,
      sourcePath: sourcePath,
      latestInstruction: latest.latestInstruction,
      latestReport: latest.latestReport,
      transcript: transcript,
    })
    const selection = withEffort(activeSelection, activeEffort)
    try {
      await launch({ workspaceId: workspace.workspaceId, selection: selection, prompt: prompt, mode: mode })
      onClose()
    } catch (error) {
      setBusy(false)
      setFailure(t('createFailed') + failureOf(error))
    }
  }

  return (
    <div className="aph-overlay" onMouseDown={function (event) { if (event.target === event.currentTarget && !busy) onClose() }}>
      <div className="aph-dialog" role="dialog" aria-modal="true" aria-labelledby="aph-title" aria-describedby="aph-lead" tabIndex="-1" ref={dialogRef} onMouseDown={function (event) { event.stopPropagation() }}>
        <div className="aph-head">
          <h2 className="aph-title" id="aph-title">{t('title')}</h2>
          <button type="button" className="aph-close" aria-label={t('close')} title={t('close')} disabled={busy} onClick={onClose}><CloseIcon /></button>
        </div>
        <p className="aph-lead" id="aph-lead">{t('from')}<strong>{session.displayTitle}</strong>{t('fromSuffix')}</p>
        <div className="aph-body">
          <div className="aph-section">
            <span className="aph-label">{t('agent')}</span>
            <button type="button" className="aph-field" aria-haspopup="listbox" aria-expanded={pane === 'agent' ? 'true' : 'false'} disabled={busy || loading || !!loadFailure || !activeChoice} onClick={function () { setPane(pane === 'agent' ? null : 'agent'); setQuery('') }}>
              <span className="aph-avatar" aria-hidden="true">{providerShort}</span>
              <span className="aph-field-main">
                <span className="aph-field-name">{activeChoice ? (activeModel.name || activeModel.id) : (loading ? t('modelLoading') : t('noModels'))}</span>
                <span className="aph-field-meta">{activeChoice ? (activeProvider + ' · ' + t('efforts') + '：' + effortName) : t('availableNote')}</span>
              </span>
              <ChevronIcon open={pane === 'agent'} />
            </button>
          </div>
          {pane === 'agent' ? (
            <div className="aph-pane">
              {loading ? <p className="aph-message"><Spinner />{t('modelLoading')}</p> : null}
              {loadError && choices.length === 0 ? (
                <div>
                  <p className="aph-error">{loadError}</p>
                  <button type="button" className="aph-btn aph-reopen" onClick={function () { setLoadTick(loadTick + 1) }}>{t('retry')}</button>
                </div>
              ) : null}
              {!loading && choices.length === 0 && !loadError ? <p className="aph-message">{t('noModels')}</p> : null}
              {choices.length > 0 ? (
                <div>
                  <div className="aph-search-wrap">
                    <SearchIcon />
                    <input ref={searchRef} className="aph-search" type="search" value={query} onChange={function (event) { setQuery(event.target.value) }} placeholder={t('searchPlaceholder')} aria-label={t('searchPlaceholder')} />
                  </div>
                  {visibleCount === 0 ? <p className="aph-message">{t('noMatches')}</p> : (
                    <div className="aph-picker-cols">
                      <div className="aph-model-column">
                        <div className="aph-column-title">{t('pickModel')}</div>
                        <div className="aph-model-list" role="listbox" aria-label={t('pickModel')}>
                          {visibleGroups.map(function (entry) {
                            const group = entry.group
                            const groupName = group.name || (group.provider && group.provider.name) || group.id
                            return (
                              <div className="aph-group" key={group.id}>
                                <div className="aph-group-label">{groupName}</div>
                                {entry.models.map(function (model) {
                                  const selected = !!(activeChoice && activeChoice.provider === group.id && activeChoice.modelId === model.id)
                                  return (
                                    <button type="button" role="option" aria-selected={selected ? 'true' : 'false'} className="aph-option" key={group.id + '/' + model.id} onClick={function () { chooseModel({ provider: group.id, modelId: model.id, model: model, group: group }) }}>
                                      <span className="aph-option-mark" aria-hidden="true">{selected ? <CheckIcon /> : null}</span>
                                      <span className="aph-option-text">
                                        <span className="aph-option-name">{model.name || model.id}</span>
                                        <span className="aph-option-id">{model.id}</span>
                                      </span>
                                    </button>
                                  )
                                })}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                      <div className="aph-effort-column">
                        <div className="aph-column-title">{t('efforts')}</div>
                        {effortsOf(activeModel).length === 0 && defaultEffortOf(activeModel) === undefined ? <div className="aph-effort-empty">{t('noEfforts')}</div> : (
                          <div className="aph-effort-list" role="listbox" aria-label={t('efforts')}>
                            {defaultEffortOf(activeModel) === undefined ? (
                              <button type="button" role="option" aria-selected={activeEffort === undefined ? 'true' : 'false'} className="aph-effort" onClick={function () { chooseEffort(undefined) }}>
                                <span className="aph-effort-mark" aria-hidden="true">{activeEffort === undefined ? <CheckIcon size={13} /> : null}</span>
                                <span>{t('effortDefault')}</span>
                              </button>
                            ) : null}
                            {effortOptions.map(function (effort) {
                              const selected = activeEffort === effort.id
                              return (
                                <button type="button" role="option" aria-selected={selected ? 'true' : 'false'} className="aph-effort" key={effort.id} onClick={function () { chooseEffort(effort.id) }}>
                                  <span className="aph-effort-mark" aria-hidden="true">{selected ? <CheckIcon size={13} /> : null}</span>
                                  <span>{effort.name || effort.id}</span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="aph-picker-foot">
                    <span className="aph-picker-note">{t('availableNote')}</span>
                    <button type="button" className="aph-btn aph-picker-done" onClick={function () { setPane(null) }}>{t('done')}</button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="aph-section">
            <span className="aph-label">{t('context')}</span>
            <button type="button" className="aph-field" aria-haspopup="listbox" aria-expanded={pane === 'context' ? 'true' : 'false'} disabled={busy} onClick={function () { setPane(pane === 'context' ? null : 'context') }}>
              <span className="aph-avatar aph-avatar--context" aria-hidden="true">≡</span>
              <span className="aph-field-main">
                <span className="aph-field-name">{mode === 'latest' ? t('latest') : t('full')}</span>
                <span className="aph-field-meta">{mode === 'latest' ? t('latestHint') : t('fullHint')}</span>
              </span>
              <ChevronIcon open={pane === 'context'} />
            </button>
            {pane === 'context' ? (
              <div className="aph-pane">
                <div className="aph-context-list" role="radiogroup" aria-label={t('pickContext')}>
                  <button type="button" role="radio" aria-checked={mode === 'latest' ? 'true' : 'false'} className="aph-context-option" onClick={function () { setMode('latest'); setPane(null) }}>
                    <span className="aph-radio" aria-hidden="true"><CheckIcon size={11} /></span>
                    <span><span className="aph-context-title">{t('latest')}</span><span className="aph-context-desc">{t('latestDesc')}</span></span>
                  </button>
                  <button type="button" role="radio" aria-checked={mode === 'full' ? 'true' : 'false'} className="aph-context-option" onClick={function () { setMode('full'); setPane(null) }}>
                    <span className="aph-radio" aria-hidden="true"><CheckIcon size={11} /></span>
                    <span><span className="aph-context-title">{t('full')}</span><span className="aph-context-desc">{t('fullDesc')}</span></span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
          {workspace ? (
            <p className="aph-destination">{t('destinationPrefix')}<strong>{workspace.title}</strong>{t('destinationSuffix')}</p>
          ) : <p className="aph-error">{t('noWorkspace')}</p>}
          {failure ? <p className="aph-error" role="alert">{failure}</p> : null}
        </div>
        <div className="aph-footer">
          <button type="button" className="aph-btn" disabled={busy} onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="aph-btn aph-btn--primary" disabled={!canStart} aria-busy={busy ? 'true' : 'false'} onClick={confirm}>{busy ? <React.Fragment><Spinner />{t('starting')}</React.Fragment> : t('start')}</button>
        </div>
      </div>
    </div>
  )
}
