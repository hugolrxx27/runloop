import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../i18n';
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-in"><i className="grab" /><h2>{title}</h2>{children}</div>
    </dialog>
  );
}
export function ConfirmDelete({ what, onYes, onClose }: { what: string; onYes: () => void; onClose: () => void }) {
  return <Sheet title={t.library.ask} onClose={onClose}><p>{t.library.gone(what)}</p><button className="danger" onClick={() => { onYes(); onClose(); }}>{t.library.remove}</button><button className="second" onClick={onClose}>{t.library.keep}</button></Sheet>;
}
