
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { AlertCircle, ArrowRight, LoaderCircle } from 'lucide-react';

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary'|'secondary'|'danger'|'quiet'; busy?: boolean; children: ReactNode
}) {
  const { tone = 'secondary', busy, children, className = '', disabled, ...other } = props;
  return <button {...other} disabled={disabled || busy} className={'button button-' + tone + ' ' + className}>
    {busy && <LoaderCircle size={16} className="spin" aria-hidden="true" />}{children}
  </button>;
}
export function Panel(props: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return <section {...props} className={'panel ' + (props.className || '')}>{props.children}</section>;
}
export function Empty(props: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state">
    <div className="empty-symbol" aria-hidden="true">—</div>
    <h3>{props.title}</h3><p>{props.description}</p>{props.action}
  </div>;
}
export function ErrorBox({ message }: { message: string }) {
  return message ? <div className="error-box" role="alert"><AlertCircle size={17} aria-hidden="true" />{message}</div> : null;
}
export function Heading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="section-heading">
    <div><h2>{title}</h2><p>{subtitle}</p></div>{action && <div className="heading-action">{action}</div>}
  </div>;
}
export function State({ value }: { value: string }) {
  const name = value.replace(/_/g, ' ');
  return <span className={'state state-' + value.toLowerCase()}>{name}</span>;
}
export function ActionLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="action-link" type="button" onClick={onClick}>{children}<ArrowRight size={15} aria-hidden="true" /></button>;
}
export function Busy() { return <div className="loading-line" role="status">Loading…</div>; }
