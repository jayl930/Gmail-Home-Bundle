import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignal, useSignalEffect } from '@preact/signals';
import type { Bundle } from '../../lib/bundles/group';
import { go, searchHash } from '../../lib/gmail-dom/nav';
import { openCompose } from '../../lib/gmail-dom/compose';
import { focusGmailList } from '../../lib/keys/controller';
import { archiveBundle, deleteBundle } from '../../lib/keys/bundleArchive';
import { refreshBundles } from '../../lib/keys/inboxScan';
import { KEYS, keyOn } from '../../lib/keys/catalog';
import { accountKey } from '../../lib/persist';
import { dbg } from '../../lib/debug';
import { activeKey, allKey, bundles, inboxRows, inboxTotal, inboxUnread, leaving, scanning, inboxSeenAt, prefs, railMode, registerPanelFocus, settings, togglePanel, zone } from '../../lib/state';
import { shortcutsOff, turnOnShortcuts } from '../../lib/gmail-dom/shortcuts';

const MIN_W = 208;
const MAX_W = 440;

let settleTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Go to a bundle. Gmail can finish an earlier navigation after a later one
 * and put its hash back, so check once it settles and go again if needed.
 */
function open(b: Bundle) {
  const hash = searchHash(b.query);
  dbg('open', b.key);
  go(hash);
  clearTimeout(settleTimer);
  let tries = 0;
  const check = () => {
    // Done, or the user went somewhere that is not a bundle: leave it.
    if (activeKey.peek() === b.key || activeKey.peek() === null) return;
    if (++tries > 3) return;
    go(hash);
    settleTimer = setTimeout(check, 700);
  };
  settleTimer = setTimeout(check, 700);
}

