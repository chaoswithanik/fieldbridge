import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { bangla } from '../lib/registration.js';
import { formatAmount, unitLabels } from '../lib/listings.js';
import { orderWork, workHint } from '../../../shared/farmer-order-work.js';

function waitDuration(minutes) {
  if (minutes < 1) return 'এক মিনিটেরও কম সময়';
  if (minutes < 60) return bangla(minutes) + ' মিনিট';
  if (minutes < 1440) return bangla(Math.floor(minutes / 60)) + ' ঘণ্টা';
  return bangla(Math.floor(minutes / 1440)) + ' দিন';
}

function BriefContents({ data }) {
  const { first, preparation, next, waiting } = data;
  const amount = row => formatAmount(row.quantity) + ' ' + unitLabels[row.unit];
  return <>
    {first ? <section className="work-first">
      <h3>আগে দেখুন</h3>
      <strong>{first.cropName} · {amount(first)}</strong>
      {first.stage === 'pending' ? <p>{first.sameStageCount > 1 && <>{bangla(first.sameStageCount)}টি অর্ডারে উত্তর বাকি। এর মধ্যে সবচেয়ে আগে আসা </>}
        এই অর্ডারটি {waitDuration(first.ageMinutes)} ধরে আপনার উত্তরের অপেক্ষায় আছে।</p>
        : <p>{orderWork[first.stage].label}। {workHint(first.stage)}।
          {first.sameStageCount > 1 && <> এই ধাপের {bangla(first.sameStageCount)}টি অর্ডারের মধ্যে এটির অপেক্ষা সবচেয়ে বেশি।</>}</p>}
      <Link className="text-link" to={'/orders/' + first.orderId}>
        {first.stage === 'pending' ? 'অর্ডার দেখে উত্তর দিন' : 'অর্ডার খুলুন'}
      </Link>
      {data.tip && data.tip !== workHint(first.stage) && <p className="brief-tip">{data.curatedByAi ? 'এআই পরামর্শ' : 'পরামর্শ'} · {data.tip}</p>}
    </section> : <p role="status">এই মুহূর্তে আপনার কোনো কাজ বাকি নেই।</p>}
    {preparation.length > 0 && <section className="brief-prep">
      <h3>প্রস্তুত করতে হবে</h3>
      {preparation.map(group => <details key={group.key} className="brief-crop">
        <summary>{group.cropName} · <strong>{amount(group)}</strong> · {bangla(group.orders.length)}টি অর্ডার</summary>
        <ul>{group.orders.map((order, i) => <li key={order.orderId}>
          <Link className="text-link" to={'/orders/' + order.orderId}>{group.cropName} · অর্ডার {bangla(i + 1)}</Link>
          <span>{formatAmount(order.quantity)} {unitLabels[group.unit]}</span>
        </li>)}</ul>
      </details>)}
    </section>}
    {next && <p className="brief-line"><strong>এরপর</strong> · <Link className="text-link" to={'/orders/' + next.orderId}>
      {next.cropName} · {amount(next)}</Link> — {orderWork[next.stage].label}।</p>}
    {waiting && <p className="brief-line"><strong>ক্রেতার অপেক্ষায়</strong> · {bangla(waiting.count)}টি অর্ডারের প্রাপ্তি নিশ্চিত হওয়া বাকি।
      {' '}<Link className="text-link" to={'/orders/' + waiting.orderId}>{waiting.cropName} অর্ডার দেখুন</Link></p>}
  </>;
}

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
      : <BriefContents data={data} />}
  </dialog>;
}
