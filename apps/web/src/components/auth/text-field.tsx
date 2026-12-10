'use client';

import { useId } from 'react';

export function TextField({
  label,
  value,
  onChange,
  onBlur,
  message,
  hint,
  type = 'text',
  autoComplete,
  dir,
  reveal,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  message?: string;
  hint?: string;
  type?: string;
  autoComplete?: string;
  dir?: 'ltr';
  reveal?: { shown: boolean; show: string; hide: string; onToggle: () => void };
}) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className="ax-field-block">
      <div className="ax-label-row">
        <label htmlFor={id}>{label}</label>
        {reveal ? (
          <button className="ax-reveal" type="button" aria-pressed={reveal.shown} aria-label={reveal.shown ? reveal.hide : reveal.show} onClick={reveal.onToggle}>
            {reveal.shown ? reveal.hide : reveal.show}
          </button>
        ) : null}
      </div>
      <input
        id={id}
        className={message ? 'ax-field invalid' : 'ax-field'}
        type={reveal?.shown ? 'text' : type}
        dir={dir}
        value={value}
        autoComplete={autoComplete}
        aria-invalid={message ? true : undefined}
        aria-describedby={message || hint ? messageId : undefined}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
      {message ? <p id={messageId} className="ax-hint" role="alert">{message}</p> : hint ? <p id={messageId} className="ax-policy">{hint}</p> : null}
    </div>
  );
}
