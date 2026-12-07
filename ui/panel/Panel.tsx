import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignal, useSignalEffect } from '@preact/signals';
import type { Bundle } from '../../lib/bundles/group';
import { go, searchHash } from '../../lib/gmail-dom/nav';
import { focusGmailList } from '../../lib/keys/controller';
import { archiveBundle, deleteBundle } from '../../lib/keys/bundleArchive';
import { refreshBundles, scanInbox } from '../../lib/keys/inboxScan';
import { clearLabelLog, download, labelLog, labelLogCsv, labelLogJson } from '../../lib/labelLog';
import { dbg } from '../../lib/debug';
import { activeKey, bundles, inboxRows, inboxTotal, inboxUnread, leaving, scanning, inboxSeenAt, prefs, railMode, registerPanelFocus, settings, togglePanel, zone } from '../../lib/state';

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
  const cursor = useSignal<string | null>(activeKey.value);
  const listRef = useRef<HTMLDivElement>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout>>();
  const [focused, setFocused] = useState(false);
  const [sheet, setSheet] = useState(false);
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
    const k = activeKey.value;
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
    const pinned = s.pinned.includes(b.label) ? s.pinned.filter((p) => p !== b.label) : [...s.pinned, b.label];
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
      case 'Escape':
        handled();
        if (sheet) return setSheet(false);
        holdUntil.current = 0;
        return focusGmailList();
      case 'p': {
        handled();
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
        const b = list.find((x) => x.key === cursor.value);
        if (!b || b.kind === 'home') return;
        // Keep the keyboard here while Gmail re-renders, then follow to the next bundle.
        holdUntil.current = Date.now() + 8000;
        void (e.key.toLowerCase() === 'd' ? deleteBundle(b) : archiveBundle(b)).then((r) => {
          if (r?.next) cursor.value = r.next.key;
          holdUntil.current = Date.now() + 2500;
        });
        return;
      }
      case 'r':
        handled();
        void refreshBundles();
        return;
      case 'S':
        handled();
        void scanInbox();
        return;
      case 's':
        handled();
        if (e.shiftKey) void scanInbox(); // CDP sends 's' with Shift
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
        {!rail && <RefreshButton />}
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
          if (Date.now() < holdUntil.current) return; // Gmail took focus; we take it back
          setFocused(false);
          if (zone.value === 'panel') zone.value = 'list';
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
                active={focused ? cursor.value === b.key : activeKey.value === b.key}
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
      {!rail && <LabelLogBar />}
      {!rail && (
        <footer class="foot">
          <Summary />
          <button class="keysbtn" title="Keyboard shortcuts (?)" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
            <kbd>?</kbd> keys
          </button>
        </footer>
      )}
      {!rail && sheet && <KeySheet onClose={() => setSheet(false)} />}
      {!rail && <ResizeHandle />}
    </aside>
  );
}

