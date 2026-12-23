import { keepMine, shown } from './conflicts';
import type { AnyDraft } from './conflicts';
import { useWatch } from './use-watch';

/** The fields that both sides changed. Works with the draft of any form. */
export function DraftConflicts({ draft }: { draft: AnyDraft }) {
  // Reading the whole status renders again whenever the draft changes. React
  // Compiler cannot see that `draft.changes()` depends on it.
  'use no memo';
  const { conflicts } = useWatch(draft.watchStatus).value;
  if (conflicts === 0) return null;

  return (
    <ul>
      {draft
        .changes()
        .filter(change => change.conflict)
        .map(change => (
          <li key={change.id}>
            {change.path.join('.')} is now {shown(change.source)}. You entered{' '}
            {shown(change.after)}.
            <button
              type="button"
              onClick={() => draft.resolve(change, 'source')}
            >
              Use theirs
            </button>
            <button type="button" onClick={() => keepMine(draft, change)}>
              Keep mine
            </button>
          </li>
        ))}
    </ul>
  );
}
