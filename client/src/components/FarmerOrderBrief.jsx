import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { bangla } from '../lib/registration.js';
import { orderWork, workHint } from '../../../shared/farmer-order-work.js';

export default function FarmerOrderBrief({ onClose }) {
  const dialog = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, retry] = useState(0);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    apiRequest('farmer/orders/brief', { method: 'POST', signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [revision]);
  return <dialog className="listing-dialog insight-dialog work-brief" ref={dialog} aria-labelledby="work-brief-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2 id="work-brief-title"><Sparkles size={19} /> আমার কোন কাজ আগে?</h2>
      <button className="insight-close" onClick={onClose} aria-label="বন্ধ করুন"><X size={18} /></button></header>
    {error ? <p role="alert">{error} <button className="text-link" onClick={() => retry(n => n + 1)}>আবার চেষ্টা করুন</button></p>
      : !data ? <p role="status">অর্ডারের বর্তমান ধাপ দেখা হচ্ছে…</p>
      : !data.entries.length ? <p>এখনো কোনো অর্ডার আসেনি।</p> : <>
        <p className="field-hint">{data.curatedByAi ? 'এআই সারাংশ' : 'অর্ডারের বর্তমান অবস্থা'}</p>
        <ul>{data.entries.map(entry => <li key={entry.stage}>
          <strong>{orderWork[entry.stage].label} · {bangla(entry.count)}টি অর্ডার</strong>
          <p>{workHint(entry.stage)}</p>
          <Link className="text-link" to={'/orders/' + entry.orderId}>{entry.cropName} অর্ডার দেখুন</Link>
        </li>)}</ul>
      </>}
  </dialog>;
}