export function Panel() {
  const list = bundles.value;
  const rail = railMode.value;
  // A bundle that was just archived folds out where it stood instead of vanishing.
  const gone = leaving.value;
  const ghost = gone && Date.now() - gone.at < 900 && !list.some((x) => x.key === gone.bundle.key) ? gone : null;
  const shown: { b: Bundle; ghost: boolean }[] = list.map((b) => ({ b, ghost: false }));
  if (ghost) shown.splice(Math.min(ghost.index, shown.length), 0, { b: ghost.bundle, ghost: true });
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => {
      if (leaving.peek() === gone) leaving.value = null;
    }, 900);
    return () => clearTimeout(t);
  }, [gone]);
  // A bundle that comes back (Undo after Shift+E, new mail with a new label)
  // folds in where it belongs, rather than pushing the rows below down at
  // once (QA 2026-12-12). Not on the first list.
  const seenKeys = useRef<Set<string> | null>(null);
  const arrived = useRef(new Map<string, number>());
  if (list.length) {
    const now = Date.now();
    if (seenKeys.current) for (const b of list) if (!seenKeys.current.has(b.key) && !(ghost && ghost.bundle.key === b.key)) arrived.current.set(b.key, now);
    seenKeys.current = new Set(list.map((b) => b.key));
    for (const [k, t] of arrived.current) if (now - t > 600) arrived.current.delete(k);
  }
  const cursor = useSignal<string | null>(activeKey.value);
  const listRef = useRef<HTMLDivElement>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout>>();
  const [focused, setFocused] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [more, setMore] = useState(false);
  /*
   * Gmail focuses its cursor row whenever a list renders. While the user is
   * moving through bundles with the keyboard, take focus back, unless they
   * clicked somewhere in the meantime.
   */
  const holdUntil = useRef(0);
  useEffect(() => {
    const onPointer = () => (holdUntil.current = 0);
    const onFocusIn = (e: FocusEvent) => {
      const list = listRef.current;
      if (!list || Date.now() > holdUntil.current) return;
      if (e.composedPath().includes(list)) return;
      dbg('focus stolen by', (e.target as HTMLElement)?.tagName, '→ taking it back');
      list.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);

  // Follow Gmail when the user navigates there by other means.
  useSignalEffect(() => {
    const k = activeKey.value ?? allKey.value;
    if (k && zone.peek() !== 'panel') {
      dbg('cursor follows Gmail', k);
      cursor.value = k;
    }
  });

  // The keyboard layer asks for focus (← from the list).
  useEffect(() => {
    registerPanelFocus(() => {
      cursor.value = activeKey.peek() ?? cursor.peek() ?? bundles.peek()[0]?.key ?? null;
      dbg('panel focus requested, cursor', cursor.peek());
      listRef.current?.focus({ preventScroll: true });
    });
    return () => registerPanelFocus(null);
  }, []);

  // Keep the cursor row in view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(cursor.value ?? '')}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [cursor.value]);

  const move = (delta: number | 'first' | 'last') => {
    if (!list.length) return;
    const i = list.findIndex((b) => b.key === cursor.value);
    const n =
      delta === 'first' ? 0 : delta === 'last' ? list.length - 1 : Math.min(list.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta));
    const b = list[n]!;
    dbg('move', delta, cursor.peek(), '→', b.key, 'i', i);
    cursor.value = b.key;
    holdUntil.current = Date.now() + 2500;
    clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => {
      holdUntil.current = Date.now() + 2500;
      open(b);
    }, 200);
  };

  const enter = () => {
    const b = list.find((x) => x.key === cursor.value);
    dbg('enter', cursor.value, 'active', activeKey.value);
    if (!b) return;
    clearTimeout(navTimer.current);
    holdUntil.current = 0;
    if (activeKey.value !== b.key) open(b);
    focusGmailList();
  };

  const togglePin = (b: Bundle) => {
    if (b.kind !== 'label' || !b.label) return;
    const s = settings.value;
    // In parent mode a pinned sublabel pins its top bundle, so unpin those too.
    const mine = (p: string) => p === b.label || (s.nested === 'parent' && p.startsWith(b.label + '/'));
    const pinned = b.pinned ? s.pinned.filter((p) => !mine(p)) : [...s.pinned, b.label!];
    settings.value = { ...s, pinned };
  };

  const onKeyDown = (e: KeyboardEvent) => {
    dbg('panel key', e.key, 'cursor', cursor.peek());
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case 'ArrowDown':
      case 'j':
        handled();
        return move(1);
      case 'ArrowUp':
      case 'k':
        handled();
        return move(-1);
      case 'Home':
        handled();
        return move('first');
      case 'End':
        handled();
        return move('last');
      case 'ArrowRight':
      case 'Enter':
        handled();
        return enter();
      case '?':
        handled();
        setSheet((v) => !v);
        return;
      case '\\':
        // Collapse / expand from the panel too, as from the list (QA 2026-12-12:
        // the key layer leaves events from inside the panel to the panel).
        if (e.shiftKey || !keyOn('collapse')) return;
        handled();
        togglePanel();
        return;
      case 'Escape':
        handled();
        if (sheet) return setSheet(false);
        if (more) return setMore(false);
        holdUntil.current = 0;
        return focusGmailList();
      case 'p': {
        handled();
        if (!keyOn('pin')) return;
        const b = list.find((x) => x.key === cursor.value);
        if (b) togglePin(b);
        return;
      }
      case 'E':
      case 'e':
      case 'D':
      case 'd': {
        handled();
        if (!e.shiftKey) return; // plain e: Gmail would act on its own cursor row
        if (!keyOn(e.key.toLowerCase() === 'd' ? 'trashBundle' : 'archiveBundle')) return;
        const b = list.find((x) => x.key === cursor.value);
        if (!b || b.kind === 'home') return;
        // Keep the keyboard here while Gmail re-renders, then follow to the next bundle.
        holdUntil.current = Date.now() + 8000;
        // Move to the next bundle as soon as Gmail has taken the key, not when its list has loaded.
        const onNext = (n: { key: string } | null) => {
          if (n) cursor.value = n.key;
        };
        void (e.key.toLowerCase() === 'd' ? deleteBundle(b, { onNext }) : archiveBundle(b, { onNext })).then((r) => {
          if (r?.next) cursor.value = r.next.key;
          holdUntil.current = Date.now() + 2500;
        });
        return;
      }
      case 'r':
        handled();
        if (keyOn('refresh')) void refreshBundles();
        return;
      case 'S':
      case 's':
        // Gmail would star its own cursor row while the user looks at the panel.
        handled();
        return;
      case 'x':
      case '#':
        // Gmail would act on its own cursor row while the user looks at the panel.
        handled();
        return;
    }
  };

  const remaining = list.filter((b) => b.kind !== 'home' && !b.done).length;
  const noData = !inboxRows.value.length && !inboxSeenAt.value;

  return (
    <aside class={`panel ${rail ? 'rail' : ''} ${focused ? 'focused' : ''}`} aria-label="Bundles">
      <header class="head">
        {!rail && <span class="title">Inbox</span>}
        {!rail && (
          <button class="icon compose" title="Compose (c)" aria-label="Compose" onClick={() => openCompose()}>
            {/* Material Symbols "edit" outline (Apache 2.0), as in Gmail's Compose button. */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z" />
            </svg>
          </button>
        )}
        <button
          class="icon"
          title={rail ? 'Expand panel (\\)' : 'Collapse panel (\\)'}
          aria-label={rail ? 'Expand panel' : 'Collapse panel'}
          onClick={togglePanel}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d={rail ? 'M8 5l5 5-5 5' : 'M12 5l-5 5 5 5'} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </header>

      <div
        ref={listRef}
        class="list"
        role="listbox"
        tabIndex={0}
        aria-label="Bundles"
        aria-activedescendant={cursor.value ? `gb-${cursor.value}` : undefined}
        onKeyDown={onKeyDown}
        onFocus={() => {
          dbg('panel focus');
          setFocused(true);
          zone.value = 'panel';
          if (!cursor.peek()) cursor.value = activeKey.peek() ?? list[0]?.key ?? null;
        }}
        onBlur={() => {
          dbg('panel blur', Date.now() < holdUntil.current ? '(held)' : '');
          const leave = () => {
            setFocused(false);
            if (zone.value === 'panel') zone.value = 'list';
          };
          if (Date.now() >= holdUntil.current) return leave();
          // Gmail took focus while we hold it; we take it back. If it is still
          // elsewhere once the hold ends, the panel is not focused any more
          // (QA 2026-12-11: after Shift+E the panel kept its focused look).
          const check = () => {
            const list = listRef.current;
            if (list && list.getRootNode() instanceof ShadowRoot && (list.getRootNode() as ShadowRoot).activeElement === list) return;
            if (Date.now() < holdUntil.current) return void setTimeout(check, holdUntil.current - Date.now() + 50);
            leave();
          };
          setTimeout(check, holdUntil.current - Date.now() + 50);
        }}
      >
        {shown.map(({ b, ghost: isGhost }, i) => {
          if (isGhost) return <BundleRow key={`leaving-${b.key}`} b={b} rail={rail} leaving active={false} cursor={false} onClick={() => {}} onPin={() => {}} />;
          let j = i - 1;
          while (j >= 0 && shown[j]!.ghost) j--;
          const prev = j >= 0 ? shown[j]!.b : undefined;
          const groupHead =
            !rail &&
            (b.kind === 'label' && b.pinned && (!prev || prev.kind === 'home')
              ? 'Pinned'
              : !b.pinned && b.kind !== 'home' && (!prev || prev.pinned)
                ? 'Bundles'
                : null);
          return (
            <Fragment key={b.key}>
              {groupHead && (
                <div class="group" role="presentation">
                  {groupHead}
                </div>
              )}
              <BundleRow
                b={b}
                rail={rail}
                arriving={arrived.current.has(b.key)}
                active={focused ? cursor.value === b.key : (activeKey.value ?? allKey.value) === b.key}
                cursor={cursor.value === b.key && focused}
                onClick={() => {
                  cursor.value = b.key;
                  clearTimeout(navTimer.current);
                  open(b);
                  focusGmailList();
                }}
                onPin={() => togglePin(b)}
              />
            </Fragment>
          );
        })}
        {!rail && noData && (
          <div class="empty">
            <p>Open your inbox once so bundles can be built from it.</p>
            <button class="pillbtn" onClick={() => go('#inbox')}>
              Go to Inbox
            </button>
          </div>
        )}
        {!rail && !noData && remaining === 0 && (
          <div class="zero">
            <div class="zero-mark" aria-hidden="true">✓</div>
            <b>Inbox zero</b>
            <p>Every bundle is clear.</p>
          </div>
        )}
      </div>

      {!rail && <Coverage />}
      {!rail && <ShortcutsOff />}
      {!rail && (
        <footer class="foot">
          <Summary />
          <MoreButton
            open={more}
            onToggle={() => { setSheet(false); setMore(!more); }}
            onClose={() => setMore(false)}
            onKeys={() => setSheet(true)}
            onSettings={() => openOptions()}
          />
        </footer>
      )}
      {!rail && sheet && <KeySheet onClose={() => setSheet(false)} />}
      {!rail && <ResizeHandle />}
    </aside>
  );
}

