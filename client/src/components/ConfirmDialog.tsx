import type { NewsletterGroup } from '../../../server/src/types.ts';

interface ConfirmDialogProps {
  groups: NewsletterGroup[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({ groups, onCancel, onConfirm }: ConfirmDialogProps) {
  return (
    <div className="scrim" onClick={onCancel}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <h3>Unsubscribe from {groups.length}?</h3>
        <p>
          This runs in the background: a one-click POST where the sender supports it, an
          unsubscribe mail sent from your address where it does not, and a real browser click
          as a last resort. Some of it cannot be undone.
        </p>

        <div className="list">
          {groups.map((group) => (
            <div key={group.key}>
              {group.name} <span style={{ color: 'var(--dimmer)' }}>· {group.address}</span>
            </div>
          ))}
        </div>

        <div className="actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="danger" onClick={onConfirm}>
            Unsubscribe
          </button>
        </div>
      </div>
    </div>
  );
}
