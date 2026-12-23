/**
 * React views for context-scoped tabs.
 *
 * - OverlayBar renders a plugin-owned strip above global-panel content and when
 *   a conversation context is showing an added child.
 * - ConversationHeaderActions is registered in DSH's native session header
 *   actions slot: it adds only child chips and the + control; the native title,
 *   PTC chip, tools and secondary view nav remain DSH-owned.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import css from './styles.css';
import { en } from './i18n.js';
import { BASE_TAB } from './state.js';

const h = React.createElement;
const { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = React;

class IconBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() {}
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

class SlotBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { try { console.error('[dsh-tab-workspace] view disabled after an unexpected error', error); } catch (ignored) {} }
  render() { return this.state.failed ? null : this.props.children; }
}

function PlusIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M8 3.25v9.5M3.25 8h9.5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }));
}
function CloseIcon() {
  return h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M2 2l6 6M8 2L2 8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }));
}
function ChatIcon() {
  return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M2.5 3.8c0-.7.6-1.3 1.3-1.3h8.4c.7 0 1.3.6 1.3 1.3v5.9c0 .7-.6 1.3-1.3 1.3H7.4L4 13.3V11h-.2c-.7 0-1.3-.6-1.3-1.3V3.8Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' }));
}
function RunningIcon() {
  return h('svg', { className: 'dsh-tabw-spinner', width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 8, cy: 8, r: 5.25, stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.22 }),
    h('path', { d: 'M8 2.75a5.25 5.25 0 0 1 5.25 5.25', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }));
}
function OverviewIcon() {
  return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 2.2, y: 2.6, width: 11.6, height: 3.1, rx: 1.1, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('rect', { x: 2.2, y: 6.9, width: 11.6, height: 3.1, rx: 1.1, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'M3.1 12.2h6.2M3.1 13.8h3.9', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }));
}
function ReopenIcon() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M3 6.1A5.25 5.25 0 1 1 3.3 10.6M3 2.75v3.5h3.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }));
}
function GenericIcon() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 2.25, y: 3, width: 11.5, height: 10, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'M2.5 6.25h11', stroke: 'currentColor', strokeWidth: 1.3 }));
}
function TerminalIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 2.25, y: 2.8, width: 11.5, height: 10.4, rx: 2.4, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'm4.8 6 1.8 1.6L4.8 9.2M8 9.3h3.1', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }));
}
function BrowserIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 8, cy: 8, r: 5.6, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('ellipse', { cx: 8, cy: 8, rx: 2.7, ry: 5.6, stroke: 'currentColor', strokeWidth: 1.1 }),
    h('path', { d: 'M2.4 8h11.2', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }));
}

function renderIcon(icon, label, isActive, size) {
  const fallback = h(GenericIcon, null);
  if (!icon) return fallback;
  return h(IconBoundary, { fallback: fallback }, h(icon, { size: size, active: !!isActive }));
}

function labelOf(snapshot, child, metadata, t) {
  if (child.kind === 'terminal') return t('terminalTab');
  if (child.kind === 'browser') return t('browserTab');
  const meta = metadata.get(child.panelId);
  return meta && meta.label ? meta.label : child.panelId;
}

function iconForChild(child, metadata, t, active, size) {
  if (child.kind === 'terminal') return h(TerminalIcon, null);
  if (child.kind === 'browser') return h(BrowserIcon, null);
  const meta = metadata.get(child.panelId);
  return renderIcon(meta && meta.icon, labelOf({}, child, metadata, t), active, size);
}

function rootMeta(snapshot, metadata, t) {
  if (snapshot.contextKind === 'panel') {
    const meta = metadata.get(snapshot.contextId);
    return { label: snapshot.rootLabel || (meta && meta.label) || snapshot.contextId || '', icon: (meta && meta.icon) || snapshot.rootIcon || null };
  }
  return { label: snapshot.rootLabel || t('conversation'), icon: null };
}

/* ------------------------------ picker menu ------------------------------ */
function PickerMenu({ runtime, t, onClose, buttonRef, onCreated }) {
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [shellState, setShellState] = useState({ phase: 'idle', shells: [], selectedShell: undefined });
  const [portalStyle, setPortalStyle] = useState({ position: 'fixed', left: -9999, top: -9999, right: 'auto' });
  const pickerRef = useRef(null);
  const menuRef = useRef(null);
  const shellMenuRef = useRef(null);
  const shellToggleRef = useRef(null);
  const shellRequestRef = useRef(null);
  const shellRequestSequence = useRef(0);
  const shellMenuOpenRef = useRef(false);
  shellMenuOpenRef.current = shellMenuOpen;

  function abortShellRequest() {
    shellRequestSequence.current += 1;
    const pending = shellRequestRef.current; shellRequestRef.current = null;
    if (pending) { try { pending.abort(); } catch (error) {} }
  }
  function closeShellMenu(restoreFocus) {
    abortShellRequest(); setShellMenuOpen(false);
    setShellState({ phase: 'idle', shells: [], selectedShell: undefined });
    if (restoreFocus && shellToggleRef.current) shellToggleRef.current.focus();
  }
  function loadShellChoices() {
    abortShellRequest();
    const sequence = shellRequestSequence.current;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    shellRequestRef.current = controller;
    setShellState({ phase: 'loading', shells: [], selectedShell: undefined });
    let request;
    try { request = runtime.loadNativeShells(controller ? controller.signal : undefined); } catch (error) { request = Promise.reject(error); }
    Promise.resolve(request).then(function (result) {
      if (shellRequestSequence.current !== sequence) return;
      shellRequestRef.current = null;
      setShellState({ phase: 'ready', shells: result && Array.isArray(result.shells) ? result.shells.slice() : [], selectedShell: result ? result.selectedShell : undefined });
    }, function () {
      if (shellRequestSequence.current !== sequence) return;
      shellRequestRef.current = null;
      setShellState({ phase: 'failed', shells: [], selectedShell: undefined });
    });
  }
  function toggleShellMenu() { if (shellMenuOpenRef.current) closeShellMenu(false); else { setShellMenuOpen(true); loadShellChoices(); } }
  function notifyCreated() { if (typeof onCreated === 'function') onCreated(); }
  function chooseShell(shellPath) {
    if (!runtime.openNativeAction('terminal', { shellPath: shellPath })) return false;
    abortShellRequest(); setShellMenuOpen(false); notifyCreated(); onClose(); return true;
  }
  function openNative(kind) { if (!runtime.openNativeAction(kind)) return; abortShellRequest(); setShellMenuOpen(false); notifyCreated(); onClose(); }

  function updatePortalPosition() {
    const anchor = buttonRef && buttonRef.current;
    if (!anchor || typeof anchor.getBoundingClientRect !== 'function') return;
    const view = anchor.ownerDocument && anchor.ownerDocument.defaultView ? anchor.ownerDocument.defaultView : (typeof window !== 'undefined' ? window : null);
    if (!view) return;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(280, Math.max(180, view.innerWidth - 16));
    const left = Math.max(8, Math.min(rect.left, view.innerWidth - width - 8));
    const top = Math.max(8, Math.min(rect.bottom + 4, view.innerHeight - 120));
    const maxHeight = Math.max(120, Math.min(440, view.innerHeight - top - 8));
    setPortalStyle(function (previous) {
      if (previous.left === left && previous.top === top && previous.width === width && previous.maxHeight === maxHeight) return previous;
      return { position: 'fixed', left: left, top: top, width: width, right: 'auto', maxHeight: maxHeight };
    });
  }

  // DSH's title-adjacent header action row is overflow:clip with a mask. The picker must
  // escape that clip, so it is portaled to document.body and anchored to the + rect.
  useLayoutEffect(function () {
    updatePortalPosition();
    const anchor = buttonRef && buttonRef.current;
    const view = anchor && anchor.ownerDocument && anchor.ownerDocument.defaultView ? anchor.ownerDocument.defaultView : (typeof window !== 'undefined' ? window : null);
    if (!view || typeof view.addEventListener !== 'function') return undefined;
    view.addEventListener('resize', updatePortalPosition);
    view.addEventListener('scroll', updatePortalPosition, true);
    return function () { view.removeEventListener('resize', updatePortalPosition); view.removeEventListener('scroll', updatePortalPosition, true); };
  }, []);

  useEffect(function () {
    const first = pickerRef.current && pickerRef.current.querySelector('.dsh-tabw-menuItem:not([aria-disabled="true"])');
    if (first && typeof first.focus === 'function') first.focus();
  }, []);

  useEffect(function () {
    function onPointerDown(event) {
      const picker = pickerRef.current; const anchor = buttonRef && buttonRef.current;
      if (picker && picker.contains(event.target)) return;
      if (anchor && anchor.contains(event.target)) return;
      onClose();
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return function () { document.removeEventListener('pointerdown', onPointerDown, true); };
  }, [onClose, buttonRef]);

  useEffect(function () {
    function onKeyDown(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation();
      if (shellMenuOpenRef.current) { closeShellMenu(true); return; }
      onClose(); if (buttonRef && buttonRef.current) buttonRef.current.focus();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return function () { document.removeEventListener('keydown', onKeyDown, true); };
  }, [onClose, buttonRef]);

  useEffect(function () {
    if (!shellMenuOpen) return undefined;
    const menu = shellMenuRef.current; if (!menu) return undefined;
    let target = null;
    if (shellState.phase === 'ready' && shellState.shells.length > 0) {
      const choices = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-shellChoice'));
      target = choices.find(function (item) { return item.getAttribute('data-selected') === 'true'; }) || choices[0];
    } else if (shellState.phase === 'failed') target = menu.querySelector('.dsh-tabw-shellRetry');
    if (target && typeof target.focus === 'function') target.focus();
    return undefined;
  }, [shellMenuOpen, shellState.phase, shellState.shells]);

  useEffect(function () { return function () { abortShellRequest(); }; }, []);

  function onMenuKeyDown(event) {
    const picker = pickerRef.current; if (!picker) return;
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-tabw-shellMenu')) return;
    const items = Array.prototype.slice.call(picker.querySelectorAll('.dsh-tabw-menuItem:not([aria-disabled="true"]), .dsh-tabw-shellToggle:not([aria-disabled="true"])'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement); let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = items.length - 1; else return;
    event.preventDefault(); items[next].focus();
  }

  function onShellMenuKeyDown(event) {
    const menu = shellMenuRef.current; if (!menu) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeShellMenu(true); return; }
    const items = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-shellChoice, .dsh-tabw-shellRetry'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement); let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = items.length - 1; else return;
    event.preventDefault(); event.stopPropagation(); items[next].focus();
  }

  const metadata = runtime.getCatalog().metadata;
  const atLimit = snapshot.children.length >= snapshot.maxChildren;
  const nativeAtLimit = snapshot.liveNativeCount >= snapshot.maxLiveNative;
  const nativeActions = snapshot.nativeActions || [];
  const terminalAction = nativeActions.find(function (action) { return action.kind === 'terminal'; });
  const browserAction = nativeActions.find(function (action) { return action.kind === 'browser'; });
  const hasNative = nativeActions.length > 0;
  const hasClosed = runtime.hasClosedTab();
  const panelRows = runtime.getCatalog().panelMetadata.filter(function (item) { return !(snapshot.contextKind === 'panel' && item.id === snapshot.contextId); });

  const reopenRow = hasClosed ? h('button', { key: 'reopen', type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem', onClick: function () { if (runtime.reopenClosedTab()) { notifyCreated(); onClose(); } } },
    h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, h(ReopenIcon, null)),
    h('span', { className: 'dsh-tabw-menuLabel' }, t('reopenClosed'))) : null;

  const nativeRows = [];
  if (terminalAction) {
    const keys = terminalAction.keys || [];
    const disabled = atLimit || nativeAtLimit;
    nativeRows.push(h('div', {
      key: 'native-terminal', className: 'dsh-tabw-actionRow', role: 'group', 'data-dsh-tabw-native': 'terminal',
      onClick: function (event) { if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-tabw-shellToggle')) return; openNative('terminal'); }
    },
      h('button', { type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem dsh-tabw-actionMain', 'data-dsh-tabw-action': 'new-terminal', 'aria-disabled': disabled ? 'true' : undefined, 'aria-keyshortcuts': terminalAction.aria, onClick: function (event) { event.stopPropagation(); openNative('terminal'); } },
        h('span', { className: 'dsh-tabw-icon dsh-tabw-actionIcon', 'aria-hidden': 'true' }, h(TerminalIcon, null)),
        h('span', { className: 'dsh-tabw-menuLabel' }, t('newTerminal'))),
      terminalAction.hasShellMenu ? h('button', { key: 'shell-toggle', type: 'button', role: 'menuitem', ref: shellToggleRef, className: 'dsh-tabw-shellToggle', 'data-dsh-tabw-action': 'choose-shell', 'aria-disabled': disabled ? 'true' : undefined, 'aria-label': t('chooseShell'), title: t('chooseShell'), 'aria-haspopup': 'menu', 'aria-expanded': shellMenuOpen ? 'true' : 'false', 'aria-controls': shellMenuOpen ? 'dsh-tabw-shell-menu' : undefined, onClick: function (event) { event.stopPropagation(); if (!disabled) toggleShellMenu(); } }, h('span', { className: 'dsh-tabw-shellCaret', 'aria-hidden': 'true' }, '⌄')) : null,
      keys.length > 0 ? h('span', { key: 'terminal-shortcut', className: 'dsh-tabw-shortcut', 'aria-hidden': 'true' }, keys.join('')) : null));
  }
  let shellMenuNode = null;
  if (terminalAction && terminalAction.hasShellMenu && shellMenuOpen) {
    const shellChildren = [];
    if (shellState.phase === 'loading') shellChildren.push(h('div', { key: 'loading', className: 'dsh-tabw-shellStatus', role: 'status' }, t('shellLoading')));
    else if (shellState.phase === 'failed') {
      shellChildren.push(h('div', { key: 'failed', className: 'dsh-tabw-shellStatus', role: 'alert' }, t('shellLoadFailed')));
      shellChildren.push(h('button', { key: 'retry', type: 'button', role: 'menuitem', className: 'dsh-tabw-shellRetry', onClick: function (event) { event.stopPropagation(); loadShellChoices(); } }, t('retry')));
    } else if (shellState.phase === 'ready' && shellState.shells.length === 0) shellChildren.push(h('div', { key: 'empty', className: 'dsh-tabw-shellStatus', role: 'status' }, t('shellEmpty')));
    else if (shellState.phase === 'ready') {
      shellState.shells.forEach(function (shell, index) {
        const selected = shell && shell.path === shellState.selectedShell;
        shellChildren.push(h('button', { key: shell && shell.path ? shell.path : String(index), type: 'button', role: 'menuitemradio', 'aria-checked': selected ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false', 'data-shell-path': shell && shell.path ? shell.path : undefined, className: 'dsh-tabw-shellChoice', onClick: function (event) { event.stopPropagation(); if (shell && typeof shell.path === 'string') chooseShell(shell.path); } },
          h('span', { className: 'dsh-tabw-shellName' }, shell && (shell.name || shell.path) ? (shell.name || shell.path) : ''),
          selected ? h('span', { className: 'dsh-tabw-shellCheck', 'aria-hidden': 'true' }, '✓') : null));
      });
    }
    shellMenuNode = h('div', { key: 'shell-menu', id: 'dsh-tabw-shell-menu', ref: shellMenuRef, className: 'dsh-tabw-shellMenu', role: 'menu', 'aria-label': t('chooseShell'), onKeyDown: onShellMenuKeyDown, onClick: function (event) { event.stopPropagation(); } }, shellChildren);
  }
  if (shellMenuNode) nativeRows.push(shellMenuNode);
  if (browserAction) {
    const keys = browserAction.keys || []; const disabled = atLimit || nativeAtLimit;
    nativeRows.push(h('button', { key: 'native-browser', type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem dsh-tabw-nativeBrowser', 'data-dsh-tabw-action': 'new-browser', 'aria-disabled': disabled ? 'true' : undefined, 'aria-keyshortcuts': browserAction.aria, onClick: function (event) { event.stopPropagation(); openNative('browser'); } },
      h('span', { className: 'dsh-tabw-icon dsh-tabw-actionIcon', 'aria-hidden': 'true' }, h(BrowserIcon, null)),
      h('span', { className: 'dsh-tabw-menuLabel' }, t('newBrowser')),
      keys.length > 0 ? h('span', { className: 'dsh-tabw-shortcut', 'aria-hidden': 'true' }, keys.join('')) : null));
  }
  const menuRows = panelRows.map(function (item) {
    const isOpen = snapshot.children.some(function (child) { return child.kind === 'panel' && child.panelId === item.id; });
    return h('button', { key: item.id, type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem', 'aria-disabled': atLimit && !isOpen ? 'true' : undefined, onClick: function () { if (runtime.openPanelChild(item.id)) { notifyCreated(); onClose(); } } },
      h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, renderIcon(item.icon, item.label, false, 14)),
      h('span', { className: 'dsh-tabw-menuLabel' }, item.label),
      isOpen ? h('span', { className: 'dsh-tabw-menuState' }, t('opened')) : null);
  });
  const children = [
    h('p', { key: 'heading', className: 'dsh-tabw-pickerHeading' }, t('pickerHeading')),
    h('p', { key: 'hint', className: 'dsh-tabw-pickerHint' }, t(hasNative ? 'pickerHintWithNative' : 'pickerHint'))
  ];
  if (reopenRow) { children.push(reopenRow); children.push(h('div', { key: 'sep-reopen', className: 'dsh-tabw-menuSeparator', role: 'separator' })); }
  if (hasNative) {
    children.push(h('p', { key: 'native-heading', id: 'dsh-tabw-native-heading', className: 'dsh-tabw-menuSection' }, t('nativeGroup')));
    children.push(h('div', { key: 'native-group', className: 'dsh-tabw-nativeGroup', role: 'group', 'aria-labelledby': 'dsh-tabw-native-heading' }, nativeRows));
    if (menuRows.length > 0) children.push(h('div', { key: 'sep-native', className: 'dsh-tabw-menuSeparator', role: 'separator' }));
  }
  if (menuRows.length > 0) children.push.apply(children, menuRows);
  else if (!hasNative) children.push(h('div', { key: 'empty', className: 'dsh-tabw-menuEmpty' }, t('emptyPicker')));
  if (atLimit) children.push(h('p', { key: 'limit', className: 'dsh-tabw-menuLimit', role: 'status' }, t('limitReached')));
  else if (nativeAtLimit && hasNative) children.push(h('p', { key: 'native-limit', className: 'dsh-tabw-menuLimit', role: 'status' }, t('nativeLimitReached')));
  const picker = h('div', { id: 'dsh-tabw-picker', ref: pickerRef, className: 'dsh-tabw-picker', role: 'menu', 'aria-label': t('pickerHeading'), style: portalStyle, onKeyDown: onMenuKeyDown }, children);
  if (typeof document !== 'undefined' && document.body) return createPortal(picker, document.body);
  return picker;
}

function PlusControl({ runtime, t, variant, onCreated }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const onClose = React.useCallback(function () { setOpen(false); }, []);
  const created = function () { if (typeof onCreated === 'function') onCreated(); };
  return h('div', { className: 'dsh-tabw-actions' + (variant === 'header' ? ' dsh-tabw-headerActions' : ''), ref: null },
    h('button', {
      type: 'button', ref: buttonRef, className: 'dsh-tabw-add' + (variant === 'header' ? ' dsh-tabw-headerAdd' : ''),
      'data-dsh-tabw-add': '', 'aria-label': t('newTab'), title: t('newTab'),
      'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': open ? 'dsh-tabw-picker' : undefined,
      onClick: function () { setOpen(function (value) { return !value; }); }
    }, h(PlusIcon, null)),
    open ? h(PickerMenu, { runtime: runtime, t: t, onClose: onClose, buttonRef: buttonRef, onCreated: created }) : null);
}

/* ------------------------------ overlay strip ------------------------------ */
function OverlayBar({ runtime, t }) {
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
  const allTabs = [BASE_TAB].concat(snapshot.children.map(function (child) { return child.id; }));
  const currentActive = snapshot.active;
  const [tabMenu, setTabMenu] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const barRef = useRef(null);
  const scrollRef = useRef(null);
  const tabMenuRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const catalog = runtime.getCatalog();
  const metadata = catalog.metadata;
  const root = rootMeta(snapshot, metadata, t);
  const hasClosed = runtime.hasClosedTab();

  function metaFor(id) {
    if (id === BASE_TAB) return root;
    const child = snapshot.children.find(function (item) { return item.id === id; });
    if (!child) return { label: id, icon: null };
    return { label: labelOf(snapshot, child, metadata, t), icon: null };
  }
  function tabButtonFor(id) {
    const scroller = scrollRef.current; if (!scroller) return null;
    const buttons = scroller.querySelectorAll('.dsh-tabw-select');
    for (let i = 0; i < buttons.length; i += 1) {
      const wrapper = buttons[i].closest('.dsh-tabw-tab');
      if (wrapper && wrapper.getAttribute('data-dsh-tabw-tab') === id) return buttons[i];
    }
    return null;
  }
  function runAndFocus(action) {
    const before = runtime.getSnapshot().revision;
    action();
    const after = runtime.getSnapshot();
    if (after.revision !== before) pendingFocusRef.current = after.active;
  }
  function closeTabWithFocus(id) { if (id === BASE_TAB) return; runAndFocus(function () { runtime.closeTab(id); }); }

  useLayoutEffect(function () {
    const bar = barRef.current; if (!bar) return undefined;
    let disposed = false; let raf = 0; let centerEl = null; let frameEl = null;
    let resizeObserver = null; let mutationObserver = null; let retryTimer = 0; let retries = 0;
    function schedule() { if (disposed || raf !== 0) return; raf = window.requestAnimationFrame(measure); }
    function scheduleRetry() { if (disposed || retryTimer !== 0 || retries >= 80) return; retries += 1; retryTimer = window.setTimeout(function () { retryTimer = 0; measure(); }, 250); }
    function measure() {
      raf = 0; if (disposed) return;
      const frame = frameOfOverlay(bar); if (!frame) { scheduleRetry(); return; }
      if (frame !== frameEl) {
        frameEl = frame;
        if (resizeObserver) resizeObserver.disconnect(); if (mutationObserver) mutationObserver.disconnect();
        if (typeof ResizeObserver === 'function') { resizeObserver = new ResizeObserver(schedule); try { resizeObserver.observe(frame, { box: 'border-box' }); } catch (error) { resizeObserver.observe(frame); } }
        if (typeof MutationObserver === 'function') { mutationObserver = new MutationObserver(schedule); mutationObserver.observe(frame, { attributes: true, attributeFilter: ['data-sidebar-collapsed', 'data-sidebar-drawer', 'data-rightbar-collapsed', 'data-rightbar-fullscreen'] }); }
        window.addEventListener('resize', schedule);
      }
      const center = findCenterColumn(frame, bar); if (!center) { scheduleRetry(); return; }
      retries = 0;
      if (center !== centerEl) {
        if (centerEl) centerEl.removeAttribute('data-dsh-tabw-center');
        centerEl = center; centerEl.setAttribute('data-dsh-tabw-center', 'true');
        if (resizeObserver) { try { resizeObserver.observe(center, { box: 'border-box' }); } catch (error) { resizeObserver.observe(center); } }
      }
      let leading = 0; try { leading = Number.parseFloat(window.getComputedStyle(frame).getPropertyValue('--dsh-frame-leading-clearance')) || 0; } catch (error) { leading = 0; }
      const rect = center.getBoundingClientRect();
      bar.style.left = rect.left + 'px'; bar.style.top = rect.top + 'px'; bar.style.width = rect.width + 'px';
      bar.style.paddingLeft = Math.max(8, leading) + 'px'; bar.setAttribute('data-placed', 'true');
    }
    measure();
    return function () {
      disposed = true; if (raf !== 0) window.cancelAnimationFrame(raf); if (retryTimer !== 0) window.clearTimeout(retryTimer);
      if (resizeObserver) resizeObserver.disconnect(); if (mutationObserver) mutationObserver.disconnect();
      window.removeEventListener('resize', schedule);
      if (centerEl) centerEl.removeAttribute('data-dsh-tabw-center');
      bar.removeAttribute('data-placed');
    };
  }, []);

  useEffect(function () {
    const scroller = scrollRef.current; if (!scroller) return;
    const el = scroller.querySelector('.dsh-tabw-tab[data-active="true"]'); if (!el) return;
    const rect = el.getBoundingClientRect(); const box = scroller.getBoundingClientRect();
    if (rect.left < box.left) scroller.scrollLeft -= (box.left - rect.left) + 8;
    else if (rect.right > box.right) scroller.scrollLeft += (rect.right - box.right) + 8;
  }, [currentActive, snapshot.children.length]);

  useEffect(function () {
    const id = pendingFocusRef.current; if (id === null) return; pendingFocusRef.current = null;
    const target = tabButtonFor(id); if (target) target.focus();
  }, [snapshot.revision]);

  function onTabKeyDown(event, id) {
    const count = allTabs.length; const index = allTabs.indexOf(id); if (index === -1) return;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % count; else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = count - 1;
    else if (event.key === 'Delete' || event.key === 'Backspace') { if (id !== BASE_TAB) { event.preventDefault(); closeTabWithFocus(id); } return; } else return;
    event.preventDefault(); const targetId = allTabs[next]; runtime.chooseTab(targetId);
    const list = scrollRef.current ? scrollRef.current.querySelectorAll('.dsh-tabw-select') : [];
    const target = list[next]; if (target && typeof target.focus === 'function') target.focus();
  }

  function onContextMenuKeyDown(event) {
    const menu = tabMenuRef.current; if (!menu) return;
    const items = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-contextItem')); if (!items.length) return;
    const index = items.indexOf(document.activeElement); let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length; else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = items.length - 1; else return;
    event.preventDefault(); items[next].focus();
  }

  useEffect(function () {
    if (!tabMenu) return undefined;
    function onPointerDown(event) { const menu = tabMenuRef.current; if (menu && !menu.contains(event.target)) setTabMenu(null); }
    function onKeyDown(event) { if (event.key === 'Escape') { event.stopPropagation(); setTabMenu(null); const target = tabButtonFor(tabMenu.id); if (target) target.focus(); } }
    function onBlur() { setTabMenu(null); }
    document.addEventListener('pointerdown', onPointerDown, true); document.addEventListener('keydown', onKeyDown, true); window.addEventListener('blur', onBlur);
    const first = tabMenuRef.current && tabMenuRef.current.querySelector('.dsh-tabw-contextItem'); if (first) first.focus();
    return function () { document.removeEventListener('pointerdown', onPointerDown, true); document.removeEventListener('keydown', onKeyDown, true); window.removeEventListener('blur', onBlur); };
  }, [tabMenu]);

  const tabNodes = allTabs.map(function (id) {
    const isRoot = id === BASE_TAB;
    const child = isRoot ? null : snapshot.children.find(function (item) { return item.id === id; });
    if (!isRoot && !child) return null;
    const isActive = id === currentActive;
    const isRunning = isRoot && runtime.isTabRunning(id);
    const meta = metaFor(id); const label = meta.label || id;
    const iconNode = isRunning ? h(RunningIcon, null) : (isRoot ? (snapshot.contextKind === 'conversation' ? h(ChatIcon, null) : renderIcon(meta.icon, label, isActive, 14)) : iconForChild(child, metadata, t, isActive, 14));
    return h('div', {
      key: id, className: 'dsh-tabw-tab', 'data-dsh-tabw-tab': id, 'data-active': isActive ? 'true' : 'false', 'data-running': isRunning ? 'true' : undefined, 'data-pinned': isRoot ? 'true' : undefined, 'data-dragging': draggingId === id ? 'true' : undefined, 'data-drop': dropTarget && dropTarget.id === id ? (dropTarget.after ? 'after' : 'before') : undefined, role: 'presentation', draggable: !isRoot,
      onContextMenu: isRoot ? function (event) { event.preventDefault(); } : function (event) {
        event.preventDefault();
        let x = event.clientX; let y = event.clientY;
        if (event.button !== 2 && x === 0 && y === 0) { const rect = event.currentTarget.getBoundingClientRect(); x = rect.left + 8; y = rect.bottom + 4; }
        const maxX = Math.max(8, window.innerWidth - 232); const maxY = Math.max(8, window.innerHeight - 188);
        setTabMenu({ id: id, x: Math.max(8, Math.min(x, maxX)), y: Math.max(8, Math.min(y, maxY)) });
      },
      onDragStart: function (event) { if (isRoot) { event.preventDefault(); return; } setTabMenu(null); setDraggingId(id); try { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); } catch (error) {} },
      onDragEnd: function () { setDraggingId(null); setDropTarget(null); },
      onDragOver: function (event) { if (draggingId === null || draggingId === id) return; event.preventDefault(); try { event.dataTransfer.dropEffect = 'move'; } catch (error) {} const rect = event.currentTarget.getBoundingClientRect(); const after = isRoot ? false : event.clientX > rect.left + rect.width / 2; if (!dropTarget || dropTarget.id !== id || dropTarget.after !== after) setDropTarget({ id: id, after: after }); },
      onDrop: function (event) { if (draggingId === null || draggingId === id) return; event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); const after = isRoot ? false : event.clientX > rect.left + rect.width / 2; const movingId = draggingId; setDraggingId(null); setDropTarget(null); runtime.reorderTab(movingId, id, after); }
    },
      h('button', { type: 'button', role: 'tab', className: 'dsh-tabw-select', 'aria-selected': isActive, 'aria-busy': isRunning ? 'true' : undefined, tabIndex: isActive ? 0 : -1, title: isRunning ? label + ' · ' + t('running') : label, onClick: function () { if (!isActive) runtime.chooseTab(id); }, onKeyDown: function (event) { onTabKeyDown(event, id); }, onAuxClick: function (event) { if (event.button === 1 && !isRoot) { event.preventDefault(); closeTabWithFocus(id); } } },
        h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, iconNode),
        h('span', { className: 'dsh-tabw-label' }, label),
        isRunning ? h('span', { className: 'dsh-tabw-sr' }, t('running')) : null),
      isRoot ? null : h('button', { type: 'button', className: 'dsh-tabw-close', tabIndex: isActive ? 0 : -1, 'aria-label': t('closeTab') + ': ' + label, title: t('closeTab'), onClick: function (event) { event.stopPropagation(); closeTabWithFocus(id); } }, h(CloseIcon, null)));
  }).filter(Boolean);

  const menuId = tabMenu && snapshot.children.some(function (child) { return child.id === tabMenu.id; }) ? tabMenu.id : null;
  const contextItems = [];
  if (menuId !== null) {
    const index = snapshot.children.findIndex(function (child) { return child.id === menuId; });
    contextItems.push({ key: 'close', label: t('closeTab'), run: function () { runtime.closeTab(menuId); } });
    if (snapshot.children.some(function (child) { return child.id !== menuId; })) contextItems.push({ key: 'closeOthers', label: t('closeOthers'), run: function () { runtime.closeOtherTabs(menuId); } });
    if (index < snapshot.children.length - 1) contextItems.push({ key: 'closeRight', label: t('closeRight'), run: function () { runtime.closeRightTabs(menuId); } });
    if (hasClosed) contextItems.push({ key: 'reopen', label: t('reopenClosed'), run: function () { runtime.reopenClosedTab(); } });
  }
  const contextMenu = tabMenu && contextItems.length > 0 ? h('div', { className: 'dsh-tabw-contextMenu', role: 'menu', ref: tabMenuRef, 'aria-label': t('tabMenuLabel'), style: { left: tabMenu.x + 'px', top: tabMenu.y + 'px' }, onKeyDown: onContextMenuKeyDown }, contextItems.map(function (item) {
    return h('button', { key: item.key, type: 'button', role: 'menuitem', className: 'dsh-tabw-contextItem', 'data-dsh-tabw-action': item.key, onClick: function () { setTabMenu(null); runAndFocus(item.run); } }, item.label);
  })) : null;

  return h(React.Fragment, null,
    h('style', null, css),
    h('div', { className: 'dsh-tabw-bar', ref: barRef, 'data-dsh-tabw-bar': '', 'data-context-kind': snapshot.contextKind || '' },
      h('div', { className: 'dsh-tabw-scroll', role: 'tablist', 'aria-label': t('tabsLabel'), ref: scrollRef }, tabNodes),
      h(PlusControl, { runtime: runtime, t: t, variant: 'overlay', onCreated: function () { pendingFocusRef.current = runtime.getSnapshot().active; } }),
      typeof runtime.openOverview === 'function' ? h('button', {
        type: 'button', className: 'dsh-tabw-overviewBtn', 'data-dsh-tabw-overview': '',
        title: t('overviewOpenHint') + ' · ' + (typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(String(navigator.platform || '')) ? '⌘ ⇧ K' : 'Ctrl ⇧ K'), 'aria-label': t('overviewOpen'),
        onClick: function () { runtime.openOverview(); }
      }, h(OverviewIcon)) : null
    ),
    contextMenu);
}

function findCenterColumn(frame, anchor) {
  if (!frame) return null;
  if (typeof frame.querySelector === 'function') { const panel = frame.querySelector('[data-global-panel]'); if (panel && panel.parentElement && panel.parentElement !== frame) return panel.parentElement; }
  const view = frame.ownerDocument && frame.ownerDocument.defaultView ? frame.ownerDocument.defaultView : (typeof window !== 'undefined' ? window : null);
  if (!view) return null;
  const children = frame.children || [];
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i]; if (child === anchor) continue; if (anchor && typeof child.contains === 'function' && child.contains(anchor)) continue;
    let style; try { style = view.getComputedStyle(child); } catch (error) { continue; }
    if (style.gridColumnStart === '2' && style.gridRowStart === '1') return child;
  }
  return null;
}
function frameOfOverlay(bar) {
  if (!bar || typeof bar.closest !== 'function') return null;
  const overlay = bar.closest('[data-shell-overlay]'); return overlay ? overlay.parentElement : null;
}

/* ------------------------- native conversation header ------------------------- */
function ConversationHeaderChild({ runtime, t, snapshot, child, metadata }) {
  const label = labelOf(snapshot, child, metadata, t);
  return h('div', { className: 'dsh-tabw-tab dsh-tabw-headerTab', 'data-dsh-tabw-tab': child.id, 'data-active': snapshot.active === child.id ? 'true' : 'false', role: 'presentation' },
    h('button', { type: 'button', role: 'tab', className: 'dsh-tabw-select', 'aria-selected': snapshot.active === child.id, tabIndex: -1, title: label, onClick: function () { runtime.chooseTab(child.id); } },
      h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, iconForChild(child, metadata, t, false, 14)),
      h('span', { className: 'dsh-tabw-label' }, label)),
    h('button', { type: 'button', className: 'dsh-tabw-close', tabIndex: -1, 'aria-label': t('closeTab') + ': ' + label, title: t('closeTab'), onClick: function (event) { event.stopPropagation(); runtime.closeTab(child.id); } }, h(CloseIcon, null)));
}