function BundleRow(props: { b: Bundle; rail: boolean; leaving?: boolean; arriving?: boolean; active: boolean; cursor: boolean; onClick: () => void; onPin: () => void }) {
  const { b, rail, active, cursor } = props;
  const count = b.kind === 'home' && !b.total ? '' : b.done ? '✓' : String(b.total);
  const cls = ['bun', b.kind, props.leaving && 'leaving', props.arriving && 'arriving', active && 'on', cursor && 'cur', b.done && 'done', b.unread > 0 && 'unread'].filter(Boolean).join(' ');
  const swatch = b.color ? { '--sw': b.color } : undefined;
  const full = b.parent ? `${b.parent}/${b.name}` : b.name;
  const tip = `${full}${b.total ? `: ${b.total}${b.unread ? `, ${b.unread} unread` : ''}` : ''}`;
  if (rail) {
    return (
      <div id={`gb-${b.key}`} data-key={b.key} role="option" aria-selected={active} class={cls} title={tip} onClick={props.onClick}>
        <span class="chip" style={swatch}>
          {b.kind === 'home' ? <HomeIcon /> : railLetters(b.name)}
        </span>
      </div>
    );
  }
  return (
    <div id={`gb-${b.key}`} data-key={b.key} role="option" aria-selected={active} class={cls} title={tip} onClick={props.onClick}>
      {b.kind === 'home' ? <HomeIcon /> : <span class="sq" style={swatch} aria-hidden="true" />}
      <span class="name">{b.name}</span>
      {b.unread > 0 && !b.done && <i class="new" aria-label={`${b.unread} unread`} />}
      <span class="fill" />
      {b.kind === 'label' && (
        <button
          class={`pin ${b.pinned ? 'is' : ''}`}
          title={b.pinned ? 'Unpin (p)' : 'Pin (p)'}
          aria-label={b.pinned ? `Unpin ${b.name}` : `Pin ${b.name}`}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            props.onPin();
          }}
        >
          {/* Lucide "pin" (ISC): outline to pin, filled when pinned. */}
          <svg viewBox="0 0 24 24" width="13" height="13" fill={b.pinned ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
          </svg>
        </button>
      )}
      <span class="c">{count}</span>
    </div>
  );
}

