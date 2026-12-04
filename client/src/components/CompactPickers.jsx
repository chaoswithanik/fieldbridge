import { Children, Fragment, isValidElement, useId, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { bangla, digits } from '../lib/registration.js';
import './compact-pickers.css';

// Browser top-layer popovers float above scrolling forms and dialogs, with nested light dismissal.
export function FloatingPanel({ anchor, id, children, className = '', align = 'start', heightLimit, onOpen, onVisibilityChange, popover = 'auto', ...props }) {
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const element = panel.current;
    function position() {
      const box = anchor.current.getBoundingClientRect();
      const gap = 5;
      const edge = 8;
      const below = innerHeight - box.bottom - gap - edge;
      const above = box.top - gap - edge;
      const flip = below < Math.min(element.scrollHeight + 2, heightLimit ?? Infinity) && above > below;
      const room = flip ? above : below;
      element.style.maxHeight = Math.min(heightLimit ?? Infinity, Math.max(48, room)) + 'px';
      element.style.top = Math.max(edge, flip ? box.top - gap - element.offsetHeight : box.bottom + gap) + 'px';
      const left = align === 'end' ? box.right - element.offsetWidth : box.left;
      element.style.left = Math.max(edge, Math.min(left, innerWidth - element.offsetWidth - edge)) + 'px';
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(element);
    observer.observe(anchor.current);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [anchor, open, align, heightLimit]);
  return <div {...props} ref={panel} id={id} popover={popover} className={'compact-popup ' + className}
    onToggle={e => {
      const visible = e.currentTarget.matches(':popover-open');
      setOpen(visible);
      onVisibilityChange?.(visible);
      if (visible) onOpen?.(e.currentTarget);
    }}>{children}</div>;
}

function optionsFrom(children) {
  return Children.toArray(children).filter(isValidElement).flatMap(child => child.type === Fragment ? optionsFrom(child.props.children)
    : [{ value: String(child.props.value), label: child.props.children, disabled: child.props.disabled }]);
}

export function CompactSelect({ children, options = optionsFrom(children), value, onChange, name, id, disabled, icon,
  required, type, className = '', ...aria }) {
  const anchor = useRef(null);
  const popup = useId();
  const triggerId = id || popup + '-trigger';
  const selected = options.find(o => String(o.value) === String(value));
  const choose = option => {
    document.getElementById(popup).hidePopover();
    anchor.current.focus({ preventScroll: true });
    onChange({ target: { name, value: String(option.value) } });
  };
  function focusOption() {
    const panel = document.getElementById(popup);
    (panel.querySelector('[aria-selected=true]') || panel.querySelector('[role=option]:not(:disabled)'))?.focus({ preventScroll: true });
  }
  return <>
    {name && <input type="hidden" name={name} value={value ?? ''} disabled={disabled} />}
    <button {...aria} type="button" id={triggerId} ref={anchor} disabled={disabled} popoverTarget={popup}
      aria-haspopup="listbox" aria-controls={popup} className={'compact-trigger ' + className}
      onKeyDown={e => { if (['ArrowDown','ArrowUp'].includes(e.key)) { e.preventDefault(); document.getElementById(popup).showPopover(); } }}>
      {icon || <span>{selected?.label || 'বেছে নিন'}</span>}<ChevronDown size={14} aria-hidden="true" />
    </button>
    <FloatingPanel anchor={anchor} id={popup} role="listbox" aria-labelledby={triggerId}
      heightLimit={220} className="compact-options" onOpen={focusOption}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.hidePopover();
      }}
      onKeyDown={e => {
        const items = [...e.currentTarget.querySelectorAll('button:not(:disabled)')];
        const index = items.indexOf(document.activeElement);
        const next = { ArrowDown: Math.min(index+1, items.length-1), ArrowUp: Math.max(index-1, 0), Home: 0, End: items.length-1 }[e.key];
        if (next !== undefined) { e.preventDefault(); items[next]?.focus(); }
      }}>
      {options.map(o => <button type="button" key={o.value} role="option" tabIndex={-1} aria-selected={o === selected} disabled={o.disabled}
        onClick={() => choose(o)}>{o.label}{o === selected && <Check size={13} />}</button>)}
    </FloatingPanel>
  </>;
}

