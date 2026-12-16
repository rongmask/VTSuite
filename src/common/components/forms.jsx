import React from 'react';

export function Field({ label, optional, wide, children }) {
  return (
    <label className={wide ? 'ae-full' : ''}>
      <span>
        {label}
        {!optional && <em> *</em>}
      </span>
      {children}
    </label>
  );
}
export function Title({ name, children }) {
  return (
    <div className="ae-title">
      <h2>{name}</h2>
      {children}
    </div>
  );
}
