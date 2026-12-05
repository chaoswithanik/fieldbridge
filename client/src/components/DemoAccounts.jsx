import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, UsersRound } from 'lucide-react';
import { FloatingPanel } from './CompactPickers.jsx';
import { apiRequest } from '../lib/api.js';
import { hostedDemoEnabled } from '../lib/demo.js';

const roles = { farmer: 'কৃষক', buyer: 'ক্রেতা', admin: 'অ্যাডমিন' };

async function loadDemo(path, signal) {
  if (hostedDemoEnabled) {
    const data = await apiRequest('demo/accounts' + path, { method: 'POST', cache: 'no-store', signal });
    return path ? data : data.accounts;
  }
  const response = await fetch('/__fieldbridge-demo/accounts' + path, { method: 'POST', cache: 'no-store', signal });
  if (!response.ok) throw new Error(response.status === 403
    ? 'ডেমো অ্যাকাউন্ট ব্যবহার করতে লোকাল ডেভ সার্ভার খুলুন।'
    : 'ডেমো তথ্য পাওয়া যায়নি। প্রকল্পে npm run demo চালিয়ে আবার চেষ্টা করুন।');
  return response.json();
}

export default function DemoAccounts({ disabled, onSelect }) {
  const id = useId();
  const anchor = useRef(null);
  const request = useRef(null);
  const [accounts, setAccounts] = useState(null);
  const [role, setRole] = useState('farmer');
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);

  async function load(key) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError('');
    try {
      const data = await loadDemo(key ? '/' + encodeURIComponent(key) : '', controller.signal);
      const panel = document.getElementById(id);
      if (controller.signal.aborted || !panel?.matches(':popover-open')) return;
      if (key) {
        panel.hidePopover();
        onSelect(data);
      } else {
        setAccounts(data);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    }
  }

  return <>
    <button type="button" className="compact-trigger demo-trigger" ref={anchor} popoverTarget={id}
      disabled={disabled} aria-haspopup="dialog" aria-controls={id}>
      <UsersRound size={16} aria-hidden="true" /> ডেমো অ্যাকাউন্ট <ChevronDown size={14} aria-hidden="true" />
    </button>
    <FloatingPanel id={id} anchor={anchor} align="end" heightLimit={340} className="demo-picker"
      role="dialog" aria-label="ডেমো অ্যাকাউন্ট"
      onVisibilityChange={open => {
        if (!open) request.current?.abort();
        else if (!accounts) load();
        else setError('');
      }}>
      <div className="demo-roles" role="group" aria-label="অ্যাকাউন্টের ধরন">
        {Object.entries(roles).map(([value, label]) =>
          <button type="button" key={value} aria-pressed={role === value}
            onClick={event => {
              if (accounts) request.current?.abort();
              setRole(value);
              event.currentTarget.closest('[popover]').scrollTop = 0;
            }}>{label}</button>)}
      </div>
      {error && <p role="alert">{error} <button type="button" className="text-link" onClick={() => load()}>আবার চেষ্টা করুন</button></p>}
      {!accounts && !error && <p role="status">ডেমো অ্যাকাউন্ট লোড হচ্ছে…</p>}
      {accounts && <>
        {!accounts.some(account => account.role === role) && <p>এই ধরনের ডেমো অ্যাকাউন্ট পাওয়া যায়নি।</p>}
        {accounts.filter(account => account.role === role).map(account =>
          <button type="button" className="demo-choice" key={account.key} onClick={() => load(account.key)}>
            <strong>{account.name}</strong><small>{account.detail}</small>
          </button>)}
      </>}
    </FloatingPanel>
  </>;
}