function calendarDay(year, month, day) {
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(year, month, day);
  return date;
}

function dateKey(date) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

const monthLabel = new Intl.DateTimeFormat('bn-BD', { month: 'long', year: 'numeric' });
const dateLabel = new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });
const parseDay = key => new Date(key + 'T12:00:00');
const validDay = key => /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(parseDay(key)) === key;

export function CompactDate({ name, id, value, min, max, onChange, disabled, required, type, ...aria }) {
  const anchor = useRef(null);
  const popup = useId();
  const today = dateKey(new Date());
  const lower = validDay(min) ? min : '0001-01-01';
  const upper = validDay(max) ? max : '9999-12-31';
  const clamp = key => key < lower ? lower : key > upper ? upper : key;
  const initial = clamp(validDay(value) ? value : today);
  const [view, setView] = useState(() => parseDay(initial));
  const [jumpYear, setJumpYear] = useState(null);
  const year = view.getFullYear();
  const month = view.getMonth();
  const first = calendarDay(year, month, 1);
  const end = calendarDay(year, month + 1, 0);

  function select(day) {
    document.getElementById(popup).hidePopover();
    anchor.current.focus({ preventScroll: true });
    onChange({ target: { name, value: day } });
  }
  function moveFocus(event, day) {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = calendarDay(year, month, day + offset);
    if (next < parseDay(lower) || next > parseDay(upper)) return;
    setView(next);
    requestAnimationFrame(() => document.getElementById(popup + dateKey(next))?.focus({ preventScroll: true }));
  }
  const numericYear = Number(digits(jumpYear || ''));
  return <>
    <input type="hidden" name={name} value={value || ''} disabled={disabled} />
    <button {...aria} type="button" className="compact-trigger" ref={anchor} id={id}
      disabled={disabled} popoverTarget={popup} aria-haspopup="dialog" aria-controls={popup}>
      <span>{validDay(value) ? dateLabel.format(parseDay(value)) : 'তারিখ বেছে নিন'}</span>
      <CalendarDays size={15} aria-hidden="true" />
    </button>
    <FloatingPanel anchor={anchor} id={popup} role="dialog" aria-label="তারিখ বেছে নিন" className="compact-calendar"
      onOpen={() => { setJumpYear(null); setView(parseDay(initial)); }}>
      {jumpYear === null ? <>
        <div className="calendar-month">
          <button type="button" aria-label="আগের মাস" disabled={dateKey(first) <= lower}
            onClick={() => setView(calendarDay(year, month - 1, 1))}><ChevronLeft size={16} /></button>
          <button type="button" title="মাস ও বছর বেছে নিন" onClick={() => setJumpYear(bangla(year))}>
            {monthLabel.format(first)} <ChevronDown size={12} />
          </button>
          <button type="button" aria-label="পরের মাস" disabled={dateKey(end) >= upper}
            onClick={() => setView(calendarDay(year, month + 1, 1))}><ChevronRight size={16} /></button>
        </div>
        <div className="calendar-days">
          {['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'].map(d => <small key={d}>{d}</small>)}
          {Array.from({ length: end.getDate() }, (_, i) => {
            const day = calendarDay(year, month, i + 1);
            const key = dateKey(day);
            return <button type="button" key={key} id={popup + key} aria-label={dateLabel.format(day)}
              aria-pressed={key === value} aria-current={key === today ? 'date' : undefined}
              disabled={key < lower || key > upper}
              style={i === 0 ? { gridColumnStart: first.getDay() + 1 } : undefined}
              onKeyDown={event => moveFocus(event, i + 1)} onClick={() => select(key)}>{bangla(i + 1)}</button>;
          })}
        </div>
        <div className="calendar-actions">
          <button type="button" disabled={today < lower || today > upper} onClick={() => select(today)}>আজ</button>
          <button type="button" disabled={!value} onClick={() => select('')}>মুছুন</button>
        </div>
      </> : <>
        <div className="calendar-month">
          <button type="button" aria-label="দিনের তালিকায় ফিরুন" onClick={() => setJumpYear(null)}><ChevronLeft size={16} /></button>
          <label htmlFor={popup + '-year'}>বছর</label>
          <input id={popup + '-year'} type="text" inputMode="numeric" maxLength={4} value={jumpYear}
            onChange={e => setJumpYear(bangla(digits(e.target.value).replace(/\D/g, '')))}
            onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
        </div>
        <div className="calendar-months">
          {Array.from({ length: 12 }, (_, m) => {
            const start = calendarDay(numericYear, m, 1);
            const invalid = numericYear < 1 || dateKey(calendarDay(numericYear, m + 1, 0)) < lower || dateKey(start) > upper;
            return <button key={m} type="button" disabled={invalid} onClick={() => {
              setView(start);
              setJumpYear(null);
            }}>{start.toLocaleString('bn-BD', { month: 'short' })}</button>;
          })}
        </div>
      </>}
    </FloatingPanel>
  </>;
}