function BundleRow(props: { b: Bundle; rail: boolean; leaving?: boolean; active: boolean; cursor: boolean; onClick: () => void; onPin: () => void }) {
  const { b, rail, active, cursor } = props;
  const count = b.kind === 'home' && !b.total ? '' : b.done ? '✓' : String(b.total);
  const cls = ['bun', b.kind, props.leaving && 'leaving', active && 'on', cursor && 'cur', b.done && 'done', b.unread > 0 && 'unread'].filter(Boolean).join(' ');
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
function Summary() {
  const rows = inboxRows.value;
  const unread = inboxUnread.value ?? rows.filter((r) => r.unread).length;
  const total = inboxTotal.value?.total ?? rows.length;
  if (!total && !inboxSeenAt.value) return <span />;
  return <span class="sum">{unread ? `${unread} unread in ${total}` : `${total} in inbox`}</span>;
}

function KeySheet({ onClose }: { onClose: () => void }) {
  const k = (...keys: string[]) => keys.map((x) => <kbd key={x}>{x}</kbd>);
  return (
    <div class="sheet" role="dialog" aria-label="Keyboard shortcuts" onClick={onClose}>
      <h2>Keyboard</h2>
      <dl>
        <dt>Bundles panel</dt><dd>{k('←')}</dd>
        <dt>Next, previous</dt><dd>{k('↑', '↓')}</dd>
        <dt>Open</dt><dd>{k('→')}</dd>
        <dt>Collapse panel</dt><dd>{k('\\')}</dd>
        <dt>Archive bundle</dt><dd>{k('⇧E')}</dd>
        <dt>Trash bundle</dt><dd>{k('⇧D')}</dd>
        <dt>Pin</dt><dd>{k('p')}</dd>
        <dt>Refresh</dt><dd>{k('r')}</dd>
        <dt>Read whole inbox</dt><dd>{k('⇧S')}</dd>
      </dl>
      <div class="close">Esc or ? closes</div>
    </div>
  );
}

/** Two letters for the rail: "Hmsec" → "Hm", "2.ko_biz" → "Ko", so "Hmsec" and "hitele" differ. */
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
 * Counts come from the inbox pages the panel has read. When that is not
 * the whole inbox, say so, and offer the scan (and Gmail's larger page).
 */
function Coverage() {
  const t = inboxTotal.value;
  const seen = inboxRows.value.length;
  if (!t || (t.total !== null && t.total <= seen)) return null;
  const busy = scanning.value;
  return (
    <div class="coverage">
      <span>
        Counting {seen} of {t.total ?? 'many'} inbox emails
      </span>
      <button class="pillbtn small" disabled={busy} title="Read every inbox page (Shift+S in the panel)" onClick={() => void scanInbox()}>
        {busy ? 'Scanning…' : 'Scan all'}
      </button>
      {t.pageSize < 100 && (
        <a class="tip" href="#settings/general" title="Gmail Settings → General → Maximum page size">
          Tip: set Gmail's page size to 100
        </a>
      )}
    </div>
  );
}

/*
 * Refresh: ask Gmail for new mail and re-read the whole inbox. A dot shows
 * when Gmail's own unread count is higher than what the panel has seen.
 */
function RefreshButton() {
  const busy = scanning.value;
  const gmail = inboxUnread.value;
  const ours = inboxRows.value.filter((r) => r.unread).length;
  const behind = !busy && gmail !== null && gmail > ours ? gmail - ours : 0;
  const title = busy ? 'Refreshing…' : behind ? `${behind} new in the inbox. Refresh bundles (r)` : 'Refresh bundles (r)';
  return (
    <button class={`icon refresh ${busy ? 'spin' : ''} ${behind ? 'behind' : ''}`} title={title} aria-label={title} disabled={busy} onClick={() => void refreshBundles()}>
      <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
        <path d="M16 10a6 6 0 1 1-1.76-4.24M16 3.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      {behind > 0 && <i class="newdot" />}
    </button>
  );
}

/*
 * The label corrections log: a count, and a sheet with the recent changes
 * and ways to take them out (CSV for a sheet, JSON for an AI).
 */
function LabelLogBar() {
  const log = labelLog.value;
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!log.length) return null;
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <div class="logbar">
      <button class="logtoggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
          <path d="M4 5h12M4 10h8M4 15h10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        {log.length} label {log.length === 1 ? 'change' : 'changes'} logged
        <span class="chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div class="logsheet">
          <ul>
            {log.slice(0, 30).map((e) => (
              <li key={e.thread + e.at} title={`${e.from}\n${e.subject}`}>
                <div class="lsub">{e.subject || '(no subject)'}</div>
                <div class="lchg">
                  {e.removed.map((l) => (
                    <s key={'r' + l}>{l.split('/').pop()}</s>
                  ))}
                  {e.before.length === 0 && <s>No label</s>}
                  {(e.removed.length > 0 || e.before.length === 0) && <span class="arrow">→</span>}
                  {e.after.length === 0 && <b>No label</b>}
                  {e.added.map((l) => (
                    <b key={'a' + l}>{l.split('/').pop()}</b>
                  ))}
                  <time>{new Date(e.at).toLocaleString([], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
                </div>
              </li>
            ))}
          </ul>
          <div class="logactions">
            <button class="pillbtn small" onClick={() => download(`label-changes-${stamp}.csv`, labelLogCsv(), 'text/csv')}>CSV</button>
            <button class="pillbtn small" onClick={() => download(`label-changes-${stamp}.json`, labelLogJson(), 'application/json')}>JSON</button>
            <button
              class="pillbtn small"
              onClick={() => {
                void navigator.clipboard.writeText(labelLogJson()).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              class={`pillbtn small danger ${sure ? 'sure' : ''}`}
              onClick={() => {
                if (!sure) {
                  setSure(true);
                  setTimeout(() => setSure(false), 3000);
                  return;
                }
                clearLabelLog();
                setSure(false);
                setOpen(false);
              }}
            >
              {sure ? 'Clear all?' : 'Clear'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
