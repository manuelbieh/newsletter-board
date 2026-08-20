import type { NewsletterGroup, UnsubResult } from '../../../server/src/types.ts';

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const METHOD_LABEL: Record<NewsletterGroup['method'], string> = {
  'one-click': 'one-click',
  http: 'http',
  mailto: 'mailto',
  'body-link': 'body link',
  none: 'none found',
};

interface BoardProps {
  groups: NewsletterGroup[];
  selected: Set<string>;
  results: Map<string, UnsubResult>;
  history: Set<string>;
  busy: boolean;
  onToggle: (key: string) => void;
  onToggleAll: () => void;
}

export function Board({
  groups,
  selected,
  results,
  history,
  busy,
  onToggle,
  onToggleAll,
}: BoardProps) {
  const selectableCount = groups.filter((group) => group.method !== 'none').length;
  const allSelected = selectableCount > 0 && selected.size === selectableCount;

  return (
    <div className="board">
      <div className="board-head">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={onToggleAll}
          disabled={busy || selectableCount === 0}
          aria-label="Select all"
        />
        <span>Sender</span>
        <span>Mails</span>
        <span className="col-date">Latest</span>
        <span>Method</span>
        <span className="col-outcome">Outcome</span>
      </div>

      {groups.map((group, index) => {
        const result = results.get(group.key);
        const isSelected = selected.has(group.key);
        const seenBefore = history.has(group.key);

        return (
          <div
            key={group.key}
            className={`row${isSelected ? ' selected' : ''}`}
            style={{ ['--i' as string]: index }}
          >
            <input
              type="checkbox"
              checked={isSelected}
              disabled={busy || group.method === 'none'}
              onChange={() => onToggle(group.key)}
              aria-label={`Select ${group.name}`}
            />

            <div className="sender">
              <div className="name">{group.name}</div>
              <div className="addr">
                {group.address}
                {seenBefore ? ' · handled before' : ''}
              </div>
            </div>

            <div className="count">{group.count}</div>
            <div className="date">{dateFormat.format(new Date(group.latestDate))}</div>

            <div>
              <span className={`chip ${group.method}`}>{METHOD_LABEL[group.method]}</span>
            </div>

            <div className="outcome col-outcome">
              {result ? (
                <>
                  <span className={`chip flap ${result.status}`}>{result.status}</span>
                  {result.screenshot ? (
                    <a
                      href={`/api/screenshots/${result.screenshot}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      screenshot
                    </a>
                  ) : null}
                  {result.status === 'manual' && result.url ? (
                    <a href={result.url} target="_blank" rel="noreferrer">
                      open link
                    </a>
                  ) : null}
                  <span className="note" title={result.message}>
                    {result.message}
                  </span>
                </>
              ) : (
                <span className="note">{group.subjects[0] ?? ''}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
