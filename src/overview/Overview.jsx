import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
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

function fallbackShortcutText() {
  try {
    const platform = typeof navigator !== 'undefined' ? String(navigator.platform || navigator.userAgent || '') : ''
    return /mac|iphone|ipad/i.test(platform) ? '⌘ ⇧ K' : 'Ctrl ⇧ K'
  } catch (error) { return 'Ctrl ⇧ K' }
}
function shortcutFromCatalog(catalog) {
  try {
    const entry = Array.isArray(catalog) ? catalog.find(function (item) { return item && item.id === 'tab-workspace.overview' }) : undefined
    return entry && Array.isArray(entry.keys) && entry.keys.length > 0 ? entry.keys.join(' ') : ''
  } catch (error) { return '' }
}
function useOverviewShortcut(catalog) {
  const subscribe = useCallback(function (onChange) { return catalog && typeof catalog.subscribe === 'function' ? catalog.subscribe(onChange) : function () {} }, [catalog])
  const getSnapshot = useCallback(function () { return catalog && typeof catalog.getSnapshot === 'function' ? catalog.getSnapshot() : null }, [catalog])
  const list = useSyncExternalStore(subscribe, getSnapshot)
  return shortcutFromCatalog(list) || fallbackShortcutText()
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
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" /><path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
}
function ChevronEnterIcon() {
  return <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M16 4v7a3 3 0 0 1-3 3H5M8 10l-3.5 4L8 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function TerminalIcon() {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 3.7 6 7 2.5 10.3M7.5 10.6h5.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function BrowserIcon() {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2.2" stroke="currentColor" strokeWidth="1.25" /><path d="M2.4 6.2h11.2M4.4 4.6h.1M6 4.6h.1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></svg>
}
function PanelIcon() {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.7" width="12" height="10.6" rx="2" stroke="currentColor" strokeWidth="1.25" /><path d="M6.4 2.9v10.2M4.2 5.3h.2M4.2 7.2h.2M4.2 9.1h.2" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" /></svg>
}
function KindIcon({ kind }) {
  if (kind === 'terminal') return <TerminalIcon />
  if (kind === 'browser') return <BrowserIcon />
  return <PanelIcon />
}
function RunningMark() {
  return <span className="tvo-running"><span className="tvo-runningDot" aria-hidden="true" />{null}</span>
}

function TerminalSnapshot({ item, t }) {
  const lines = Array.isArray(item.preview && item.preview.lines) ? item.preview.lines : []
  return (
    <div className="tvo-term" role="img" aria-label={t('overviewLiveSnapshot')}>
      {lines.length > 0
        ? lines.map(function (line, index) { return <div className="tvo-termLine" key={index}>{line || ' '}</div> })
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
  return (
    <div className="tvo-previewInner">
      <div className="tvo-previewKicker">{query ? t('overviewWillOpen') : t('overviewPreviewSelected')}</div>
      <div className="tvo-previewBadges">
        <span className="tvo-previewKind"><KindIcon kind={kind} />{item.typeLabel}</span>
        {item.running ? <span className="tvo-previewRunning"><span className="tvo-runningDot" aria-hidden="true" />{t('overviewRunningBadge')}</span> : null}
      </div>
      <div className="tvo-previewTitle">{label}</div>
      <div className="tvo-previewContextLabel">{t('overviewBelongsTo')}</div>
      <div className="tvo-previewContext">{context.title}</div>
      <div className="tvo-previewNote">
        {query || entry.contextKey !== activeContextKey
          ? fill(t('overviewSwitchNote'), { type: item.typeLabel })
          : fill(t('overviewRestoreNote'), { type: item.typeLabel })}
      </div>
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
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}

function OverviewDialog({ runtime, data, t, shortcutCatalog }) {
  const shortcutText = useOverviewShortcut(shortcutCatalog)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [preferred, setPreferred] = useState(null)
  const [failure, setFailure] = useState('')
  const panelRef = useRef(null)
  const searchRef = useRef(null)
  const restoreRef = useRef(null)
  const listRef = useRef(null)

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
  const lbl = function (label, kind) { return label + '-' + kind }

  function focusSearch() {
    const input = searchRef.current
    if (input && typeof input.focus === 'function') { input.focus(); if (typeof input.select === 'function') input.select() }
  }

  useEffect(function () {
    restoreRef.current = document.activeElement
    focusSearch()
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
    if (key === 'Tab') focusTrap(panelRef.current, event)
  }

  function chooseFilter(next) {
    setFilter(next); setFailure(''); focusSearch()
  }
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
            <p className="tvo-lead" id="tvo-lead">{t('overviewLead')}</p>
          </div>
          <button type="button" className="tvo-esc" aria-label={t('overviewEsc')} onClick={function () { runtime.closeOverview() }}>Esc</button>
        </div>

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
                <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
              </button>
            : <kbd className="tvo-searchKbd" title={t('overviewOpen')}>{shortcutText}</kbd>}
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
          {query
            ? <div className="tvo-resultSummary" role="status">{fill(t('overviewFound'), { n: result.matchCount, m: result.contextCount })}</div>
            : <div className="tvo-runningSummary"><span className="tvo-runningDot" aria-hidden="true" />{runningCount + t('overviewRunningSuffix')}</div>}
        </div>

        <div className="tvo-body">
          <div className="tvo-listCol">
            <div className="tvo-colHead">
              <span>{t('overviewContextsLabel')}</span>
              <span className="tvo-colCount">{fill(t('overviewTagsCount'), { n: result.matchCount })}</span>
            </div>
            {result.groups.length === 0 ? (
              <div className="tvo-empty" role="status">
                <div className="tvo-emptyTitle">{counts.all === 0 ? t('overviewEmptyTitle') : t('overviewNoResultsTitle')}</div>
                <div className="tvo-emptyBody">{counts.all === 0 ? t('overviewEmptyBody') : t('overviewNoResultsBody')}</div>
              </div>
            ) : (
              <div className="tvo-groups" id="tvo-listbox" role="listbox" aria-label={t('overviewSearchLabel')} ref={listRef}>
                {result.groups.map(function (group, groupIndex) {
                  const groupSelected = !!selectedEntry && selectedEntry.contextKey === group.key
                  return (
                    <div className="tvo-group" key={group.key} role="group" data-selected={groupSelected ? 'true' : 'false'}>
                      <div className="tvo-groupHead">
                        <span className="tvo-contextBadge">{group.badge}</span>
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
                              {selected ? <span className="tvo-itemEnter" aria-hidden="true"><ChevronEnterIcon /></span> : null}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {failure ? <div className="tvo-failure" role="alert">{failure}</div> : null}
          </div>

          <aside className="tvo-preview" aria-label={t('overviewPreviewSelected')}>
            <PreviewPane entry={selectedEntry} activeContextKey={data.activeContextKey} query={query.trim()} t={t} />
            {selectedEntry ? (
              <button type="button" className="tvo-openBtn" onClick={openSelected}>
                <span>{query.trim() ? t('overviewOpenSwitch') : t('overviewOpenTag')}</span><ChevronEnterIcon />
              </button>
            ) : null}
          </aside>
        </div>

        <div className="tvo-foot">
          <div className="tvo-footKeys">
            <kbd>↑</kbd><kbd>↓</kbd><span>{t('overviewKeysMove')}</span>
            <kbd>Enter</kbd><span>{query.trim() ? t('overviewEnterSwitch') : t('overviewEnter')}</span>
            <kbd>Esc</kbd><span>{t('overviewEsc')}</span>
          </div>
          <div className="tvo-footNote">{query.trim() ? t('overviewFooterNoteSearch') : t('overviewFooterNote')}</div>
        </div>
      </div>
    </div>
  )
}

function OverviewRoot({ runtime, t, shortcutCatalog }) {
  const overview = useSyncExternalStore(runtime.subscribeOverview, runtime.getOverviewSnapshot)
  if (!overview || !overview.open) return null
  const content = <OverviewDialog runtime={runtime} data={overview} t={t} shortcutCatalog={shortcutCatalog} />
  return createPortal(content, document.body)
}

export function WorkbenchOverviewSlot(props) {
  if (!props || !props.tabWorkspaceRuntime) return null
  const runtime = props.tabWorkspaceRuntime
  const t = typeof props.t === 'function' ? props.t : function (key) { return key }
  return <OverviewRoot runtime={runtime} t={t} shortcutCatalog={props.shortcutCatalog || null} />
}
