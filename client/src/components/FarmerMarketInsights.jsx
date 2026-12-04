import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesColumnIncreasing, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

import { formatAmount, unitLabels } from '../lib/listings.js';

const insufficient = 'পর্যাপ্ত সম্মিলিত তথ্য নেই।';
const asOf = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Report({ report, summary }) {
  const { crop, district, figures, price } = report;
  const { demand, stock, completed, unit, ownPrice, priceBand } = figures;
  const amount = value => formatAmount(value) + ' ' + unitLabels[unit];
  const relation = { within: 'মধ্যে', below: 'নিচে', above: 'উপরে' }[price];
  return <>
    <p className="insight-context">{crop} · {district}</p>
    <div className="insight-summary">
      <h3><Sparkles size={17} aria-hidden="true" />{summary.curatedByAi ? 'এআই সারাংশ' : 'বাজারের সারাংশ'}</h3>
      <p>{summary.sentences.join(' ')}</p>
    </div>
    <div className="insight-totals">
      <section><h3>জেলার সক্রিয় চাহিদা</h3>
        <p>{demand ? <>{formatAmount(demand.people)} জন ক্রেতার {formatAmount(demand.records)}টি চাহিদায় মোট <strong>{amount(demand.quantity)}</strong> চাওয়া হয়েছে।</> : insufficient}</p>
      </section>
      <section><h3>জেলার বিক্রির মজুত</h3>
        <p>{stock ? <>{formatAmount(stock.records)}টি সক্রিয় বিজ্ঞাপনে <strong>{amount(stock.quantity)}</strong> বিক্রির জন্য আছে।</> : insufficient}</p>
      </section>
    </div>
    <section className="insight-section"><h3>গত সাত দিনের সরবরাহ</h3>
      <p>{completed ? completed.orders ? <>{formatAmount(completed.orders)}টি সম্পন্ন অর্ডারে জেলার কৃষকেরা <strong>{amount(completed.quantity)}</strong> সরবরাহ করেছেন।</> : 'এই সময়ে কোনো অর্ডার সম্পন্ন হয়নি।' : insufficient}</p>
    </section>
    <section className="insight-section"><h3>দামের তুলনা · প্রতি {unitLabels[unit]}</h3>
      <p>আপনার চাওয়া দাম <strong>৳{formatAmount(ownPrice, 5)}</strong>।
        {priceBand ? <> গত সাত দিনের সম্পন্ন অর্ডারে মাঝামাঝি দর ছিল <strong>৳{formatAmount(priceBand.low)} থেকে ৳{formatAmount(priceBand.high)}-এর নিচে</strong>। আপনার দাম এই সীমার {relation}।</> : ' সাম্প্রতিক দর তুলনা করার মতো তথ্য এখনও কম।'}</p>
    </section>
    <p className="insight-time">ফিল্ডব্রিজ · {asOf.format(new Date(report.asOf))} (ঢাকা)</p>
  </>;
}

export default function FarmerMarketInsights({ listingId, onClose }) {
  const dialog = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  function close() {
    dialog.current.close();
    onClose();
  }
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    apiRequest('farmer/listings/' + listingId + '/market-insights', { method: 'POST', signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [listingId, revision]);
  return <dialog ref={dialog} className="listing-dialog insight-dialog" aria-labelledby="insight-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2 id="insight-title"><ChartNoAxesColumnIncreasing aria-hidden="true" /> বাজার বুঝুন</h2>
      <button type="button" className="insight-close" onClick={close} aria-label="বন্ধ করুন"><X size={20} /></button>
    </header>
    {error ? <div role="alert"><p>{error}</p><button className="text-button" onClick={() => setRevision(n => n + 1)}>আবার চেষ্টা করুন</button></div>
      : data ? <Report report={data.report} summary={data.summary} /> : <p role="status">বাজারের হিসাব তৈরি হচ্ছে…</p>}
  </dialog>;
}
