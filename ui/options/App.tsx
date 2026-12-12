/**
 * The extension's options page (Jay's picks, 2026-12-08): a left menu like
 * Gmail's sidebar (Q1 B), the label log as a table (Q2 A), opened from the
 * gear in the panel footer (Q3 A). It shows the Gmail account it was opened
 * from; there is no account picker.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import {
  account,
  accounts,
  clearLog,
  exportSettings,
  importSettings,
  init,
  knownLabels,
  log,
  onIntent,
  prefs,
  resetSettings,
  selectAccount,
  setPrefs,
  setSettings,
  settings,
} from '../../lib/options/store';
import { download, LOG_MAX, labelLogCsv, labelLogJson, type LabelChange } from '../../lib/labelLog';
import { KEYS } from '../../lib/keys/catalog';
import type { HomeSection } from '../../lib/bundles/group';

const SECTIONS = [
  { id: 'general', name: 'General' },
  { id: 'bundles', name: 'Bundles' },
  { id: 'home', name: 'Home' },
  { id: 'keys', name: 'Keys' },
  { id: 'log', name: 'Label log' },
  { id: 'data', name: 'Backup' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

const sectionFromHash = (): SectionId => {
  const h = location.hash.slice(1);
  return (SECTIONS.find((s) => s.id === h)?.id ?? 'general') as SectionId;
};

export function App() {
  const [section, setSection] = useState<SectionId>(sectionFromHash);
  const ready = useSignal(false);

  useEffect(() => {
    let started = 0;
    const off = onIntent((i) => {
      // A later click on the panel's gear: follow its account and section.
      if (!started || i.at < started) return;
      if (i.account && i.account !== account.peek() && accounts.peek().includes(i.account)) void selectAccount(i.account);
      if (i.section) location.hash = i.section;
    });
    void init(new URLSearchParams(location.search).get('account')).then(() => {
      started = Date.now();
      ready.value = true;
    });
    const onHash = () => setSection(sectionFromHash());
    addEventListener('hashchange', onHash);
    // The hash may have changed between the first render and now.
    onHash();
    return () => {
      off();
      removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    document.title = `${SECTIONS.find((s) => s.id === section)!.name} - Tidings settings`;
    scrollTo(0, 0);
  }, [section]);

  return (
    <div class="page">
      <nav class="menu" aria-label="Settings">
        <h1>Settings</h1>
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} class={s.id === section ? 'on' : ''} aria-current={s.id === section ? 'page' : undefined}>
            {s.name}
            {s.id === 'log' && log.value.length > 0 && <span class="n">{log.value.length}</span>}
          </a>
        ))}
      </nav>
      <main class="card">
        {!ready.value ? null : !account.value ? (
          <Empty />
        ) : (
          <>
            {section === 'general' && <General />}
            {section === 'bundles' && <Bundles />}
            {section === 'home' && <Home />}
            {section === 'keys' && <Keys />}
            {section === 'log' && <Log />}
            {section === 'data' && <Data />}
          </>
        )}
      </main>
    </div>
  );
}

function Empty() {
  return (
    <section>
      <h2>Nothing here yet</h2>
      <p class="sub">Open Gmail once with the extension on. Its settings show up here after that.</p>
    </section>
  );
}

/* ---------- building blocks ---------- */

function Head({ title, sub, children }: { title: string; sub?: string; children?: ComponentChildren }) {
  return (
    <div class="head">
      <div class="grow">
        <h2>{title}</h2>
        {sub && <p class="sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Switch(props: { label: string; note?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label class={`row ${props.disabled ? 'disabled' : ''}`}>
      <span class="grow">
        <span class="lbl">{props.label}</span>
        {props.note && <span class="note">{props.note}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        class="switch"
        checked={props.on}
        disabled={props.disabled}
        onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)}
      />
    </label>
  );
}

