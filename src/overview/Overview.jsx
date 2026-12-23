import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import css from './overview.css'
import {
  filterOverview, flattenOverviewItems, moveOverviewSelection, overviewTypeCounts,
  reconcileOverviewSelection,
} from './logic.js'

function fill(template, values) {
  let out = String(template == null ? '' : template)
  for (const key of Object.keys(values || {})) out = out.split('{' + key + '}').join(String(values[key]))
  return out
}

function searchFocusHint() {
  try {
    const platform = typeof navigator !== 'undefined' ? String(navigator.platform || navigator.userAgent || '') : ''
    return /mac|iphone|ipad|iPod/i.test(platform) ? '⌘ K' : 'Ctrl K'
  } catch (error) { return 'Ctrl K' }
}

function relativeActivity(t, updatedAt) {
  const stamp = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0
  const diff = stamp ? Math.max(0, Date.now() - stamp) : 0
  if (diff < 60000) return t('overviewJustNow')
  if (diff < 3600000) return fill(t('overviewMinutesAgo'), { n: Math.floor(diff / 60000) })
  if (diff < 86400000) return fill(t('overviewHoursAgo'), { n: Math.floor(diff / 3600000) })
  return fill(t('overviewDaysAgo'), { n: Math.floor(diff / 86400000) })
}

function typeLabel(t, kind) {
  if (kind === 'terminal') return t('terminalTab')
  if (kind === 'browser') return t('browserTab')
  return t('panelTab')
}

function localizeContexts(contexts, t) {
  return (Array.isArray(contexts) ? contexts : []).map(function (context) {
    return {
      ...context,
      badge: context.kind === 'conversation' ? t('conversation') : context.badge,
      items: (context.items || []).map(function (item) {
        return { ...item, typeLabel: typeLabel(t, item.kind) }
      }),
    }
  })
}