function ConversationHeaderActionsInner({ tabWorkspaceRuntime: runtime, t, sessionId }) {
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
  if (!sessionId || snapshot.activeContextKey !== 'conversation:' + sessionId || snapshot.overlayVisible) return null;
  const metadata = runtime.getCatalog().metadata;
  const children = snapshot.children;
  return h(React.Fragment, null,
    h('style', null, css),
    h('div', { className: 'dsh-tabw-headerGroup', 'data-dsh-tabw-header-actions': '' },
      children.length > 0 ? h('div', { className: 'dsh-tabw-headerTabs', role: 'tablist', 'aria-label': t('tabsLabel') },
        children.map(function (child) { return h(ConversationHeaderChild, { key: child.id, runtime: runtime, t: t, snapshot: snapshot, child: child, metadata: metadata }); })) : null,
      h(PlusControl, { runtime: runtime, t: t, variant: 'header' })));
}

export function ConversationHeaderActions(props) {
  if (!props || !props.tabWorkspaceRuntime) return null;
  return h(SlotBoundary, null, h(ConversationHeaderActionsInner, props));
}

/** Slot entry for shell.overlay: only renders when a plugin-owned strip is needed. */
function TabWorkspaceRoot(props) {
  const runtime = props.tabWorkspaceRuntime;
  const t = typeof props.t === 'function' ? props.t : function (key) { return en[key] || key; };
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
  if (!snapshot.overlayVisible) return null;
  return h(OverlayBar, { runtime: runtime, t: t });
}
export function TabWorkspaceSlot(props) {
  if (!props || !props.tabWorkspaceRuntime) return null;
  return h(SlotBoundary, null, h(TabWorkspaceRoot, props));
}