function Choice<T extends string>(props: { label: string; note?: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="row">
      <span class="grow">
        <span class="lbl">{props.label}</span>
        {props.note && <span class="note">{props.note}</span>}
      </span>
      <div class="seg" role="radiogroup" aria-label={props.label}>
        {props.options.map((o) => (
          <button key={o.v} role="radio" aria-checked={o.v === props.value} class={o.v === props.value ? 'on' : ''} onClick={() => props.onChange(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Sq({ label }: { label: string }) {
  const c = knownLabels.value.get(label);
  return <span class="sq" style={c ? { background: c } : undefined} aria-hidden="true" />;
}

const leaf = (l: string) => l.split('/').pop() ?? l;

/* ---------- General ---------- */

function General() {
  const p = prefs.value;
  return (
    <section>
      <Head title="General" />
      <Switch label="After a bundle is emptied, go to the next one" on={p.autoAdvance} onChange={(v) => setPrefs({ autoAdvance: v })} />
      <h3>Split view</h3>
      <Switch label="Collapse the panel while an email is open" note="Gives the email more room. ← brings the panel back." on={p.autoCollapse} onChange={(v) => setPrefs({ autoCollapse: v })} />
      <Switch label="Hide the reading pane until an email is open" on={p.hideEmptyPane} onChange={(v) => setPrefs({ hideEmptyPane: v })} />
      <Switch label="Mark read as soon as an email opens" note="Gmail waits about 3 seconds, and forgets if you move on sooner." on={!!p.markReadOnOpen} onChange={(v) => setPrefs({ markReadOnOpen: v })} />
      <h3>Panel</h3>
      <div class="row">
        <span class="grow">
          <span class="lbl">Width</span>
          <span class="note">Same as dragging the panel's edge</span>
        </span>
        <input type="range" class="range" min={208} max={440} step={4} value={p.width} onInput={(e) => setPrefs({ width: +(e.currentTarget as HTMLInputElement).value })} aria-label="Panel width" />
        <span class="val">{p.width} px</span>
      </div>
    </section>
  );
}

/* ---------- Bundles ---------- */

function Bundles() {
  const s = settings.value;
  const known = [...knownLabels.value.keys()].sort((a, b) => a.localeCompare(b));
  return (
    <section>
      <Head title="Bundles" />
      <Choice
        label="A bundle is done when"
        value={s.countMode}
        options={[
          { v: 'all', label: 'No mail left' },
          { v: 'unread', label: 'No unread left' },
        ]}
        onChange={(v) => setSettings({ countMode: v })}
      />
      <Switch label="Hide bundles that are done" note="Pinned bundles always stay." on={s.hideDone !== false} onChange={(v) => setSettings({ hideDone: v })} />
      <Switch label="Show a No label bundle" note="Inbox mail with no label of yours." on={s.showNoLabel} onChange={(v) => setSettings({ showNoLabel: v })} />
      <Choice
        label="Nested labels"
        note={'For labels like "Clients/Acme"'}
        value={s.nested ?? 'leaf'}
        options={[
          { v: 'leaf', label: 'A bundle each' },
          { v: 'parent', label: 'One per top label' },
        ]}
        onChange={(v) => setSettings({ nested: v })}
      />

      <h3>Pinned</h3>
      <p class="note top">Pinned bundles stay at the top, in this order, even when done. Drag to reorder.</p>
      <OrderedList items={s.pinned} onChange={(pinned) => setSettings({ pinned })} />
      <AddLabel exclude={[...s.pinned, ...s.hidden]} known={s.nested === 'parent' ? [...new Set(known.map((l) => l.split('/')[0]!))] : known} verb="Pin" onAdd={(l) => setSettings({ pinned: [...s.pinned, l] })} />

      <h3>Hidden</h3>
      <p class="note top">Labels that never become a bundle. Their mail goes to its other labels, or No label.</p>
      <OrderedList items={s.hidden} onChange={(hidden) => setSettings({ hidden })} sortable={false} />
      <AddLabel exclude={[...s.hidden, ...s.pinned]} known={known} verb="Hide" onAdd={(l) => setSettings({ hidden: [...s.hidden, l] })} />
    </section>
  );
}

function OrderedList({ items, onChange, sortable = true }: { items: string[]; onChange: (v: string[]) => void; sortable?: boolean }) {
  const [drag, setDrag] = useState<number | null>(null);
  if (!items.length) return null;
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    onChange(next);
  };
  return (
    <ul class="items">
      {items.map((l, i) => (
        <li
          key={l}
          class={drag === i ? 'dragging' : ''}
          draggable={sortable}
          onDragStart={(e) => {
            setDrag(i);
            e.dataTransfer?.setData('text/plain', l);
          }}
          onDragOver={(e) => {
            if (drag === null) return;
            e.preventDefault();
            if (drag !== i) {
              move(drag, i);
              setDrag(i);
            }
          }}
          onDragEnd={() => setDrag(null)}
          onKeyDown={(e) => {
            if (!sortable || !e.altKey) return;
            if (e.key === 'ArrowUp') move(i, i - 1);
            if (e.key === 'ArrowDown') move(i, i + 1);
          }}
        >
          {sortable && (
            <span class="grip" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
            </span>
          )}
          <Sq label={l} />
          <span class="grow" title={l}>
            {leaf(l)}
            {l.includes('/') && <span class="path"> {l.slice(0, l.lastIndexOf('/'))}</span>}
          </span>
          {sortable && (
            <>
              <button class="ic" aria-label={`Move ${leaf(l)} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 14 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
              <button class="ic" aria-label={`Move ${leaf(l)} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </>
          )}
          <button class="ic" aria-label={`Remove ${leaf(l)}`} onClick={() => onChange(items.filter((x) => x !== l))}>
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddLabel({ exclude, known, verb, onAdd }: { exclude: string[]; known: string[]; verb: string; onAdd: (l: string) => void }) {
  const opts = known.filter((l) => !exclude.includes(l));
  if (!opts.length) return null;
  return (
    <div class="add">
      <select
        class="field"
        aria-label={`${verb} a label`}
        value=""
        onChange={(e) => {
          const v = (e.currentTarget as HTMLSelectElement).value;
          if (v) onAdd(v);
          (e.currentTarget as HTMLSelectElement).value = '';
        }}
      >
        <option value="">{verb} a label…</option>
        {opts.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ---------- Home ---------- */

function Home() {
  const home = settings.value.home;
  const set = (h: HomeSection[]) => setSettings({ home: h });
  const edit = (i: number, patch: Partial<HomeSection>) => set(home.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= home.length) return;
    const next = [...home];
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };
  return (
    <section>
      <Head title="Home" sub="Your to-do list at the top of the panel: one Gmail search per section. Mail stays in Home after you archive it, until it no longer matches." />
      <Switch
        label="Show sections as separate cards"
        note="Each section gets its own card, like Multiple Inboxes. Sections are sorted by what a row shows: label:, is:starred, is:important, is:unread, in:inbox. Mail a section's search can't be told apart by goes under Other."
        on={settings.value.homeLayout !== 'list'}
        onChange={(v) => setSettings({ homeLayout: v ? 'sections' : 'list' })}
      />
      <div class="homehead">
        <span>Name</span>
        <span>Gmail search</span>
      </div>
      <ul class="items home">
        {home.map((h, i) => (
          <li key={h.id}>
            <input class="field name" value={h.name} aria-label="Section name" onChange={(e) => edit(i, { name: (e.currentTarget as HTMLInputElement).value })} />
            <input class="field q" value={h.query} aria-label="Gmail search" spellcheck={false} placeholder="is:starred" onChange={(e) => edit(i, { query: (e.currentTarget as HTMLInputElement).value })} />
            <button class="ic" aria-label={`Move ${h.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 14 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button class="ic" aria-label={`Move ${h.name} down`} disabled={i === home.length - 1} onClick={() => move(i, 1)}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button class="ic" aria-label={`Remove ${h.name}`} disabled={home.length === 1} onClick={() => set(home.filter((_, j) => j !== i))}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            </button>
          </li>
        ))}
      </ul>
      <div class="examples" aria-label="Example searches">
        <span>Examples</span>
        {['is:starred', 'label:to-reply', 'from:boss@acme.com'].map((q) => (
          <code key={q}>{q}</code>
        ))}
      </div>
      <button class="btn tonal" onClick={() => set([...home, { id: `s${Date.now().toString(36)}`, name: 'New section', query: '' }])}>
        Add section
      </button>
    </section>
  );
}

/* ---------- Keys ---------- */

function Keys() {
  const off = prefs.value.keysOff ?? [];
  return (
    <section>
      <Head title="Keys" sub="Shortcuts the extension adds to Gmail. Turn one off if it clashes with something you use." />
      <ul class="keys">
        {KEYS.map((k) => (
          <li key={k.what}>
            <span class="kk">
              {k.keys.map((c) => (
                <kbd key={c}>{c}</kbd>
              ))}
            </span>
            <span class="grow">
              <span class="lbl">{k.what}</span>
              {k.note && <span class="note">{k.note}</span>}
            </span>
            {k.id ? (
              <input
                type="checkbox"
                role="switch"
                class="switch"
                aria-label={`${k.what} on`}
                checked={!off.includes(k.id)}
                onChange={(e) => {
                  const on = (e.currentTarget as HTMLInputElement).checked;
                  setPrefs({ keysOff: on ? off.filter((x) => x !== k.id) : [...off, k.id!] });
                }}
              />
            ) : (
              <span class="note always">Always on</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Label log ---------- */

const DAY = 86400000;

function Log() {
  const all = log.value;
  const p = prefs.value;
  const [q, setQ] = useState('');
  const [days, setDays] = useState(0);
  const [lab, setLab] = useState('');
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState(false);
  const labels = useMemo(() => [...new Set(all.flatMap((e) => [...e.before, ...e.after]))].sort((a, b) => a.localeCompare(b)), [all]);
  const shown = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const since = days ? Date.now() - days * DAY : 0;
    return all.filter(
      (e) =>
        (!since || Date.parse(e.at) >= since) &&
        (!lab || e.before.includes(lab) || e.after.includes(lab)) &&
        (!ql || [e.subject, e.from, ...e.before, ...e.after].some((x) => x.toLowerCase().includes(ql))),
    );
  }, [all, q, days, lab]);
  const stamp = new Date().toISOString().slice(0, 10);
  const filtered = shown.length !== all.length;

  return (
    <section class="log">
      <Head title={`${all.length} label ${all.length === 1 ? 'change' : 'changes'}`} sub="Every time you change a mail's labels by hand. Material for improving your label rules.">
        <button class="btn tonal" disabled={!shown.length} onClick={() => download(`label-changes-${stamp}.csv`, labelLogCsv(shown), 'text/csv')}>
          Download CSV
        </button>
        <button class="btn tonal" disabled={!shown.length} onClick={() => download(`label-changes-${stamp}.json`, labelLogJson(shown), 'application/json')}>
          JSON
        </button>
        <button
          class="btn tonal"
          disabled={!shown.length}
          onClick={() =>
            void navigator.clipboard.writeText(labelLogJson(shown)).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </Head>
      {filtered && <p class="note top">Downloads and Copy take the {shown.length} shown.</p>}

      <div class="filters">
        <input class="field search" type="search" placeholder="Search subject, sender, label" value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} aria-label="Search the log" />
        <select class="field" value={String(days)} onChange={(e) => setDays(+(e.currentTarget as HTMLSelectElement).value)} aria-label="Time">
          <option value="0">All time</option>
          <option value="1">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <select class="field" value={lab} onChange={(e) => setLab((e.currentTarget as HTMLSelectElement).value)} aria-label="Label">
          <option value="">Any label</option>
          {labels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {shown.length ? (
        <div class="tablewrap">
          <table class="t">
            <colgroup>
              <col class="c-date" />
              <col class="c-from" />
              <col />
              <col class="c-chg" />
            </colgroup>
            <thead>
              <tr>
                <th>Date</th>
                <th>From</th>
                <th>Subject</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 500).map((e) => (
                <LogRow key={e.thread + e.at} e={e} />
              ))}
            </tbody>
          </table>
          {shown.length > 500 && <p class="note top">Showing the newest 500. Downloads have all {shown.length}.</p>}
        </div>
      ) : (
        <p class="empty">{all.length ? 'No changes match.' : 'No label changes yet. Change a mail’s labels in Gmail and it shows up here.'}</p>
      )}

      <div class="narrow">
      <h3>Recording</h3>
      <Switch label="Record label changes" on={p.logOn !== false} onChange={(v) => setPrefs({ logOn: v })} />
      <div class="row">
        <span class="grow">
          <span class="lbl">Keep the newest</span>
          <span class="note">Older changes drop off.</span>
        </span>
        <select class="field" value={String(p.logMax ?? LOG_MAX)} onChange={(e) => setPrefs({ logMax: +(e.currentTarget as HTMLSelectElement).value })} aria-label="Keep the newest">
          {[500, 1000, 3000, 10000].map((n) => (
            <option key={n} value={n}>
              {n.toLocaleString()} changes
            </option>
          ))}
        </select>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Clear the log</span>
          <span class="note">Download it first if you want to keep it.</span>
        </span>
        <button
          class={`btn text ${sure ? 'danger' : ''}`}
          disabled={!all.length}
          onClick={() => {
            if (!sure) {
              setSure(true);
              setTimeout(() => setSure(false), 3000);
              return;
            }
            clearLog();
            setSure(false);
          }}
        >
          {sure ? `Clear all ${all.length}?` : 'Clear'}
        </button>
      </div>
      </div>
    </section>
  );
}

function Chip({ l, old }: { l: string; old?: boolean }) {
  return (
    <span class={`chip ${old ? 'old' : ''}`} title={l}>
      <Sq label={l} />
      {leaf(l)}
    </span>
  );
}

function LogRow({ e }: { e: LabelChange }) {
  const d = new Date(e.at);
  const date = d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <tr>
      <td class="dim" title={d.toLocaleString()}>
        {date}
      </td>
      <td title={e.from}>{e.from}</td>
      <td title={e.subject}>
        {e.link ? (
          <a href={e.link} target="_blank" rel="noreferrer">
            {e.subject || '(no subject)'}
          </a>
        ) : (
          e.subject || '(no subject)'
        )}
      </td>
      <td class="chg">
        {e.removed.map((l) => (
          <Chip key={'r' + l} l={l} old />
        ))}
        {e.before.length === 0 && <span class="dim">No label</span>}
        <span class="arrow" aria-label="to">
          →
        </span>
        {e.added.map((l) => (
          <Chip key={'a' + l} l={l} />
        ))}
        {e.after.length === 0 && <span class="dim">No label</span>}
        {e.added.length === 0 && e.after.length > 0 && <span class="dim">(removed)</span>}
      </td>
    </tr>
  );
}

/* ---------- Backup ---------- */

function Data() {
  const [msg, setMsg] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <section>
      <Head title="Backup" sub="Settings sync to your other browsers by themselves. A file is for keeping a copy, or setting up someone else." />
      <div class="row">
        <span class="grow">
          <span class="lbl">Export settings</span>
          <span class="note">Bundles, Home, keys and the options on this page</span>
        </span>
        <button class="btn tonal" onClick={() => download(`gmail-bundles-settings-${stamp}.json`, exportSettings(), 'application/json')}>
          Export
        </button>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Import settings</span>
          <span class="note">{msg ?? 'Replaces what is set now'}</span>
        </span>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = (e.currentTarget as HTMLInputElement).files?.[0];
            if (!f) return;
            const err = importSettings(await f.text());
            setMsg(err ?? `Imported ${f.name}`);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
        />
        <button class="btn tonal" onClick={() => file.current?.click()}>
          Import
        </button>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Reset to defaults</span>
          <span class="note">The label log is kept</span>
        </span>
        <button
          class={`btn text ${sure ? 'danger' : ''}`}
          onClick={() => {
            if (!sure) {
              setSure(true);
              setTimeout(() => setSure(false), 3000);
              return;
            }
            resetSettings();
            setSure(false);
            setMsg(null);
          }}
        >
          {sure ? 'Reset everything?' : 'Reset'}
        </button>
      </div>
    </section>
  );
}