function SearchIcon() {
  return <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="2.1" /><path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" /></svg>
}
function TerminalIcon() {
  return <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 3.7 6 7 2.5 10.3M7.5 10.6h5.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function BrowserIcon() {
  return <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.35" /><circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.2" /></svg>
}
function PanelIcon() {
  return <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.7" width="12" height="10.6" rx="2" stroke="currentColor" strokeWidth="1.3" /><path d="M6.4 2.9v10.2H4.2M7.2 5.6h4.4M7.2 8.1h4.4M7.2 10.6h2.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" /></svg>
}
function KindIcon({ kind }) {
  if (kind === 'terminal') return <TerminalIcon />
  if (kind === 'browser') return <BrowserIcon />
  return <PanelIcon />
}

function TerminalSnapshot({ item, t }) {
  const lines = Array.isArray(item.preview && item.preview.lines) ? item.preview.lines.slice(-3) : []
  return (
    <div className="tvo-term" role="img" aria-label={(lines.length > 0 ? lines.join(' ') + ' — ' : '') + t('overviewLiveSnapshot')}>
      {lines.length > 0
        ? lines.map(function (line, index) {
            const trimmed = String(line || '').trim()
            const extra = /^[✓✔]/.test(trimmed) ? ' tvo-termOk' : /^↳/.test(trimmed) ? ' tvo-termMutedLine' : ''
            return <div className={'tvo-termLine' + extra} key={index}>{line || ' '}</div>
          })
        : <div className="tvo-termLine tvo-termMuted">{t('overviewTerminalEmpty')}</div>}
    </div>
  )
}
function BrowserSnapshot({ item, t }) {
  const preview = item.preview || {}
  return (
    <div className="tvo-browserSnap">
      <div className="tvo-browserChrome" aria-hidden="true"><i /><i /><i /></div>
      <div className="tvo-browserUrl">{preview.url || t('overviewBrowserUrl')}</div>
      <div className="tvo-browserTitle">{preview.title || item.label || typeLabel(t, 'browser')}</div>
      {preview.loading ? <div className="tvo-browserState"><span className="tvo-runningDot" aria-hidden="true" />{t('overviewRunningBadge')}</div> : null}
      {preview.issue ? <div className="tvo-browserIssue" role="note">{preview.issue}</div> : null}
    </div>
  )
}
function PanelSnapshot({ item, t }) {
  return (
    <div className="tvo-panelSnap">
      <div className="tvo-panelSnapIcon"><PanelIcon /></div>
      <div className="tvo-panelSnapLabel">{item.label || t('panelTab')}</div>
    </div>
  )
}

function PreviewPane({ entry, activeContextKey, query, t }) {
  if (!entry) {
    return <div className="tvo-previewEmpty">{t('overviewPreviewEmpty')}</div>
  }
  const item = entry.item
  const context = entry.context
  const label = item.label || item.typeLabel
  const kind = item.preview && item.preview.kind ? item.preview.kind : item.kind
  const searching = !!query
  const meta = searching
    ? fill(t('overviewRestoreRecentNote'), { type: item.typeLabel })
    : ((context.workspaceLabel ? context.workspaceLabel + '  ·  ' : '') + t('overviewLastActivity') + ' ' + relativeActivity(t, context.updatedAt))
  return (
    <div className="tvo-previewInner">
      <div className="tvo-previewKicker">{searching ? t('overviewWillOpen') : t('overviewPreviewSelected')}</div>
      <div className="tvo-previewBadges">
        <span className="tvo-previewKindIcon" data-kind={kind}><KindIcon kind={kind} /></span>
        <span className="tvo-previewTypePill">{item.typeLabel}</span>
        {item.running ? <span className="tvo-previewRunning"><span className="tvo-runningDot" aria-hidden="true" />{t('overviewRunningBadge')}</span> : null}
      </div>
      <div className="tvo-previewTitle">{label}</div>
      <div className="tvo-previewContextLabel">{searching ? t('overviewSwitchLabel') : t('overviewBelongsTo')}</div>
      <div className="tvo-previewContext">{context.title}</div>
      <div className="tvo-previewNote">{meta}</div>
      <div className="tvo-previewRule" />
      <div className="tvo-previewSnapLabel">{t('overviewLiveSnapshot')}</div>
      {kind === 'terminal' ? <TerminalSnapshot item={item} t={t} /> : null}
      {kind === 'browser' ? <BrowserSnapshot item={item} t={t} /> : null}
      {kind === 'panel' ? (
        <React.Fragment>
          <PanelSnapshot item={item} t={t} />
          <p className="tvo-previewSnapNote">{t('overviewPanelSnapshot')}</p>
        </React.Fragment>
      ) : null}
      {kind === 'browser' ? <p className="tvo-previewSnapNote">{t('overviewBrowserSnapshot')}</p> : null}
    </div>
  )
}

function focusTrap(panel, event) {
  if (!panel) return
  const focusables = Array.from(panel.querySelectorAll('button:not([disabled]),input:not([disabled]),[tabindex="0"]'))
    .filter(function (node) { return node.tabIndex !== -1 && node.getAttribute('aria-hidden') !== 'true' })
  if (focusables.length === 0) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}

function OverviewDialog({ runtime, data, t }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [preferred, setPreferred] = useState(null)
  const [failure, setFailure] = useState('')
  const panelRef = useRef(null)
  const searchRef = useRef(null)
  const restoreRef = useRef(null)
  const listRef = useRef(null)

  const searching = query.trim().length > 0
  const localized = useMemo(function () { return localizeContexts(data.contexts, t) }, [data.contexts, t])
  const counts = useMemo(function () { return overviewTypeCounts(localized) }, [localized])
  const runningCount = useMemo(function () {
    let count = 0
    for (const context of localized) for (const item of context.items) if (item.running) count += 1
    return count
  }, [localized])
  const result = useMemo(function () { return filterOverview(localized, { query: query, filter: filter }) }, [localized, query, filter])
  const flat = useMemo(function () { return flattenOverviewItems(result.groups) }, [result.groups])
  const selectedKey = reconcileOverviewSelection(flat, preferred)
  const selectedEntry = useMemo(function () {
    return flat.find(function (entry) { return entry.selectionKey === selectedKey }) || null
  }, [flat, selectedKey])
  const selectedIndex = selectedEntry ? flat.findIndex(function (entry) { return entry.selectionKey === selectedEntry.selectionKey }) : -1
  const selectedOptionId = selectedIndex >= 0 ? 'tvo-option-' + selectedIndex : undefined
  const searchHint = searchFocusHint()

  function focusSearch() {
    const input = searchRef.current
    if (input && typeof input.focus === 'function') { input.focus(); if (typeof input.select === 'function') input.select() }
  }

  useEffect(function () {
    restoreRef.current = document.activeElement
    const panel = panelRef.current
    if (panel && typeof panel.focus === 'function') { try { panel.focus({ preventScroll: true }) } catch (error) {} }
    return function () {
      const node = restoreRef.current
      if (node && node.isConnected && typeof node.focus === 'function') { try { node.focus() } catch (error) {} }
    }
  }, [])

  useEffect(function () {
    const panel = panelRef.current
    if (!panel) return
    const node = panel.querySelector('.tvo-item[data-selected="true"]')
    if (node && typeof node.scrollIntoView === 'function') { try { node.scrollIntoView({ block: 'nearest' }) } catch (error) {} }
  }, [selectedKey, query, filter])

  function openEntry(entry) {
    if (!entry) return
    setFailure('')
    const ok = runtime.jumpToOverviewItem(entry.contextKey, entry.item.tabId || entry.item.id)
    if (ok) runtime.closeOverview()
    else setFailure(t('overviewOpenFailed'))
  }
  function openSelected() { openEntry(selectedEntry) }
  function select(entry) { setPreferred(entry.selectionKey); setFailure('') }

  function onKeyDown(event) {
    if (event.nativeEvent && event.nativeEvent.isComposing) return
    const key = event.key
    if (key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); runtime.closeOverview(); return
    }
    if ((event.metaKey || event.ctrlKey) && String(key).toLowerCase() === 'k') {
      event.preventDefault(); event.stopPropagation(); focusSearch(); return
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation()
      if (flat.length === 0) return
      setFailure('')
      setPreferred(moveOverviewSelection(flat, selectedKey, key === 'ArrowDown' ? 1 : -1))
      return
    }
    if (key === 'Home' || key === 'End') {
      if (flat.length === 0) return
      event.preventDefault(); event.stopPropagation()
      setPreferred(key === 'Home' ? flat[0].selectionKey : flat[flat.length - 1].selectionKey); return
    }
    if (key === 'Enter') {
      const tag = event.target && event.target.tagName ? event.target.tagName : ''
      if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA' || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault(); event.stopPropagation(); openSelected(); return
    }
    if (key === 'Tab') { focusTrap(panelRef.current, event); return }
    if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey && event.target === panelRef.current) {
      event.preventDefault()
      setFailure('')
      setQuery(key)
      focusSearch()
    }
  }

  function chooseFilter(next) { setFilter(next); setFailure('') }
  function clearQuery() { setQuery(''); setFailure(''); focusSearch() }

  const filters = [
    { id: 'all', text: t('overviewAll'), count: counts.all },
    { id: 'terminal', text: t('terminalTab'), count: counts.terminal },
    { id: 'browser', text: t('browserTab'), count: counts.browser },
    { id: 'panel', text: t('panelTab'), count: counts.panel },
  ]

  return (
    <div className="tvo-overlay" onMouseDown={function (event) { if (event.target === event.currentTarget) runtime.closeOverview() }}>
      <style>{css}</style>
      <div
        className="tvo-panel" role="dialog" aria-modal="true" aria-labelledby="tvo-title" aria-describedby="tvo-lead"
        tabIndex={-1} ref={panelRef} onMouseDown={function (event) { event.stopPropagation() }} onKeyDown={onKeyDown}
      >
        <div className="tvo-head">
          <div className="tvo-headText">
            <div className="tvo-eyebrow">{t('overviewEyebrow')}</div>
            <h2 className="tvo-title" id="tvo-title">{t('overviewTitle')}</h2>
            <p className="tvo-lead" id="tvo-lead">{searching ? t('overviewSearchLead') : t('overviewLead')}</p>
          </div>
        </div>
        <button type="button" className="tvo-close" aria-label={t('overviewEsc')} title={t('overviewEsc')} onClick={function () { runtime.closeOverview() }}>
          <span aria-hidden="true">×</span>
        </button>

        <div className="tvo-searchWrap">
          <span className="tvo-searchIcon"><SearchIcon /></span>
          <input
            ref={searchRef} className="tvo-search" type="search" role="combobox" aria-expanded="true"
            aria-autocomplete="list" aria-controls="tvo-listbox" aria-activedescendant={selectedOptionId}
            aria-label={t('overviewSearchLabel')} placeholder={t('overviewSearchPlaceholder')}
            value={query} onChange={function (event) { setQuery(event.target.value); setFailure('') }}
          />
          {query
            ? <button type="button" className="tvo-clear" aria-label={t('overviewClearSearch')} title={t('overviewClearSearch')} onClick={clearQuery}>
                <svg width="9" height="9" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></svg>
              </button>
            : <kbd className="tvo-searchKbd" title={t('overviewOpen')}>{searchHint}</kbd>}
        </div>

        <div className="tvo-toolbar">
          <div className="tvo-tabs" role="tablist" aria-label={t('overviewFilterLabel')}>
            {filters.map(function (tab) {
              const active = filter === tab.id
              return (
                <button key={tab.id} type="button" role="tab" aria-selected={active ? 'true' : 'false'}
                  className={'tvo-filter' + (active ? ' is-active' : '')} data-filter={tab.id}
                  onClick={function () { chooseFilter(tab.id) }}>
                  <span>{tab.text}</span><span className="tvo-filterCount">{tab.count}</span>
                </button>
              )
            })}
          </div>
          {searching
            ? <div className="tvo-resultSummary" role="status">{fill(t('overviewFound'), { n: result.matchCount, m: result.contextCount })}</div>
            : <div className="tvo-runningSummary"><span className="tvo-runningDot" aria-hidden="true" />{runningCount + t('overviewRunningSuffix')}</div>}
        </div>

        <div className="tvo-body">
          <div className="tvo-listCol">
            <div className="tvo-colHead">
              <span>{searching ? t('overviewSearchResults') : t('overviewContextsLabel')}</span>
              {searching ? null : <span className="tvo-colCount">{fill(t('overviewContextsTags'), { c: result.contextCount, n: result.matchCount })}</span>}
            </div>
            {result.groups.length === 0 ? (
              <div className="tvo-empty" role="status">
                <div className="tvo-emptyTitle">{counts.all === 0 ? t('overviewEmptyTitle') : t('overviewNoResultsTitle')}</div>
                <div className="tvo-emptyBody">{counts.all === 0 ? t('overviewEmptyBody') : t('overviewNoResultsBody')}</div>
              </div>
            ) : (
              <div className="tvo-groups" ref={listRef} data-searching={searching ? 'true' : 'false'}>
                <div className="tvo-groupsList" id="tvo-listbox" role="listbox" aria-label={t('overviewSearchLabel')}>
                  {result.groups.map(function (group) {
                    const groupSelected = !!selectedEntry && selectedEntry.contextKey === group.key
                    return (
                      <div className="tvo-group" key={group.key} role="group" data-selected={groupSelected ? 'true' : 'false'}>
                        <div className="tvo-groupHead">
                          <span className="tvo-contextBadge" data-kind={group.kind}>{group.badge}</span>
                          <span className="tvo-contextTitle" title={group.title}>{group.title}</span>
                          {group.active ? <span className="tvo-current">{t('overviewCurrent')}</span> : null}
                          <span className="tvo-groupCount">{group.matched ? fill(t('overviewMatchesBadge'), { n: group.count }) : fill(t('overviewTagsCount'), { n: group.count })}</span>
                        </div>
                        <div className="tvo-items">
                          {group.items.map(function (item) {
                            const entry = flat.find(function (candidate) { return candidate.contextKey === group.key && candidate.item.id === item.id })
                            if (!entry) return null
                            const index = flat.indexOf(entry)
                            const selected = entry.selectionKey === selectedKey
                            const label = item.label || item.typeLabel
                            const showType = !!item.label
                            return (
                              <div key={item.id} role="option" aria-selected={selected ? 'true' : 'false'} id={'tvo-option-' + index}
                                className="tvo-item" data-selected={selected ? 'true' : 'false'} data-kind={item.kind}
                                onMouseDown={function (event) { event.preventDefault() }}
                                onClick={function () { select(entry) }}
                                onDoubleClick={function () { select(entry); openEntry(entry) }}>
                                <span className="tvo-itemIcon" aria-hidden="true"><KindIcon kind={item.kind} /></span>
                                {showType ? <span className="tvo-itemType">{item.typeLabel}</span> : null}
                                <span className="tvo-itemLabel">{label}</span>
                                {item.running ? <span className="tvo-itemRunning"><span className="tvo-runningDot" aria-hidden="true" />{t('overviewRunningBadge')}</span> : null}
                                {selected ? <span className="tvo-itemEnter" aria-hidden="true">↵</span> : null}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {searching && result.matchCount > 0 ? (
                  <div className="tvo-searchHint" role="note">
                    <div className="tvo-searchHintTitle">{fill(t('overviewSearchWhyTitle'), { n: result.matchCount })}</div>
                    <div className="tvo-searchHintBody">{t('overviewSearchWhyBody')}</div>
                  </div>
                ) : null}
              </div>
            )}
            {failure ? <div className="tvo-failure" role="alert">{failure}</div> : null}
          </div>

          <aside className="tvo-preview" aria-label={t('overviewPreviewSelected')}>
            <PreviewPane entry={selectedEntry} activeContextKey={data.activeContextKey} query={searching ? query.trim() : ''} t={t} />
            {selectedEntry ? (
              <button type="button" className={'tvo-openBtn' + (searching ? ' is-search' : '')} onClick={openSelected}>
                <span>{searching ? t('overviewOpenSwitch') : t('overviewOpenTag')}</span><span className="tvo-openHint" aria-hidden="true">↵</span>
              </button>
            ) : null}
          </aside>
        </div>

        <div className="tvo-foot">
          <div className="tvo-footKeys">
            <kbd>↑</kbd><kbd>↓</kbd><span>{t('overviewKeysMove')}</span>
            <kbd>Enter</kbd><span>{searching ? t('overviewEnterSwitch') : t('overviewEnter')}</span>
            <kbd>Esc</kbd><span>{searching ? t('overviewSearchEsc') : t('overviewEsc')}</span>
          </div>
          <div className="tvo-footNote">{searching ? t('overviewFooterNoteSearch') : t('overviewFooterNote')}</div>
        </div>
      </div>
    </div>
  )
}

function OverviewRoot({ runtime, t }) {
  const overview = useSyncExternalStore(runtime.subscribeOverview, runtime.getOverviewSnapshot)
  if (!overview || !overview.open) return null
  const content = <OverviewDialog runtime={runtime} data={overview} t={t} />
  return createPortal(content, document.body)
}

export function WorkbenchOverviewSlot(props) {
  if (!props || !props.tabWorkspaceRuntime) return null
  const runtime = props.tabWorkspaceRuntime
  const t = typeof props.t === 'function' ? props.t : function (key) { return key }
  return <OverviewRoot runtime={runtime} t={t} />
}
