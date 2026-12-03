import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface WeekSelectOption {
  value: number;
  label: string;
}

interface WeekSelectProps {
  value: number;
  options: WeekSelectOption[];
  onChange: (value: number) => void;
  /** Semana em andamento na NFL; recebe destaque visual na lista. */
  currentValue?: number;
  currentLabel: string;
  ariaLabelledBy?: string;
}

/**
 * Dropdown customizado no lugar do <select> nativo, que não permite estilizar
 * uma opção específica (o destaque da semana atual).
 */
export function WeekSelect({
  value,
  options,
  onChange,
  currentValue,
  currentLabel,
  ariaLabelledBy,
}: WeekSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const buttonId = `${listId}-button`;

  const selected = options.find((o) => o.value === value);
  const selectedIsCurrent = currentValue !== undefined && value === currentValue;

  const openList = () => {
    const idx = options.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };

  const choose = (idx: number) => {
    const opt = options[idx];
    if (opt) onChange(opt.value);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Ao abrir, centraliza a opção selecionada na lista (sem rolar a página).
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    list.focus({ preventScroll: true });
    const el = list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2;
  }, [open]);

  // Navegação por teclado: mantém a opção ativa visível.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }, [open, activeIndex]);

  const onButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const last = options.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, last));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
        break;
      case "Home":
        e.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        e.preventDefault();
        setActiveIndex(last);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(activeIndex);
        break;
      case "Escape":
        e.preventDefault();
        close();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        id={buttonId}
        aria-controls={open ? listId : undefined}
        aria-labelledby={ariaLabelledBy ? `${ariaLabelledBy} ${buttonId}` : undefined}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onButtonKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-slate-950 px-3 py-2 text-left text-sm text-white focus:border-[var(--team-accent)] focus:outline-none ${
          open ? "border-[var(--team-accent)]" : "border-slate-700"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{selected?.label ?? value}</span>
          {selectedIsCurrent && <CurrentBadge label={currentLabel} />}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={ariaLabelledBy}
          aria-activedescendant={`${listId}-opt-${activeIndex}`}
          onKeyDown={onListKeyDown}
          className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-1 shadow-xl shadow-black/40 focus:outline-none"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isCurrent = currentValue !== undefined && opt.value === currentValue;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.value}
                id={`${listId}-opt-${idx}`}
                data-index={idx}
                role="option"
                aria-selected={isSelected}
                aria-current={isCurrent ? "date" : undefined}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => choose(idx)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm ${
                  isCurrent
                    ? "border border-[var(--team-accent)]/50 bg-[var(--team-accent)]/10 font-semibold text-[var(--team-accent)]"
                    : "border border-transparent text-slate-200"
                } ${isActive ? "bg-slate-800" : ""}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{opt.label}</span>
                  {isCurrent && <CurrentBadge label={currentLabel} />}
                </span>
                {isSelected && <Check className="h-4 w-4 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CurrentBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--team-accent)]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--team-accent)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--team-accent)]" />
      {label}
    </span>
  );
}
