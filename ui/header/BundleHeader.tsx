import { activeKey, allKey, bundles } from '../../lib/state';
import type { Bundle } from '../../lib/bundles/group';
import { toggleViewAll } from '../../lib/keys/viewAll';
import { keyOn } from '../../lib/keys/catalog';
import { archiveBundle, deleteBundle } from '../../lib/keys/bundleArchive';
import { ROW_STYLE } from '../../lib/gmail-dom/skin';

/**
 * Above Gmail's list while a bundle is open: label square, name, counts,
 * and the bundle actions (same as ⇧E / ⇧D in the panel).
 */
/**
 * The bundle on screen. One just emptied (Shift+E, or e on its last mail)
 * leaves the bundle list while its search is still on screen for a frame or
 * two: keep showing it until the next list takes over, or the header blinked
 * out (QA 2026-12-12).
 */
let lastShown: Bundle | undefined;
export function shownBundle(): Bundle | undefined {
  const key = activeKey.value ?? allKey.value;
  const b = key ? bundles.value.find((x) => x.key === key) : undefined;
  if (b) lastShown = b;
  return b ?? (key && lastShown?.key === key ? lastShown : undefined);
}

export function BundleHeader() {
  const all = !activeKey.value && !!allKey.value;
  const b = shownBundle();
  if (!b) return null;
  // Gmail already shows the total (1–11 of 11), so the header only says what is new.
  const fresh = all ? 'All mail' : b.done ? 'All clear' : b.unread ? `${b.unread} new` : '';
  const canViewAll = b.kind === 'label' && b.pinned && !!b.allQuery;
  const vKey = keyOn('viewAll') ? <kbd>⇧V</kbd> : null;
  const full = b.parent ? `${b.parent}/${b.name}` : b.name;
  return (
    <section class={ROW_STYLE === 'B' ? 'bh inset' : 'bh'} aria-label={`Bundle ${b.name}`}>
      {b.kind === 'home' ? (
        <svg class="bh-home" viewBox="0 0 16 16" width="17" height="17" aria-hidden="true">
          <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor" />
        </svg>
      ) : (
        <span class="bh-dot" style={b.color ? { '--sw': b.color } : undefined} aria-hidden="true" />
      )}
      <h1 title={full}>{b.name}</h1>
      {fresh && <span class="bh-new">{fresh}</span>}
      <span class="bh-fill" />
      {(canViewAll || (b.kind === 'label' && !b.done && !all)) && (
        <div class="bh-acts">
          {canViewAll && (
            <button
              class="bh-btn"
              title={all ? 'Back to this bundle’s inbox mail' : 'Every conversation with this label, archived ones too'}
              onClick={() => toggleViewAll()}
            >
              {all ? 'Inbox only' : 'View all'} {vKey}
            </button>
          )}
          {!b.done && !all && (
            <>
              <button class="bh-btn" title="Archive every conversation in this bundle" onClick={() => void archiveBundle(b)}>
                Archive all <kbd>⇧E</kbd>
              </button>
              <button class="bh-btn" title="Move every conversation in this bundle to Trash" onClick={() => void deleteBundle(b)}>
                Trash all <kbd>⇧D</kbd>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
