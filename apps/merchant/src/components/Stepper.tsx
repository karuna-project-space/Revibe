'use client';

interface StepperProps {
  steps: string[];
  current: number;
  /** Optional click handler — only fires for indices `< current` (already done). */
  onJump?: (index: number) => void;
}

export function Stepper({ steps, current, onJump }: StepperProps) {
  return (
    <ol className="flex flex-wrap items-center gap-y-2">
      {steps.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'active' : 'todo';
        const clickable = state === 'done' && !!onJump;
        return (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button"
              onClick={clickable ? () => onJump?.(i) : undefined}
              disabled={!clickable}
              className={[
                'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition',
                state === 'done' &&
                  'bg-accent text-bg ' +
                    (clickable ? 'hover:bg-accent/80 cursor-pointer' : ''),
                state === 'active' && 'border border-accent text-accent',
                state === 'todo' && 'border border-neutral-800 text-neutral-500',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={
                state === 'done'
                  ? `${label} (done — click to revisit)`
                  : state === 'active'
                    ? `${label} (current step)`
                    : `${label} (upcoming)`
              }
            >
              {state === 'done' ? (
                <CheckIcon />
              ) : (
                <span>{i + 1}</span>
              )}
            </button>
            <span
              className={
                state === 'todo'
                  ? 'text-sm text-neutral-500'
                  : state === 'active'
                    ? 'text-sm text-cream'
                    : clickable
                      ? 'text-sm text-cream-muted hover:text-cream cursor-pointer'
                      : 'text-sm text-cream-muted'
              }
              onClick={clickable ? () => onJump?.(i) : undefined}
            >
              {label}
            </span>
            {i < steps.length - 1 && (
              <span
                className={`mx-2 h-px w-8 ${
                  i < current ? 'bg-accent' : 'bg-neutral-800'
                }`}
                aria-hidden
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2 6.5L5 9.5L10 3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
