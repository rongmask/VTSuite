import React, { useState } from 'react';

export function Form({ submit, children, className = '' }) {
  const [error, fail] = useState(''),
    [busy, set] = useState(false);
  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        if (busy) return;
        set(true);
        fail('');
        try {
          await submit(Object.fromEntries(new FormData(f)));
        } catch (e) {
          fail(e.message);
        } finally {
          set(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        {children}
        {error && (
          <p role="alert" className="ae-error">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
export function Input({ title, name, type = 'text', ...props }) {
  return (
    <label>
      {title}
      <input required name={name} type={type} maxLength={type === 'password' ? 128 : 64} {...props} />
    </label>
  );
}
