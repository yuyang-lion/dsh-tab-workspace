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

  const barRef = useRef(null);
  const scrollRef = useRef(null);
  const actionsRef = useRef(null);
  const addRef = useRef(null);
  const pickerRef = useRef(null);
  const tabMenuRef = useRef(null);
  const pendingFocusRef = useRef(null);

  const catalog = runtime.getCatalog();
  const metadata = catalog.metadata;
  const panelMetadata = catalog.panelMetadata;
  const hasClosed = runtime.hasClosedTab();

  function metaFor(id) {
    if (id === CONVERSATION) return { label: t('conversation'), icon: null };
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
    const items = Array.prototype.slice.call(picker.querySelectorAll('.dsh-tabw-menuItem'));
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
          isRunning ? h(RunningIcon, null) : pinned ? h(ChatIcon, null) : renderIcon(meta.icon, label, isActive, 14)),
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

  const reopenRow = hasClosed ? h('button', {
    type: 'button', role: 'menuitem', className: 'dsh-tabw-menuItem',
    onClick: function () {
      setPickerOpen(false);
      runtime.reopenClosedTab();
    }
  },
    h('span', { className: 'dsh-tabw-icon', 'aria-hidden': 'true' }, h(ReopenIcon, null)),
    h('span', { className: 'dsh-tabw-menuLabel' }, t('reopenClosed'))
  ) : null;

  const picker = pickerOpen ? h('div', {
    id: 'dsh-tabw-picker', className: 'dsh-tabw-picker', role: 'menu', ref: pickerRef,
    'aria-label': t('pickerHeading'), onKeyDown: onMenuKeyDown
  },
    h('p', { className: 'dsh-tabw-pickerHeading' }, t('pickerHeading')),
    h('p', { className: 'dsh-tabw-pickerHint' }, t('pickerHint')),
    reopenRow,
    reopenRow ? h('div', { className: 'dsh-tabw-menuSeparator', role: 'separator' }) : null,
    menuRows.length > 0 ? menuRows : h('div', { className: 'dsh-tabw-menuEmpty' }, t('emptyPicker'))
  ) : null;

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
