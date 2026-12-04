import { useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function MarketAiSearch({ buttonRef, text, searchKey, onFilters, onMessage }) {
  const pending = useRef(null);
  const handlers = useRef({ onFilters, onMessage });
  const [busy, setBusy] = useState(false);
  // The live search can finish updating the URL while AI is still working.
  useLayoutEffect(() => { handlers.current = { onFilters, onMessage }; }, [onFilters, onMessage]);
  useLayoutEffect(() => {
    setBusy(false);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [searchKey]);

  async function interpret() {
    if (!text || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onMessage('');
    try {
      const { filters, retried } = await apiRequest('marketplace/interpret-search', {
        method: 'POST', body: JSON.stringify({ text }), signal: controller.signal,
      });
      if (!controller.signal.aborted) handlers.current.onFilters(filters, retried);
    } catch (error) {
      if (!controller.signal.aborted) handlers.current.onMessage(Object.values(error.fields || {})[0] || error.message);
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return <button ref={buttonRef} type="button" className="market-ai-search" disabled={!text || busy} aria-busy={busy}
    title={text ? 'Gemini দিয়ে খুঁজুন (Enter)' : 'AI দিয়ে খুঁজতে কী চান লিখুন'} aria-label={busy ? 'AI ফিল্টার বাছছে' : 'Gemini দিয়ে খুঁজুন'} onClick={interpret}>
    <svg className="market-ai-track" aria-hidden="true" focusable="false">
      <rect x="1" y="1" rx="7" pathLength="100" />
    </svg>
    {busy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
    <span aria-hidden="true">AI</span>
  </button>;
}
