import { activeKey, bundles } from '../../lib/state';
import { archiveBundle, deleteBundle } from '../../lib/keys/bundleArchive';

/**
 * Above Gmail's list while a bundle is open: label square, name, counts,
 * and the bundle actions (same as ⇧E / ⇧D in the panel).
 */
export function BundleHeader() {
  const key = activeKey.value;
  const b = key ? bundles.value.find((x) => x.key === key) : undefined;
  if (!b) return null;
  const counts = b.done
    ? 'All clear'
    : `${b.total} ${b.total === 1 ? 'conversation' : 'conversations'}${b.unread ? `, ${b.unread} unread` : ''}`;
  const full = b.parent ? `${b.parent}/${b.name}` : b.name;
  return (
    <section class="bh" aria-label={`Bundle ${b.name}`}>
      <div class="bh-main">
        <div class="bh-title">
          {b.kind === 'home' ? (
            <svg class="bh-home" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
              <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor" />
            </svg>
          ) : (
            <span class="bh-sq" style={b.color ? { '--sw': b.color } : undefined} aria-hidden="true" />
          )}
          <h1 title={full}>{b.name}</h1>
        </div>
        <div class="bh-sub">{counts}</div>
      </div>
      {b.kind === 'label' && !b.done && (
        <div class="bh-acts">
          <button class="bh-btn" title="Archive every conversation in this bundle" onClick={() => void archiveBundle(b)}>
            Archive all <kbd>⇧E</kbd>
          </button>
          <button class="bh-btn" title="Move every conversation in this bundle to Trash" onClick={() => void deleteBundle(b)}>
            Trash all <kbd>⇧D</kbd>
          </button>
        </div>
      )}
    </section>
  );
}
