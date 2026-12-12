import { render } from 'preact';
import { effect } from '@preact/signals';
import { ProbeCard } from '../../ui/probe/ProbeCard';
import { Panel } from '../../ui/panel/Panel';
import { gmailIsDark } from '../../lib/gmail-dom/theme';
import { findSlot, nudgeGmailLayout } from '../../lib/gmail-dom/layout';
import { go } from '../../lib/gmail-dom/nav';
import { emailOpen, installPageStyle } from '../../lib/gmail-dom/reader';
import { dropSnapshot, snapshotUp } from '../../lib/gmail-dom/snapshot';
import { IN_BUNDLE, PANEL_FOCUS, SKIN, clearPageMarks, installSkin, listCard, setBodyClass, setBundleLabel, toolbarAnchor } from '../../lib/gmail-dom/skin';
import { BundleHeader, shownBundle } from '../../ui/header/BundleHeader';
import { setOnMutation, watchGmail } from '../../lib/gmail-dom/watch';
import { startOnHome } from '../../lib/gmail-dom/startHome';
import { installKeyLayer } from '../../lib/keys/controller';
import { hookGmailRefresh } from '../../lib/keys/inboxScan';
import { accountKey, loadAndPersist } from '../../lib/persist';
import { persistLabelLog } from '../../lib/labelLog';
import { bundlesOn, loadOnOff } from '../../lib/onoff';
import { homeOff } from '../../lib/home/view';
import { installOnOffButton } from '../../ui/topbar/onOffButton';
import { activeKey, allKey, autoRail, bundles, dark, prefs, railMode, readerOpen, splitView, togglePanel, zone } from '../../lib/state';
import '../../ui/probe/probe.css';
import '../../ui/panel/panel.css';
import '../../ui/header/header.css';
import { checkShortcuts, shortcutsOff } from '../../lib/gmail-dom/shortcuts';

const RAIL_W = 64;
const SLIDE = 'flex-basis 160ms cubic-bezier(.2,0,0,1), width 160ms cubic-bezier(.2,0,0,1)';
const TOGGLE_KEY = '\\';

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    // Gmail builds its UI after load; wait for the main area.
    await waitFor(() => document.querySelector('div[role="main"]'), 60000);
    await waitFor(() => (/@/.test(document.title) ? true : null), 5000);
    await loadAndPersist(accountKey());
    await persistLabelLog(accountKey());
    await loadOnOff();

    /* ---------- on/off (Jay's pick C, 2026-12-12) ---------- */
    // The switch lives in Gmail's top bar whether bundles are on or off.
    ctx.onInvalidated(installOnOffButton());
    let stop: (() => void) | null = null;
    // The page's first start paints at once; a turn-on from the button slides the panel in.
    let slide = false;
    let turning: Promise<void> = Promise.resolve();
    const apply = (on: boolean) => {
      turning = turning
        .then(async () => {
          if (on && !stop) {
            stop = await startBundles(ctx, slide);
            slide = true;
          } else if (!on && stop) {
            const s = stop;
            stop = null;
            s();
            slide = true;
          }
        })
        .catch((e) => console.error('[gmail-bundles] on/off', e));
    };
    effect(() => apply(bundlesOn.value));
    // Bundles off: plain Gmail, nothing to wait for (entrypoints/gmail-boot.content).
    if (!bundlesOn.peek()) markReady();
    ctx.onInvalidated(() => {
      stop?.();
      stop = null;
    });

    /* ---------- milestone 1 probe (dev only) ---------- */
    // Only with localStorage 'gb-debug' = '1' (then reload the page): an
    // invisible pill in every user's Gmail caught clicks in the bottom-right
    // corner (QA 2026-12-11). The install loop turns debug on to use its Reload.
    if (localStorage.getItem('gb-debug') !== '1') return;
    const probe = await createShadowRootUi(ctx, {
      name: 'gmail-bundles-probe',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      onMount(container, _shadow, h) {
        h.dataset.gbHost = '';
        h.dataset.theme = gmailIsDark() ? 'dark' : 'light';
        h.dataset.debug = '';
        render(<ProbeCard />, container);
        return container;
      },
      onRemove(container) {
        if (container) render(null, container);
      },
    });
    probe.mount();
  },
});