export function SuggestInput({ choices, onPick, onChange, onBlur, onEnter, ...props }) {
  const anchor = useRef(null);
  const popup = useId();
  const [active, setActive] = useState(-1);
  const [expanded, setExpanded] = useState(false);
  const focused = useRef(false);
  const show = () => {
    if (!focused.current || !choices.length) return;
    document.getElementById(popup)?.showPopover();
    setExpanded(true);
  };
  const hide = () => { document.getElementById(popup)?.hidePopover(); setExpanded(false); setActive(-1); };
  useLayoutEffect(() => {
    if (focused.current && choices.length) show();
    else hide();
  }, [props.value, choices.length]);
  const pick = value => { focused.current = false; hide(); onPick(value); };
  return <>
    <input {...props} ref={anchor} role="combobox" aria-autocomplete="list" aria-controls={popup} aria-expanded={expanded}
      aria-activedescendant={active >= 0 ? popup+'-'+active : undefined}
      onFocus={() => { focused.current = true; show(); }}
      onClick={() => { focused.current = true; show(); }}
      onBlur={e => { focused.current = false; hide(); onBlur?.(e); }}
      onChange={e => { focused.current = true; setActive(-1); onChange(e); }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
        if (e.key === 'Escape') { hide(); return; }
        if (e.key === 'Enter') {
          if (expanded && choices[active]) { e.preventDefault(); pick(choices[active]); }
          else if (!e.repeat) onEnter?.(e);
          return;
        }
        if (['ArrowUp','ArrowDown'].includes(e.key) && choices.length) {
          e.preventDefault(); focused.current = true; show();
          const index = Math.min(choices.length-1, Math.max(0, active+(e.key==='ArrowDown'?1:-1)));
          setActive(index); document.getElementById(popup+'-'+index)?.scrollIntoView({block:'nearest'});
        }
      }} />
    {/* Focus opens the list before the tap ends. Blur, Escape and selection handle dismissal. */}
    <FloatingPanel anchor={anchor} id={popup} popover="manual" role="listbox" aria-label="ফসলের পরামর্শ" onVisibilityChange={setExpanded} heightLimit={220} className="compact-options">
      {choices.map((choice,i) => <button type="button" role="option" key={choice} id={popup+'-'+i}
        tabIndex={-1} aria-selected={active === i} onPointerDown={e => e.preventDefault()} onClick={() => pick(choice)}>{choice}</button>)}
    </FloatingPanel>
  </>;
}
