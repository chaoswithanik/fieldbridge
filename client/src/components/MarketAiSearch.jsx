import { useLayoutEffect, useRef, useState } from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function MarketAiSearch({ buttonRef, text, onFilters, onMessage }) {
  const pending = useRef(null);
  const [busy, setBusy] = useState(false);
  // This button belongs to a single completed, empty search.
  useLayoutEffect(() => () => pending.current?.abort(), []);

  async function interpret() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onMessage('');
    try {
      const { filters } = await apiRequest('marketplace/interpret-search', {
        method: 'POST', body: JSON.stringify({ text }), signal: controller.signal,
      });
      if (!controller.signal.aborted) onFilters(filters);
    } catch (error) {
      if (!controller.signal.aborted) onMessage(Object.values(error.fields || {})[0] || error.message);
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return <button ref={buttonRef} type="button" className="market-ai-search" disabled={busy} aria-busy={busy}
    title="Gemini দিয়ে খুঁজুন (Enter)" aria-label={busy ? 'AI ফিল্টার বাছছে' : 'Gemini দিয়ে খুঁজুন'} onClick={interpret}>
    {busy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
    <span aria-hidden="true">AI</span>
  </button>;
}