type Ctx = Parameters<typeof createShadowRootUi>[0];

/**
 * Everything bundles add to Gmail: panel, header, page styles, watcher,
 * keys. Returns the way back to plain Gmail. `slide`: the panel grows in
 * from nothing (and shrinks away when turned off) instead of just appearing.
 */
async function startBundles(ctx: Ctx, slide: boolean): Promise<() => void> {
  const undo: (() => void)[] = [];
  // Callbacks already queued (a frame, a timer) find bundles gone and do nothing.
  let live = true;
  const every = (fn: () => void, ms: number) => {
    const t = setInterval(fn, ms);
    undo.push(() => clearInterval(t));
  };
  const fx = (fn: () => void) => undo.push(effect(fn));

  /* ---------- bundles panel ---------- */
  // A plain wrapper in Gmail's layout row; the shadow host fills it.
  const host = document.createElement('div');
  host.dataset.gbHost = '';
  host.className = 'gmail-bundles-slot';
  document.body.append(host);
  const panel = await createShadowRootUi(ctx, {
    name: 'gmail-bundles-panel',
    position: 'inline',
    anchor: host,
    append: 'first',
    onMount(container, _shadow, shadowHost) {
      shadowHost.dataset.gbPanel = '';
      render(<Panel />, container);
      return container;
    },
    onRemove(container) {
      if (container) render(null, container);
    },
  });
  panel.mount();
  // How far Gmail's toast moves right to clear the panel (lib/gmail-dom/skin).
  const panelWidth = new ResizeObserver(() => {
    if (live) document.documentElement.style.setProperty('--gb-panel-w', `${Math.round(host.getBoundingClientRect().width)}px`);
  });
  panelWidth.observe(host);
  undo.push(() => panelWidth.disconnect());
  const shadowHost = panel.shadowHost;

  let overlay = false;
  const place = () => {
    if (!live) return;
    const slot = findSlot();
    if (slot) {
      overlay = false;
      if (host.parentElement !== slot.row || host.nextElementSibling !== slot.column) slot.row.insertBefore(host, slot.column);
    } else {
      overlay = true;
      if (host.parentElement !== document.body) document.body.append(host);
    }
    layout();
  };

  let lastW = -1;
  let lastAuto = autoRail.peek();
  const layout = () => {
    if (!live) return;
    const w = railMode.value ? RAIL_W : prefs.value.width;
    const auto = autoRail.value;
    const s = host.style;
    // Opening or closing an email moves the panel in one step: animating it
    // made Gmail re-wrap the open email on every frame, which read as lag.
    // Only a manual collapse or resize animates.
    const instant = auto !== lastAuto;
    lastAuto = auto;
    s.setProperty('transition', instant ? 'none' : SLIDE);
    if (w !== lastW) {
      if (lastW !== -1) nudgeGmailLayout();
      lastW = w;
    }
    s.setProperty('flex', `0 0 ${w}px`);
    s.setProperty('width', `${w}px`);
    s.setProperty('overflow', 'hidden');
    if (overlay) {
      const main = document.querySelector('div[role="main"]');
      const r = main?.getBoundingClientRect();
      s.setProperty('position', 'fixed');
      s.setProperty('z-index', '5');
      s.setProperty('left', `${Math.round(r?.left ?? 0) - w}px`);
      s.setProperty('top', `${Math.round(r?.top ?? 64)}px`);
      s.setProperty('height', `${Math.round(r?.height ?? innerHeight - 64)}px`);
    } else {
      for (const p of ['position', 'left', 'top', 'z-index']) s.removeProperty(p);
      s.setProperty('height', 'auto');
      s.setProperty('align-self', 'stretch');
      s.setProperty('display', 'block');
      s.setProperty('position', 'relative');
      // Beside Gmail's list card (which keeps its own rounding): its bottom margin, our left rounding.
      const card = listCard();
      const cs = card ? getComputedStyle(card) : null;
      // Same card, panel side faintly tinted (Jay's pick, round 1 option B).
      const cardBg = cs?.backgroundColor || '#ffffff';
      s.setProperty('background', `color-mix(in srgb, ${cardBg} 96%, #6f8fbf)`);
      s.setProperty('margin-bottom', cs?.marginBottom || '0px');
      s.setProperty('border-radius', '16px 0 0 16px');
    }
    setBodyClass(SKIN, !overlay);
  };
  fx(layout);
  fx(() => {
    shadowHost.dataset.theme = dark.value ? 'dark' : 'light';
  });

  // Gmail keeps a 16px gutter left of its list card that goes when our slot
  // stands between them (a sibling rule). Opening and folding start and end
  // at that width, or the list jumped 16px at the edges (QA 2026-12-12).
  const mainLeft = () => document.querySelector('div[role="main"]')?.getBoundingClientRect().left ?? null;
  const leftBefore = mainLeft();
  place();
  const gutter = !overlay && leftBefore !== null ? Math.max(0, Math.round(leftBefore - host.getBoundingClientRect().left)) : 0;
  if (slide && !overlay) {
    // Turned on: the panel opens from the gutter's width, the way it folds when collapsed.
    const s = host.style;
    const w = s.width;
    s.setProperty('transition', 'none');
    s.setProperty('flex', `0 0 ${gutter}px`);
    s.setProperty('width', `${gutter}px`);
    s.setProperty('opacity', '0');
    void host.offsetWidth;
    s.setProperty('transition', `${SLIDE}, opacity 200ms cubic-bezier(.2,0,0,1)`);
    s.setProperty('flex', `0 0 ${w}`);
    s.setProperty('width', w);
    s.setProperty('opacity', '1');
    setTimeout(nudgeGmailLayout, 180);
  }
  every(place, 1500);
  window.addEventListener('resize', layout);
  undo.push(() => window.removeEventListener('resize', layout));

  installPageStyle();
  installSkin();

  /* ---------- bundle header above Gmail's list ---------- */
  const hdrHost = document.createElement('div');
  hdrHost.className = 'gmail-bundles-header-slot';
  document.body.append(hdrHost);
  const header = await createShadowRootUi(ctx, {
    name: 'gmail-bundles-header',
    position: 'inline',
    anchor: hdrHost,
    append: 'first',
    onMount(container, _shadow, h) {
      h.dataset.gbHeader = '';
      render(<BundleHeader />, container);
      return container;
    },
    onRemove(container) {
      if (container) render(null, container);
    },
  });
  header.mount();
  // Gmail hides, then drops, the old list's container before the new one
  // has a toolbar to sit on: hold the header where it was until it has.
  const parking = document.createElement('div');
  parking.className = 'gmail-bundles-header-parking';
  parking.style.cssText = 'position:fixed;z-index:4;margin:0;padding:0';
  const placeHeader = () => {
    if (!live) return;
    const bar = toolbarAnchor();
    if (!bar && hdrHost.parentElement === parking && snapshotUp() && !emailOpen()) return; // parked: wait for Gmail's new toolbar
    // A pinned bundle's View all (allKey) keeps its header too.
    const show = !!bar && (activeKey.peek() ?? allKey.peek()) !== null && !(readerOpen.peek() && !splitView.peek());
    hdrHost.style.display = show ? 'block' : 'none';
    if (bar && hdrHost.nextElementSibling !== bar) bar.parentElement?.insertBefore(hdrHost, bar);
  };
  fx(() => {
    const b = shownBundle();
    // Full-view email: Gmail reuses the toolbar block, so leave its page alone.
    const fullEmail = readerOpen.value && !splitView.value;
    setBodyClass(IN_BUNDLE, !!b && !fullEmail);
    setBundleLabel(b?.kind === 'label' ? (b.label ?? null) : null);
    placeHeader();
  });
  fx(() => setBodyClass(PANEL_FOCUS, zone.value === 'panel'));
  fx(() => {
    header.shadowHost.dataset.theme = dark.value ? 'dark' : 'light';
  });
  every(placeHeader, 700);
  // Follow Gmail's container swap in the same frame: only when the header has dropped out of view.
  let lastBox: DOMRect | null = null;
  setOnMutation(() => {
    if (hdrHost.style.display === 'none') return;
    if (hdrHost.offsetHeight > 0) {
      if (hdrHost.parentElement !== parking) lastBox = hdrHost.getBoundingClientRect();
      return;
    }
    if (toolbarAnchor()) return placeHeader();
    // Only while a snapshot bridges a bundle switch. Opening an email also
    // hides the list, and the header must go then (Jay, 2026-12-08: it sat on the email's toolbar).
    if (lastBox && (activeKey.peek() ?? allKey.peek()) !== null && snapshotUp() && !emailOpen()) {
      Object.assign(parking.style, { left: `${lastBox.left}px`, top: `${lastBox.top}px`, width: `${lastBox.width}px` });
      if (!parking.isConnected) document.body.append(parking);
      parking.append(hdrHost);
    }
  });
  const stopWatch = watchGmail(() => {
    if (!live) return;
    const d = gmailIsDark();
    if (d !== dark.value) dark.value = d;
    if (!host.isConnected) place();
    placeHeader();
  });
  undo.push(stopWatch);
  // Gmail opens on its plain inbox; land on Home instead (Jay, 2026-12-09).
  // Turning bundles on from the plain inbox lands there too.
  startOnHome();
  // The panel has its place now (and Home's start keeps the list hidden as
  // long as it needs): let Gmail's main area show.
  markReady();
  // Gmail's keyboard shortcuts must be on for our keys: the panel says so if not.
  void checkShortcuts(() => live);
  undo.push(() => (shortcutsOff.value = false));

  /* ---------- keyboard layer ---------- */
  const stopKeys = installKeyLayer({
    toggleKey: TOGGLE_KEY,
    onToggle: togglePanel,
  });
  undo.push(stopKeys);
  undo.push(hookGmailRefresh());

  return () => {
    // Newest first, then hand Gmail its plain page back.
    live = false;
    const inBundle = activeKey.peek() !== null;
    for (const fn of undo.reverse()) fn();
    dropSnapshot(false);
    homeOff();
    activeKey.value = null;
    allKey.value = null;
    setOnMutation(null);
    header.remove();
    if (host.isConnected && host.offsetWidth > 0) {
      // Turned off: the panel folds away, then goes.
      const st = host.style;
      st.setProperty('transition', `${SLIDE}, opacity 120ms linear`);
      st.setProperty('flex', `0 0 ${gutter}px`);
      st.setProperty('width', `${gutter}px`);
      st.setProperty('opacity', '0');
      setTimeout(() => {
        panel.remove();
        host.remove();
        nudgeGmailLayout();
      }, 180);
    } else {
      panel.remove();
      host.remove();
    }
    hdrHost.remove();
    parking.remove();
    clearPageMarks();
    nudgeGmailLayout();
    // A bundle is a search Gmail can't name: plain Gmail starts from its inbox.
    if (inBundle && !emailOpen()) go('#inbox');
  };
}

function waitFor<T>(fn: () => T | null, timeout: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      const v = fn();
      if (v || Date.now() - t0 > timeout) return resolve(v);
      setTimeout(tick, 250);
    };
    tick();
  });
}

/**
 * Gmail's main area is hidden from document_start until this (see
 * entrypoints/gmail-boot.content): an attribute, not a gb- class, so turning
 * bundles off (which clears our classes) never hides Gmail again.
 */
function markReady() {
  document.documentElement.setAttribute('data-gb-ready', '');
}
