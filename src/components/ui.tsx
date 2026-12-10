import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, RefreshCw, Star, WifiOff, X } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent' | 'dark';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:brightness-95 shadow-sm',
  accent: 'bg-accent text-dark hover:brightness-95 shadow-sm',
  dark: 'bg-dark text-white hover:brightness-110 shadow-sm',
  secondary: 'bg-white text-ink ring-1 ring-gray-300 hover:bg-gray-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  ghost: 'text-ink hover:bg-black/5',
};
const SIZES = { sm: 'px-3 py-1.5 text-sm rounded-lg', md: 'px-4 py-2.5 text-base rounded-xl', lg: 'px-5 py-3.5 text-lg rounded-2xl' };

export function Button({ variant = 'primary', size = 'md', loading, className = '', children, disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZES; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Badge({ className = '', children }: { className?: string; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${className}`}>{children}</span>;
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-gray-500" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 px-6 py-12 text-center text-gray-500">
      {icon}
      <p className="text-lg font-semibold text-gray-700">{title}</p>
      {children && <div className="max-w-md text-sm">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry, title }: { error: { message: string; network?: boolean } | string; onRetry?: () => void; title?: string }) {
  const msg = typeof error === 'string' ? error : error.message;
  const network = typeof error !== 'string' && error.network;
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200" role="alert">
      {network ? <WifiOff className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />}
      <div className="flex-1">
        <p className="font-semibold">{title ?? (network ? 'Sem conexão' : 'Algo deu errado')}</p>
        <p className="text-sm">{msg}</p>
      </div>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw className="h-4 w-4" /> Tentar de novo</Button>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`animate-pop flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl outline-none sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 className="text-lg font-bold text-dark">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-gray-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Toasts ----------
type ToastKind = 'success' | 'error' | 'info';
interface ToastItem { id: number; kind: ToastKind; text: string }
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3 no-print" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`animate-pop pointer-events-auto flex max-w-md items-start gap-2 rounded-2xl px-4 py-3 text-sm font-medium shadow-lg ring-1 ${
            t.kind === 'success' ? 'bg-green-600 text-white ring-green-700' : t.kind === 'error' ? 'bg-red-600 text-white ring-red-700' : 'bg-dark text-white ring-black'}`}>
            {t.kind === 'success' ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : t.kind === 'error' ? <AlertTriangle className="h-5 w-5 shrink-0" /> : <Info className="h-5 w-5 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Confirmação ----------
interface ConfirmOpts { title: string; message?: ReactNode; confirmText?: string; danger?: boolean; input?: { label: string; placeholder?: string; required?: boolean } }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<{ ok: boolean; value: string }>>(async () => ({ ok: false, value: '' }));
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (r: { ok: boolean; value: string }) => void }) | null>(null);
  const [value, setValue] = useState('');
  const ask = useCallback((o: ConfirmOpts) => new Promise<{ ok: boolean; value: string }>((resolve) => { setValue(''); setState({ ...o, resolve }); }), []);
  const close = (ok: boolean) => { state?.resolve({ ok, value: value.trim() }); setState(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title ?? ''}
        footer={<>
          <Button variant="secondary" onClick={() => close(false)}>Voltar</Button>
          <Button variant={state?.danger ? 'danger' : 'primary'} disabled={!!state?.input?.required && value.trim().length < 3} onClick={() => close(true)}>
            {state?.confirmText ?? 'Confirmar'}
          </Button>
        </>}>
        {state?.message && <div className="text-gray-700">{state.message}</div>}
        {state?.input && (
          <label className="mt-4 block">
            <span className="label">{state.input.label}</span>
            <input autoFocus className="input" value={value} placeholder={state.input.placeholder} onChange={(e) => setValue(e.target.value)} maxLength={200} />
          </label>
        )}
      </Modal>
    </ConfirmCtx.Provider>
  );
}

export function Stars({ value, onChange, label, size = 'md' }: { value: number; onChange?: (v: number) => void; label: string; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'h-9 w-9' : 'h-6 w-6';
  return (
    <div role={onChange ? 'radiogroup' : undefined} aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} role={onChange ? 'radio' : undefined} aria-checked={value === n}
          aria-label={`${n} estrela${n > 1 ? 's' : ''}`} onClick={() => onChange?.(n)} className="rounded p-0.5 disabled:cursor-default">
          <Star className={`${cls} ${n <= value ? 'fill-accent text-accent' : 'text-gray-300'}`} />
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-primary' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
      <span>
        <span className="block font-semibold text-gray-800">{label}</span>
        {description && <span className="block text-sm text-gray-500">{description}</span>}
      </span>
    </label>
  );
}

export function StatCard({ label, value, hint, icon, tone = 'default' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' }) {
  const tones = { default: 'text-dark', good: 'text-green-700', warn: 'text-amber-700', bad: 'text-red-700' };
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-gray-500">{label}{icon}</div>
      <div className={`mt-1 text-2xl font-extrabold tabular-nums ${tones[tone]}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
    </div>
  );
}
