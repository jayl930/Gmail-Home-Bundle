import { useState } from 'preact/hooks';
import {
  checkEnvironment,
  checkInboxRows,
  checkLabelSearches,
  checkReaderFocus,
  checkSyntheticKeys,
  readerState,
  watchKeys,
  type Finding,
  type KeyRecord,
} from '../../lib/probe/probe';
import { keyLayerPaused } from '../../lib/state';

type Step = 'auto' | 'list' | 'spare' | 'reader';

const STEPS: { id: Step; title: string; how: string; keys?: string[]; max?: number }[] = [
  { id: 'auto', title: 'Automatic checks', how: 'Reads the inbox, tries label searches, and sends j/k to Gmail. The bundles panel’s arrow keys are paused while a step runs. Takes about 20 seconds. Gmail will jump between views; leave it alone until it finishes.' },
  { id: 'list', title: 'Arrow keys in the list', how: 'Press Start, then press these keys one at a time:', keys: ['↓', '↓', '↑'], max: 3 },
  { id: 'spare', title: 'Spare keys', how: 'Press Start, then press these keys one at a time. Nothing will be archived; no email is selected.', keys: ['Shift E', '\\', 'Esc'], max: 3 },
  { id: 'reader', title: 'Arrow keys in an email', how: 'Open any email first, the way you normally read (right split or full view). Then press Start and press:', keys: ['↓', '↓', '←'], max: 3 },
];

export function ProbeCard() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Step | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [done, setDone] = useState<Set<Step>>(new Set());
  const [pressed, setPressed] = useState(0);
  const [copied, setCopied] = useState(false);

  const log = (f: Finding) => setFindings((fs) => [...fs.filter((x) => x.step !== f.step), f]);
  const finish = (s: Step) => {
    setDone((d) => new Set(d).add(s));
    setBusy(null);
    setPressed(0);
  };

  async function run(step: Step) {
    setBusy(step);
    keyLayerPaused.value = true;
    try {
      if (step === 'auto') {
        checkEnvironment(log);
        const labels = await checkInboxRows(log);
        await checkLabelSearches(log, labels);
        await checkSyntheticKeys(log);
      } else {
        const def = STEPS.find((s) => s.id === step)!;
        const startState = readerState();
        (document.activeElement as HTMLElement | null)?.blur?.();
        const recs = await watchKeys({ max: def.max!, timeout: 30000, onKey: (_r, n) => setPressed(n) });
        log(summarizeKeys(def.title, recs, startState));
        if (step === 'reader') await checkReaderFocus(log);
      }
    } catch (e) {
      log({ step: `Error in ${step}`, ok: false, summary: String(e) });
    }
    keyLayerPaused.value = false;
    finish(step);
  }

  async function copy() {
    const report = {
      probe: 'gmail-bundles milestone 1',
      version: browser.runtime.getManifest().version,
      at: new Date().toISOString(),
      findings,
    };
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!open) {
    return (
      <button class="pill" onClick={() => setOpen(true)}>
        Bundles probe
      </button>
    );
  }

  return (
    <section class="card" aria-label="Gmail Bundles probe">
      <header>
        <div>
          <h1>Bundles probe</h1>
          <p class="sub">Milestone 1 · checks only, nothing is changed in your mail</p>
        </div>
        <button
          class="ghost"
          title="Reload the extension (after replacing its files), then this page"
          aria-label="Reload extension"
          onClick={() => {
            void browser.runtime.sendMessage({ type: 'gb:reload' });
            setTimeout(() => location.reload(), 600);
          }}
        >
          ↻
        </button>
        <button class="ghost" aria-label="Minimise" onClick={() => setOpen(false)}>
          –
        </button>
      </header>
      <ol class="steps">
        {STEPS.map((s, i) => (
          <li class={busy === s.id ? 'on' : done.has(s.id) ? 'done' : ''} key={s.id}>
            <span class="n">{done.has(s.id) ? '✓' : i + 1}</span>
            <div class="body">
              <b>{s.title}</b>
              <p>{s.how}</p>
              {s.keys && (
                <p class="keys">
                  {s.keys.map((k, j) => (
                    <kbd class={busy === s.id && j < pressed ? 'hit' : ''} key={j}>
                      {k}
                    </kbd>
                  ))}
                </p>
              )}
              {busy === s.id && s.keys && <p class="live">Listening… press the keys now.</p>}
            </div>
            <button class="go" disabled={!!busy} onClick={() => run(s.id)}>
              {busy === s.id ? 'Running' : done.has(s.id) ? 'Again' : 'Start'}
            </button>
          </li>
        ))}
      </ol>
      {findings.length > 0 && (
        <ul class="findings">
          {findings.map((f) => (
            <li key={f.step} class={f.ok === true ? 'ok' : f.ok === false ? 'bad' : 'info'}>
              <b>{f.step}</b>
              <span>{f.summary}</span>
            </li>
          ))}
        </ul>
      )}
      <footer>
        <span>When all four are done, copy the report and paste it in the project thread.</span>
        <button class="primary" disabled={!findings.length || !!busy} onClick={copy}>
          {copied ? 'Copied' : 'Copy report'}
        </button>
      </footer>
    </section>
  );
}

function summarizeKeys(step: string, recs: KeyRecord[], start: ReturnType<typeof readerState>): Finding {
  if (!recs.length) return { step, ok: false, summary: 'No key presses were seen. Click on Gmail’s list once, then try again.' };
  const parts = recs.map((r) => {
    const name = (r.mods ? r.mods + '+' : '') + r.key;
    const what = [
      r.rowClassChanges.length ? 'cursor moved' : '',
      r.scrolled ? 'scrolled' : '',
      r.hashAfter !== r.hashBefore ? 'view changed' : '',
      !r.reachedWindowBubble ? 'Gmail stopped it' : r.defaultPrevented ? 'Gmail handled it' : '',
    ]
      .filter(Boolean)
      .join(', ');
    return `${name}: ${what || 'nothing happened'}`;
  });
  return { step, ok: null, summary: parts.join(' · '), data: { start, keys: recs } };
}