/** "9 unread in 56": Gmail's own unread count when it shows one, else ours. */
/** Gmail's other mail views, which our panel's place in the nav hides. */
const MORE_VIEWS: { hash: string; name: string; d: string }[] = [
  { hash: '#sent', name: 'Sent', d: 'M120-160v-640l760 320-760 320Zm80-120 474-200-474-200v140l240 60-240 60v140Zm0 0v-400 400Z' },
  { hash: '#drafts', name: 'Drafts', d: 'M240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z' },
  { hash: '#spam', name: 'Spam', d: 'M480-280q17 0 28.5-11.5T520-320q0-17-11.5-28.5T480-360q-17 0-28.5 11.5T440-320q0 17 11.5 28.5T480-280Zm-40-160h80v-240h-80v240ZM330-120 120-330v-300l210-210h300l210 210v300L630-120H330Zm34-80h232l164-164v-232L596-760H364L200-596v232l164 164Zm116-280Z' },
  { hash: '#trash', name: 'Trash', d: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z' },
];

/**
 * ··· in the footer: Sent, Drafts, Spam and Trash (Jay's pick T3), then
 * Keyboard shortcuts and Settings (footer option B), all on 2026-12-08.
 */
function MoreButton(props: { open: boolean; onToggle: () => void; onClose: () => void; onKeys: () => void; onSettings: () => void }) {
  const { open, onToggle, onClose } = props;
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (wrap.current && !e.composedPath().includes(wrap.current)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  // Arrow keys move through the menu (QA 2026-12-11: it was mouse only).
  const menuRef = useRef<HTMLDivElement>(null);
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  useEffect(() => {
    if (open) items()[0]?.focus({ preventScroll: true });
  }, [open]);
  const onMenuKey = (e: KeyboardEvent) => {
    const all = items();
    if (!all.length) return;
    const i = all.indexOf(e.composedPath()[0] as HTMLElement);
    const to = (n: number) => {
      e.preventDefault();
      e.stopPropagation();
      all[(n + all.length) % all.length]!.focus({ preventScroll: true });
    };
    if (e.key === 'ArrowDown') to(i + 1);
    else if (e.key === 'ArrowUp') to(i < 0 ? -1 : i - 1);
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(-1);
    else if (e.key === 'Tab') onClose();
  };
  const here = location.hash.split('?')[0];
  return (
    <div class="more" ref={wrap}>
      <button class={`icon dots ${open ? 'open' : ''}`} title="More" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>
        {/* Material Symbols "more_horiz" (Apache 2.0). */}
        <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path d="M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z" />
        </svg>
      </button>
      {open && (
        <div class="menu" role="menu" aria-label="More" ref={menuRef} onKeyDown={onMenuKey}>
          {MORE_VIEWS.map((v) => (
            <button
              key={v.hash}
              role="menuitem"
              class={`mi ${here === v.hash ? 'on' : ''}`}
              onClick={() => {
                onClose();
                go(v.hash);
              }}
            >
              <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d={v.d} />
              </svg>
              {v.name}
            </button>
          ))}
          <div class="msep" role="separator" />
          <button role="menuitem" class="mi" onClick={() => { onClose(); props.onKeys(); }}>
            {/* Material Symbols "keyboard" outline (Apache 2.0). */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M160-200q-33 0-56.5-23.5T80-280v-400q0-33 23.5-56.5T160-760h640q33 0 56.5 23.5T880-680v400q0 33-23.5 56.5T800-200H160Zm0-80h640v-400H160v400Zm160-40h320v-80H320v80ZM200-440h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM200-560h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM160-280v-400 400Z" />
            </svg>
            Keyboard shortcuts
          </button>
          <button role="menuitem" class="mi" onClick={() => { onClose(); props.onSettings(); }}>
            {/* Material Symbols "settings" outline (Apache 2.0), Gmail's own gear. */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z" />
            </svg>
            Settings
          </button>
        </div>
      )}
    </div>
  );
}

function Summary() {
  const rows = inboxRows.value;
  const unread = inboxUnread.value ?? rows.filter((r) => r.unread).length;
  const total = inboxTotal.value?.total ?? rows.length;
  if (!total && !inboxSeenAt.value) return <span />;
  return <span class="sum">{unread ? `${unread} unread in ${total}` : `${total} in inbox`}</span>;
}

function KeySheet({ onClose }: { onClose: () => void }) {
  const off = prefs.value.keysOff ?? [];
  return (
    <div class="sheet" role="dialog" aria-label="Keyboard shortcuts" onClick={onClose}>
      <h2>Keyboard</h2>
      <dl>
        {KEYS.filter((x) => !x.id || !off.includes(x.id)).map((x) => (
          <Fragment key={x.what}>
            <dt>{x.what}</dt>
            <dd>{x.keys.map((c) => <kbd key={c}>{c}</kbd>)}</dd>
          </Fragment>
        ))}
      </dl>
      <div class="close">Esc or ? closes</div>
    </div>
  );
}

/** The extension's options page, on this Gmail account. */
function openOptions(section?: string) {
  void browser.runtime.sendMessage({ type: 'gb:options', account: accountKey(), section });
}

/** Two letters for the rail: "Acme" → "Ac", "2.sales" → "Sa", so "Acme" and "Apex" differ. */
export function railLetters(name: string): string {
  const t = name.replace(/^[^\p{L}\p{N}]+/u, '').replace(/^\d+[.\s_-]*(?=\p{L})/u, '');
  const chars = [...(t || name)];
  return (chars[0] ?? '').toUpperCase() + (chars[1] ?? '');
}

function HomeIcon() {
  return (
    <svg class="home-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor" />
    </svg>
  );
}

function ResizeHandle() {
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = prefs.value.width;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const onMove = (m: PointerEvent) => {
      const w = Math.round(Math.min(MAX_W, Math.max(MIN_W, startW + m.clientX - startX)));
      if (w !== prefs.value.width) prefs.value = { ...prefs.value, width: w };
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
  };
  return <div class="resize" title="Drag to resize" onPointerDown={onDown} />;
}

/*
 * Gmail's keyboard shortcuts are off: Tidings' keys can't work. A card at
 * the bottom of the panel (Jay's pick, 2026-12-12) turns them on.
 */
function ShortcutsOff() {
  const [busy, setBusy] = useState(false);
  if (!shortcutsOff.value) return null;
  return (
    <div class="shortcuts-off" role="status">
      <b>Keyboard shortcuts are off</b>
      <span>Tidings keys (E, ⇧E, arrows) need Gmail's shortcuts on.</span>
      <button
        type="button"
        class="turn-on"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await turnOnShortcuts();
          setBusy(false);
        }}
      >
        {busy ? 'Turning on…' : 'Turn on'}
      </button>
    </div>
  );
}

/*
 * Counts come from the inbox pages the panel has read. When that is not
 * the whole inbox, say so: Refresh reads every page (and Gmail's larger
 * page makes that quicker).
 */
function Coverage() {
  const t = inboxTotal.value;
  const seen = inboxRows.value.length;
  if (!t || (t.total !== null && t.total <= seen) || scanning.value) return null;
  return (
    <div class="coverage">
      <span>
        Counting {seen} of {t.total ?? 'many'} inbox emails. Refresh to count all.
      </span>
      {t.pageSize < 100 && (
        <a class="tip" href="#settings/general" title="Gmail Settings → General → Maximum page size">
          Tip: set Gmail's page size to 100
        </a>
      )}
    </div>
  );
}


