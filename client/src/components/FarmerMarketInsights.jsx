import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesColumnIncreasing, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatAmount, unitLabels } from '../lib/listings.js';

const insufficient = 'পর্যাপ্ত সম্মিলিত তথ্য নেই';
const asOf = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function Report({ report, summary }) {
  const { crop, district, unit, demand, stock, recent, prior, priceBand, ownPrice } = report;
  const amount = value => formatAmount(value) + ' ' + unitLabels[unit];
  const ceiling = Math.max(prior?.quantity || 0, recent?.quantity || 0, 1);
  const relation = priceBand && (ownPrice < priceBand.low ? 'নিচে' : ownPrice >= priceBand.high ? 'উপরে' : 'মধ্যে');
  return <>
    <p className="insight-context">{crop} · {district} · ফিল্ডব্রিজের তথ্য</p>
    <p className="insight-time">হিসাবের সময় {asOf.format(new Date(report.asOf))} (ঢাকা)</p>
    <div className="insight-summary">
      <h3><Sparkles size={17} aria-hidden="true" />{summary.curatedByAi ? 'এআই সারাংশ' : 'বাজারের সারাংশ'}</h3>
      <p>{summary.sentences.join(' ')}</p>
    </div>
    <div className="insight-totals">
      <section><h3>সক্রিয় চাহিদা · সারা দেশ</h3>
        <strong>{demand ? amount(demand.quantity) : insufficient}</strong>
        {demand && <p>{formatAmount(demand.records)}টি চাহিদা · {formatAmount(demand.people)} জন ক্রেতা</p>}
      </section>
      <section><h3>বিক্রির জন্য মজুত · জেলা</h3>
        <strong>{stock ? amount(stock.quantity) : insufficient}</strong>
        {stock && <p>{formatAmount(stock.records)}টি সক্রিয় বিজ্ঞাপন</p>}
      </section>
    </div>
    <section className="insight-section"><h3>সম্পন্ন অর্ডারে জেলার সরবরাহ</h3>
      {[[prior, 'আগের সাত দিন'], [recent, 'গত সাত দিন']].map(([period, label]) =>
        <div className="insight-week" key={label}><span>{label}</span>
          <div className="insight-bar" aria-hidden="true">{period && <i style={{ width: (100 * period.quantity / ceiling) + '%' }} />}</div>
          <span>{period ? amount(period.quantity) + ' · ' + formatAmount(period.orders) + 'টি অর্ডার' : insufficient}</span>
        </div>)}
    </section>
    <section className="insight-section"><h3>দামের তুলনা · প্রতি {unitLabels[unit]}</h3>
      <p>আপনার চাওয়া দাম <strong>৳{formatAmount(ownPrice, 5)}</strong></p>
      {priceBand ? <p>গত সাত দিনের অর্ডারে মাঝামাঝি দর <strong>৳{formatAmount(priceBand.low)} থেকে ৳{formatAmount(priceBand.high)}-এর নিচে</strong>।
        আপনার দাম এই সীমার {relation}।</p>
        : <p>দামের তুলনার জন্য অন্তত পাঁচটি সম্পন্ন অর্ডার, তিনজন ক্রেতা ও তিনজন কৃষকের তথ্য প্রয়োজন।</p>}
    </section>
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
