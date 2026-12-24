import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Dialog({ title, close, children, required = false }: {
  title: string; close: () => void; children: ReactNode; required?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby={heading} onCancel={event => {
    event.preventDefault();
    if (!required) close();
  }} onClick={event => { if (!required && event.target === dialog.current) close(); }}>
    <article>
      <h2 id={heading}>{title}</h2>
      {children}
    </article>
  </dialog>;
}
