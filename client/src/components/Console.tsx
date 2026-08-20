import { useEffect, useRef } from 'react';

interface ConsoleProps {
  label: string;
  logs: string[];
  progress: { done: number; total: number; label: string } | null;
}

export function Console({ label, logs, progress }: ConsoleProps) {
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logs, progress]);

  const percent =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="console">
      <div className="console-inner">
        <div className="console-top">
          <span className="console-label">
            <span className="pulse" />
            {label}
          </span>
          {progress ? (
            <span className="note" style={{ color: 'var(--dim)' }}>
              {progress.done} / {progress.total} · {progress.label}
            </span>
          ) : null}
        </div>

        <div className="meter">
          <i style={{ width: `${percent}%` }} />
        </div>

        <div className="log" ref={logRef}>
          {logs.map((line, index) => (
            <div key={`${index}-${line}`}>{line}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
