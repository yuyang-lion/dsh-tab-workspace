/**
 * React view for the tab strip. It only talks to the controller through the
 * runtime injected by the slot registration; layout discovery is delegated
 * to layout.js so the DOM assumptions stay in one place.
 */
import * as React from 'react';
import css from './styles.css';
import { en } from './i18n.js';
import { CONVERSATION } from './state.js';
import { findContentColumn, frameOfBar } from './layout.js';
import { nativeTabKind } from './native-tabs.js';

const h = React.createElement;
const { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = React;

class IconBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() {}
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

class SlotBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) {
    try { console.error('[dsh-tab-workspace] tab bar disabled after an unexpected error', error); } catch (ignored) {}
  }
  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function PlusIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M8 3.25v9.5M3.25 8h9.5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' })
  );
}
function CloseIcon() {
  return h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M2 2l6 6M8 2L2 8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })
  );
}
function ChatIcon() {
  return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M2.5 3.8c0-.7.6-1.3 1.3-1.3h8.4c.7 0 1.3.6 1.3 1.3v5.9c0 .7-.6 1.3-1.3 1.3H7.4L4 13.3V11h-.2c-.7 0-1.3-.6-1.3-1.3V3.8Z', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round' })
  );
}
function RunningIcon() {
  return h('svg', { className: 'dsh-tabw-spinner', width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 8, cy: 8, r: 5.25, stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.22 }),
    h('path', { d: 'M8 2.75a5.25 5.25 0 0 1 5.25 5.25', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' })
  );
}
function ReopenIcon() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M3 6.1A5.25 5.25 0 1 1 3.3 10.6M3 2.75v3.5h3.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' })
  );
}
function GenericIcon() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 2.25, y: 3, width: 11.5, height: 10, rx: 2, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'M2.5 6.25h11', stroke: 'currentColor', strokeWidth: 1.3 })
  );
}
function TerminalIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('rect', { x: 2.25, y: 2.8, width: 11.5, height: 10.4, rx: 2.4, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('path', { d: 'm4.8 6 1.8 1.6L4.8 9.2M8 9.3h3.1', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' })
  );
}
function BrowserIcon() {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('circle', { cx: 8, cy: 8, r: 5.6, stroke: 'currentColor', strokeWidth: 1.3 }),
    h('ellipse', { cx: 8, cy: 8, rx: 2.7, ry: 5.6, stroke: 'currentColor', strokeWidth: 1.1 }),
    h('path', { d: 'M2.4 8h11.2', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' })
  );
}

function renderIcon(icon, label, isActive, size) {
  const fallback = h(GenericIcon, null);
  if (!icon) return fallback;
  return h(IconBoundary, { fallback: fallback }, h(icon, { size: size, active: !!isActive }));
}

function TabWorkspaceBar(props) {
  const runtime = props.tabWorkspaceRuntime;
  const t = typeof props.t === 'function' ? props.t : function (key) { return en[key] || key; };
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
  const currentTabs = state.tabs;
  const currentActive = state.active;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tabMenu, setTabMenu] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [shellState, setShellState] = useState({ phase: 'idle', shells: [], selectedShell: undefined });

  const barRef = useRef(null);
  const scrollRef = useRef(null);
  const actionsRef = useRef(null);
  const addRef = useRef(null);
  const pickerRef = useRef(null);
  const tabMenuRef = useRef(null);
  const pendingFocusRef = useRef(null);
  const shellMenuRef = useRef(null);
  const shellToggleRef = useRef(null);
  const shellRequestRef = useRef(null);
  const shellRequestSequence = useRef(0);
  const shellMenuOpenRef = useRef(false);
  shellMenuOpenRef.current = shellMenuOpen;

  const catalog = runtime.getCatalog();
  const metadata = catalog.metadata;
  const panelMetadata = catalog.panelMetadata;
  const hasClosed = runtime.hasClosedTab();

  function metaFor(id) {
    if (id === CONVERSATION) return { label: t('conversation'), icon: null };
    const kind = nativeTabKind(id);
    if (kind) return { label: t(kind === 'terminal' ? 'terminalTab' : 'browserTab'), icon: null, kind: kind };
    return metadata.get(id) || { label: id, icon: null };
  }

  // Reserve exactly the strip height at the top of DSH's main content column,
  // anchored to the frame's overlay layer. Re-measure on layout changes.
  useLayoutEffect(function () {
    const bar = barRef.current;
    if (!bar) return undefined;
    let disposed = false;
    let raf = 0;
    let centerEl = null;
    let frameEl = null;
    let resizeObserver = null;
    let mutationObserver = null;
    let retryTimer = 0;
    let retries = 0;

    function schedule() {
      if (disposed || raf !== 0) return;
      raf = window.requestAnimationFrame(measure);
    }
    function scheduleRetry() {
      if (disposed || retryTimer !== 0 || retries >= 80) return;
      retries += 1;
      retryTimer = window.setTimeout(function () {
        retryTimer = 0;
        measure();
      }, 250);
    }
    function measure() {
      raf = 0;
      if (disposed) return;
      const frame = frameOfBar(bar);
      if (!frame) { scheduleRetry(); return; }
      if (frame !== frameEl) {
        frameEl = frame;
        if (resizeObserver) resizeObserver.disconnect();
        if (mutationObserver) mutationObserver.disconnect();
        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(schedule);
          try { resizeObserver.observe(frame, { box: 'border-box' }); } catch (error) { resizeObserver.observe(frame); }
        }
        if (typeof MutationObserver === 'function') {
          mutationObserver = new MutationObserver(schedule);
          mutationObserver.observe(frame, {
            attributes: true,
            attributeFilter: ['data-sidebar-collapsed', 'data-sidebar-drawer', 'data-rightbar-collapsed', 'data-rightbar-fullscreen']
          });
        }
        window.addEventListener('resize', schedule);
      }
      const center = findContentColumn(frame, bar);
      if (!center) { scheduleRetry(); return; }
      retries = 0;
      if (center !== centerEl) {
        if (centerEl) centerEl.removeAttribute('data-dsh-tabw-center');
        centerEl = center;
        centerEl.setAttribute('data-dsh-tabw-center', 'true');
        if (resizeObserver) {
          try { resizeObserver.observe(center, { box: 'border-box' }); } catch (error) { resizeObserver.observe(center); }
        }
      }
      let leading = 0;
      try { leading = Number.parseFloat(window.getComputedStyle(frame).getPropertyValue('--dsh-frame-leading-clearance')) || 0; } catch (error) { leading = 0; }
      const rect = center.getBoundingClientRect();
      bar.style.left = rect.left + 'px';
      bar.style.top = rect.top + 'px';
      bar.style.width = rect.width + 'px';
      bar.style.paddingLeft = Math.max(8, leading) + 'px';
      bar.setAttribute('data-placed', 'true');
    }
    measure();
    return function () {
      disposed = true;
      if (raf !== 0) window.cancelAnimationFrame(raf);
      if (retryTimer !== 0) window.clearTimeout(retryTimer);
      if (resizeObserver) resizeObserver.disconnect();
      if (mutationObserver) mutationObserver.disconnect();
      window.removeEventListener('resize', schedule);
      if (centerEl) centerEl.removeAttribute('data-dsh-tabw-center');
      bar.removeAttribute('data-placed');
    };
  }, []);

  // Reveal the active tab when tabs overflow horizontally.
  useEffect(function () {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const el = scroller.querySelector('.dsh-tabw-tab[data-active="true"]');
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    if (rect.left < box.left) scroller.scrollLeft -= (box.left - rect.left) + 8;
    else if (rect.right > box.right) scroller.scrollLeft += (rect.right - box.right) + 8;
  }, [currentActive, currentTabs.length]);

  // Focus handoff for actions that remove the element that owned focus.
  useEffect(function () {
    const id = pendingFocusRef.current;
    if (id === null) return;
    pendingFocusRef.current = null;
    const target = tabButtonFor(id);
    if (target) target.focus();
  }, [state.revision]);

  function tabButtonFor(id) {
    const scroller = scrollRef.current;
    if (!scroller) return null;
    const wrappers = scroller.querySelectorAll('.dsh-tabw-tab');
    for (let i = 0; i < wrappers.length; i += 1) {
      if (wrappers[i].getAttribute('data-dsh-tabw-tab') === id) {
        return wrappers[i].querySelector('.dsh-tabw-select');
      }
    }
    return null;
  }

  function runAndFocus(action) {
    const before = runtime.getSnapshot().revision;
    action();
    const after = runtime.getSnapshot();
    if (after.revision !== before) pendingFocusRef.current = after.active;
  }

  function closeTabWithFocus(id) {
    if (id === CONVERSATION || runtime.getSnapshot().tabs.indexOf(id) === -1) return;
    runAndFocus(function () { runtime.closeTab(id); });
  }

  function abortShellRequest() {
    shellRequestSequence.current += 1;
    const pending = shellRequestRef.current;
    shellRequestRef.current = null;
    if (pending) { try { pending.abort(); } catch (error) {} }
  }

  function closeShellMenu(restoreFocus) {
    abortShellRequest();
    setShellMenuOpen(false);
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
    try { request = runtime.loadNativeShells(controller ? controller.signal : undefined); }
    catch (error) { request = Promise.reject(error); }
    Promise.resolve(request).then(function (result) {
      if (shellRequestSequence.current !== sequence) return;
      shellRequestRef.current = null;
      setShellState({
        phase: 'ready',
        shells: result && Array.isArray(result.shells) ? result.shells.slice() : [],
        selectedShell: result ? result.selectedShell : undefined
      });
    }, function () {
      if (shellRequestSequence.current !== sequence) return;
      shellRequestRef.current = null;
      setShellState({ phase: 'failed', shells: [], selectedShell: undefined });
    });
  }

  function toggleShellMenu() {
    if (shellMenuOpenRef.current) { closeShellMenu(false); return; }
    setShellMenuOpen(true);
    loadShellChoices();
  }

  function chooseShell(shellPath) {
    if (!runtime.openNativeAction('terminal', { shellPath: shellPath })) return;
    abortShellRequest();
    setShellMenuOpen(false);
    setPickerOpen(false);
  }

  function openNative(kind) {
    if (!runtime.openNativeAction(kind)) return;
    abortShellRequest();
    setShellMenuOpen(false);
    setPickerOpen(false);
  }

  // Close the + launcher on outside press or Escape, and focus its first row on open.
  useEffect(function () {
    if (!pickerOpen) return undefined;
    function onPointerDown(event) {
      const root = actionsRef.current;
      if (root && !root.contains(event.target)) setPickerOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (shellMenuOpenRef.current) { closeShellMenu(true); return; }
        setPickerOpen(false);
        if (addRef.current) addRef.current.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    const first = pickerRef.current && pickerRef.current.querySelector('.dsh-tabw-menuItem');
    if (first) first.focus();
    return function () {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pickerOpen]);

  // A closed picker owns no shell request or submenu state.
  useEffect(function () {
    if (pickerOpen) return undefined;
    if (shellMenuOpenRef.current) {
      abortShellRequest();
      setShellMenuOpen(false);
      setShellState({ phase: 'idle', shells: [], selectedShell: undefined });
    }
    return undefined;
  }, [pickerOpen]);

  useEffect(function () {
    return function () { abortShellRequest(); };
  }, []);

  // Once shell discovery resolves, move focus to the remembered shell or retry.
  useEffect(function () {
    if (!shellMenuOpen) return;
    const menu = shellMenuRef.current;
    if (!menu) return;
    let target = null;
    if (shellState.phase === 'ready' && shellState.shells.length > 0) {
      const choices = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-shellChoice'));
      target = choices.find(function (item) { return item.getAttribute('data-selected') === 'true'; }) || choices[0];
    } else if (shellState.phase === 'failed') {
      target = menu.querySelector('.dsh-tabw-shellRetry');
    }
    if (target && typeof target.focus === 'function') target.focus();
  }, [shellMenuOpen, shellState.phase, shellState.shells]);

  // Tab context menu: outside press / Escape closes it; focus the first action on open.
  useEffect(function () {
    if (!tabMenu) return undefined;
    function onPointerDown(event) {
      const menu = tabMenuRef.current;
      if (menu && !menu.contains(event.target)) setTabMenu(null);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setTabMenu(null);
        const target = tabButtonFor(tabMenu.id);
        if (target) target.focus();
      }
    }
    function onBlur() { setTabMenu(null); }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    const first = tabMenuRef.current && tabMenuRef.current.querySelector('.dsh-tabw-contextItem');
    if (first) first.focus();
    return function () {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [tabMenu]);

  function onTabKeyDown(event, id) {
    const count = currentTabs.length;
    const index = currentTabs.indexOf(id);
    if (index === -1 || count === 0) return;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (id !== CONVERSATION) { event.preventDefault(); closeTabWithFocus(id); }
      return;
    } else return;
    event.preventDefault();
    const targetId = currentTabs[next];
    runtime.chooseTab(targetId);
    const list = scrollRef.current ? scrollRef.current.querySelectorAll('.dsh-tabw-select') : [];
    const target = list[next];
    if (target && typeof target.focus === 'function') target.focus();
  }

  function onMenuKeyDown(event) {
    const picker = pickerRef.current;
    if (!picker) return;
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-tabw-shellMenu')) return;
    const items = Array.prototype.slice.call(picker.querySelectorAll('.dsh-tabw-menuItem, .dsh-tabw-shellToggle'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement);
    let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next].focus();
  }

  function onShellMenuKeyDown(event) {
    const menu = shellMenuRef.current;
    if (!menu) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeShellMenu(true);
      return;
    }
    const items = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-shellChoice, .dsh-tabw-shellRetry'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement);
    let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    items[next].focus();
  }

  function onContextMenuKeyDown(event) {
    const menu = tabMenuRef.current;
    if (!menu) return;
    const items = Array.prototype.slice.call(menu.querySelectorAll('.dsh-tabw-contextItem'));
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement);
    let next = index;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next].focus();
  }

  const tabNodes = currentTabs.map(function (id) {
    const isActive = id === currentActive;
    const pinned = id === CONVERSATION;
    const isRunning = runtime.isTabRunning(id);
    const meta = metaFor(id);
    const label = meta.label || id;
    return h('div', {
      key: id,
      className: 'dsh-tabw-tab',
      'data-dsh-tabw-tab': id,
      'data-active': isActive ? 'true' : 'false',
      'data-running': isRunning ? 'true' : undefined,
      'data-pinned': pinned ? 'true' : undefined,
      'data-dragging': draggingId === id ? 'true' : undefined,
      'data-drop': dropTarget && dropTarget.id === id ? (dropTarget.after ? 'after' : 'before') : undefined,
      role: 'presentation',
      draggable: !pinned,
      onContextMenu: function (event) {
        event.preventDefault();
        setPickerOpen(false);
        let x = event.clientX;
        let y = event.clientY;
        // Keyboard invocation has no pointer coordinates; anchor it to the tab.
        if (event.button !== 2 && x === 0 && y === 0) {
          const rect = event.currentTarget.getBoundingClientRect();
          x = rect.left + 8;
          y = rect.bottom + 4;
        }
        const maxX = Math.max(8, window.innerWidth - 232);
        const maxY = Math.max(8, window.innerHeight - 188);
        setTabMenu({ id: id, x: Math.max(8, Math.min(x, maxX)), y: Math.max(8, Math.min(y, maxY)) });
      },
      onDragStart: function (event) {
        if (pinned) { event.preventDefault(); return; }
        setPickerOpen(false);
        setTabMenu(null);
        setDraggingId(id);
        try {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', id);
        } catch (error) {}
      },
      onDragEnd: function () {
        setDraggingId(null);
        setDropTarget(null);
      },
      onDragOver: function (event) {
        if (draggingId === null || draggingId === id) return;
        event.preventDefault();
        try { event.dataTransfer.dropEffect = 'move'; } catch (error) {}
        const rect = event.currentTarget.getBoundingClientRect();
        const after = id === CONVERSATION ? false : event.clientX > rect.left + rect.width / 2;
        if (!dropTarget || dropTarget.id !== id || dropTarget.after !== after) setDropTarget({ id: id, after: after });
      },
      onDrop: function (event) {
        if (draggingId === null || draggingId === id) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const after = id === CONVERSATION ? false : event.clientX > rect.left + rect.width / 2;
        const movingId = draggingId;
        setDraggingId(null);
        setDropTarget(null);
        runtime.reorderTab(movingId, id, after);
      }
    },
      h('button', {
        type: 'button', role: 'tab', className: 'dsh-tabw-select',
        'aria-selected': isActive, 'aria-busy': isRunning ? 'true' : undefined, tabIndex: isActive ? 0 : -1,
        title: isRunning ? label + ' · ' + t('running') : label,
        onClick: function () { if (!isActive) runtime.chooseTab(id); },
        onKeyDown: function (event) { onTabKeyDown(event, id); },
        onAuxClick: function (event) { if (event.button === 1 && !pinned) { event.preventDefault(); closeTabWithFocus(id); } }
      },
        h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' },
          isRunning ? h(RunningIcon, null) : pinned ? h(ChatIcon, null) : meta.kind === 'terminal' ? h(TerminalIcon, null) : meta.kind === 'browser' ? h(BrowserIcon, null) : renderIcon(meta.icon, label, isActive, 14)),
        h('span', { className: 'dsh-tabw-label' }, label),
        isRunning ? h('span', { className: 'dsh-tabw-sr' }, t('running')) : null
      ),
      pinned ? null : h('button', {
        type: 'button', className: 'dsh-tabw-close', tabIndex: isActive ? 0 : -1,
        'aria-label': t('closeTab') + ': ' + label,
        title: t('closeTab'),
        onClick: function (event) { event.stopPropagation(); closeTabWithFocus(id); }
      }, h(CloseIcon, null))
    );
  });

  const menuRows = panelMetadata.map(function (item) {
    const isOpen = currentTabs.indexOf(item.id) !== -1;
    return h('button', {
      key: item.id, type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem',
      'aria-current': currentActive === item.id ? 'page' : undefined,
      onClick: function () {
        setPickerOpen(false);
        runtime.chooseTab(item.id);
      }
    },
      h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, renderIcon(item.icon, item.label, false, 14)),
      h('span', { className: 'dsh-tabw-menuLabel' }, item.label),
      isOpen ? h('span', { className: 'dsh-tabw-menuState' }, t('opened')) : null
    );
  });

  const menuId = tabMenu && currentTabs.indexOf(tabMenu.id) !== -1 ? tabMenu.id : null;
  const contextItems = [];
  if (menuId !== null) {
    const menuIndex = currentTabs.indexOf(menuId);
    if (menuId !== CONVERSATION) {
      contextItems.push({ key: 'close', label: t('closeTab'), run: function () { runtime.closeTab(menuId); } });
    }
    if (currentTabs.some(function (item) { return item !== CONVERSATION && item !== menuId; })) {
      contextItems.push({ key: 'closeOthers', label: t('closeOthers'), run: function () { runtime.closeOtherTabs(menuId); } });
    }
    if (menuId !== CONVERSATION && menuIndex < currentTabs.length - 1) {
      contextItems.push({ key: 'closeRight', label: t('closeRight'), run: function () { runtime.closeRightTabs(menuId); } });
    }
    if (hasClosed) {
      contextItems.push({ key: 'reopen', label: t('reopenClosed'), run: function () { runtime.reopenClosedTab(); } });
    }
  }

  const contextMenu = tabMenu && contextItems.length > 0 ? h('div', {
    className: 'dsh-tabw-contextMenu', role: 'menu', ref: tabMenuRef,
    'aria-label': t('tabMenuLabel'),
    style: { left: tabMenu.x + 'px', top: tabMenu.y + 'px' },
    onKeyDown: onContextMenuKeyDown,
    onContextMenu: function (event) { event.preventDefault(); }
  }, contextItems.map(function (item) {
    return h('button', {
      key: item.key, type: 'button', role: 'menuitem', className: 'dsh-tabw-contextItem',
      'data-dsh-tabw-action': item.key,
      onClick: function () {
        setTabMenu(null);
        runAndFocus(item.run);
      }
    }, item.label);
  })) : null;

  const nativeActions = state.nativeActions || [];
  const terminalAction = nativeActions.find(function (action) { return action.kind === 'terminal'; });
  const browserAction = nativeActions.find(function (action) { return action.kind === 'browser'; });

  const reopenRow = hasClosed ? h('button', {
    key: 'reopen', type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem',
    onClick: function () {
      setPickerOpen(false);
      runtime.reopenClosedTab();
    }
  },
    h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, h(ReopenIcon, null)),
    h('span', { className: 'dsh-tabw-menuLabel' }, t('reopenClosed'))
  ) : null;

  const nativeRows = [];
  if (terminalAction) {
    const keys = terminalAction.keys || [];
    nativeRows.push(h('div', {
      key: 'native-terminal', className: 'dsh-tabw-actionRow', role: 'group',
      'data-dsh-tabw-native': 'terminal',
      onClick: function (event) {
        if (event.target && typeof event.target.closest === 'function' && event.target.closest('.dsh-tabw-shellToggle')) return;
        openNative('terminal');
      }
    },
      h('button', {
        type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem dsh-tabw-actionMain',
        'data-dsh-tabw-action': 'new-terminal', 'aria-keyshortcuts': terminalAction.aria,
        onClick: function (event) { event.stopPropagation(); openNative('terminal'); }
      },
        h('span', { className: 'dsh-tabw-icon dsh-tabw-actionIcon', 'aria-hidden': 'true' }, h(TerminalIcon, null)),
        h('span', { className: 'dsh-tabw-menuLabel' }, t('newTerminal'))
      ),
      terminalAction.hasShellMenu ? h('button', {
        key: 'shell-toggle', type: 'button', role: 'menuitem', ref: shellToggleRef,
        className: 'dsh-tabw-shellToggle', 'data-dsh-tabw-action': 'choose-shell',
        'aria-label': t('chooseShell'), title: t('chooseShell'),
        'aria-haspopup': 'menu', 'aria-expanded': shellMenuOpen ? 'true' : 'false',
        'aria-controls': shellMenuOpen ? 'dsh-tabw-shell-menu' : undefined,
        onClick: function (event) { event.stopPropagation(); toggleShellMenu(); }
      }, h('span', { className: 'dsh-tabw-shellCaret', 'aria-hidden': 'true' }, '⌄')) : null,
      keys.length > 0 ? h('span', { key: 'terminal-shortcut', className: 'dsh-tabw-shortcut', 'aria-hidden': 'true' }, keys.join('')) : null
    ));
  }

  let shellMenuNode = null;
  if (terminalAction && terminalAction.hasShellMenu && shellMenuOpen) {
    const shellChildren = [];
    if (shellState.phase === 'loading') {
      shellChildren.push(h('div', { key: 'loading', className: 'dsh-tabw-shellStatus', role: 'status' }, t('shellLoading')));
    } else if (shellState.phase === 'failed') {
      shellChildren.push(h('div', { key: 'failed', className: 'dsh-tabw-shellStatus', role: 'alert' }, t('shellLoadFailed')));
      shellChildren.push(h('button', {
        key: 'retry', type: 'button', role: 'menuitem', className: 'dsh-tabw-shellRetry',
        onClick: function (event) { event.stopPropagation(); loadShellChoices(); }
      }, t('retry')));
    } else if (shellState.phase === 'ready' && shellState.shells.length === 0) {
      shellChildren.push(h('div', { key: 'empty', className: 'dsh-tabw-shellStatus', role: 'status' }, t('shellEmpty')));
    } else if (shellState.phase === 'ready') {
      shellState.shells.forEach(function (shell, index) {
        const selected = shell && shell.path === shellState.selectedShell;
        shellChildren.push(h('button', {
          key: shell && shell.path ? shell.path : String(index), type: 'button', role: 'menuitemradio',
          'aria-checked': selected ? 'true' : 'false', 'data-selected': selected ? 'true' : 'false',
          'data-shell-path': shell && shell.path ? shell.path : undefined,
          className: 'dsh-tabw-shellChoice',
          onClick: function (event) {
            event.stopPropagation();
            if (shell && typeof shell.path === 'string') chooseShell(shell.path);
          }
        },
          h('span', { className: 'dsh-tabw-shellName' }, shell && (shell.name || shell.path) ? (shell.name || shell.path) : ''),
          selected ? h('span', { className: 'dsh-tabw-shellCheck', 'aria-hidden': 'true' }, '✓') : null
        ));
      });
    }
    shellMenuNode = h('div', {
      key: 'shell-menu', id: 'dsh-tabw-shell-menu', ref: shellMenuRef,
      className: 'dsh-tabw-shellMenu', role: 'menu', 'aria-label': t('chooseShell'),
      onKeyDown: onShellMenuKeyDown, onClick: function (event) { event.stopPropagation(); }
    }, shellChildren);
  }

  if (shellMenuNode) nativeRows.push(shellMenuNode);

  if (browserAction) {
    const keys = browserAction.keys || [];
    nativeRows.push(h('button', {
      key: 'native-browser', type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem dsh-tabw-nativeBrowser',
      'data-dsh-tabw-action': 'new-browser', 'aria-keyshortcuts': browserAction.aria,
      onClick: function (event) { event.stopPropagation(); openNative('browser'); }
    },
      h('span', { className: 'dsh-tabw-icon dsh-tabw-actionIcon', 'aria-hidden': 'true' }, h(BrowserIcon, null)),
      h('span', { className: 'dsh-tabw-menuLabel' }, t('newBrowser')),
      keys.length > 0 ? h('span', { className: 'dsh-tabw-shortcut', 'aria-hidden': 'true' }, keys.join('')) : null
    ));
  }

  const hasNative = nativeActions.length > 0;
  const pickerChildren = [
    h('p', { key: 'heading', className: 'dsh-tabw-pickerHeading' }, t('pickerHeading')),
    h('p', { key: 'hint', className: 'dsh-tabw-pickerHint' }, t(hasNative ? 'pickerHintWithNative' : 'pickerHint'))
  ];
  if (reopenRow) {
    pickerChildren.push(reopenRow);
    pickerChildren.push(h('div', { key: 'sep-reopen', className: 'dsh-tabw-menuSeparator', role: 'separator' }));
  }
  if (hasNative) {
    pickerChildren.push(h('p', { key: 'native-heading', id: 'dsh-tabw-native-heading', className: 'dsh-tabw-menuSection' }, t('nativeGroup')));
    pickerChildren.push(h('div', { key: 'native-group', className: 'dsh-tabw-nativeGroup', role: 'group', 'aria-labelledby': 'dsh-tabw-native-heading' }, nativeRows));
    if (menuRows.length > 0) pickerChildren.push(h('div', { key: 'sep-native', className: 'dsh-tabw-menuSeparator', role: 'separator' }));
  }
  if (menuRows.length > 0) {
    for (let i = 0; i < menuRows.length; i += 1) pickerChildren.push(menuRows[i]);
  } else if (!hasNative) {
    pickerChildren.push(h('div', { key: 'empty', className: 'dsh-tabw-menuEmpty' }, t('emptyPicker')));
  }

  const picker = pickerOpen ? h('div', {
    id: 'dsh-tabw-picker', className: 'dsh-tabw-picker', role: 'menu', ref: pickerRef,
    'aria-label': t('pickerHeading'), onKeyDown: onMenuKeyDown
  }, pickerChildren) : null;

  return h(React.Fragment, null,
    h('style', null, css),
    h('div', { className: 'dsh-tabw-bar', ref: barRef, 'data-dsh-tabw-bar': '' },
      h('div', { className: 'dsh-tabw-scroll', role: 'tablist', 'aria-label': t('tabsLabel'), ref: scrollRef }, tabNodes),
      h('div', { className: 'dsh-tabw-actions', ref: actionsRef },
        h('button', {
          type: 'button', ref: addRef, className: 'dsh-tabw-add',
          'aria-label': t('newTab'), title: t('newTab'),
          'aria-haspopup': 'menu', 'aria-expanded': pickerOpen ? 'true' : 'false',
          'aria-controls': pickerOpen ? 'dsh-tabw-picker' : undefined,
          onClick: function () { setTabMenu(null); setPickerOpen(function (value) { return !value; }); }
        }, h(PlusIcon, null)),
        picker
      )
    ),
    contextMenu
  );
}

/** Slot entry: guard missing runtime and render errors before touching hooks. */
export function TabWorkspaceSlot(props) {
  if (!props || !props.tabWorkspaceRuntime) return null;
  return h(SlotBoundary, null, h(TabWorkspaceBar, props));
}
