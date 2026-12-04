import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ClipboardList, Clock3, Sparkles } from 'lucide-react';
import AiButtonTrack from '../components/AiButtonTrack.jsx';
import FarmerOrderBrief from '../components/FarmerOrderBrief.jsx';
import OrderResponseDialog from '../components/OrderResponseDialog.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApiResource } from '../lib/resource.js';
import { bangla } from '../lib/registration.js';
import { formatAmount, unitLabels } from '../lib/listings.js';
import { formatMoney, orderDate, notificationsChanged, submitOrderAction } from '../lib/orders.js';
import { orderWork, orderWorkFilters, workHint } from '../../../shared/farmer-order-work.js';

function WorkCard({ order, onAction, disabled }) {
  const { stage, portion, cropName, unit } = order;
  const work = orderWork[stage];
  const Icon = work.group === 'closed' ? Check : work.group === 'waiting' ? Clock3 : ClipboardList;
  return <article className="order-list-card farmer-work-card">
    <div className="order-list-top">
      <h2>{cropName}</h2>
      <span className={'order-badge work-' + work.group}><Icon size={14} aria-hidden="true" />{work.label}</span>
    </div>
    <p className="field-hint">{orderDate(order.createdAt)}</p>
    <dl className="order-list-figures">
      <div><dt>আপনার অংশ</dt><dd>{formatAmount(portion.quantity)} {unitLabels[unit]}</dd></div>
      <div><dt>পণ্যমূল্য</dt><dd>{formatMoney(portion.totalCost)}</dd></div>
    </dl>
    <div className="work-card-footer">
      {work.next ? <button className="button button-secondary" disabled={disabled}
        onClick={() => onAction({ order, portion, progress: work.next })}>{workHint(stage)}</button>
        : stage === 'pending' ? <div className="work-decisions">
          <button className="button button-primary" disabled={disabled} onClick={() => onAction({ order, portion, decision: 'accepted' })}>গ্রহণ করুন</button>
          <button className="text-link" disabled={disabled} onClick={() => onAction({ order, portion, decision: 'rejected' })}>প্রত্যাখ্যান</button>
        </div> : <p className="field-hint">{workHint(stage)}</p>}
      <Link className="work-details" to={'/orders/' + order.id} aria-label={cropName + ' অর্ডারের বিস্তারিত'}>বিস্তারিত <ArrowRight size={14} /></Link>
    </div>
  </article>;
}

export default function FarmerOrders() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') || 'all';
  const { data, loading, error, reload } = useApiResource('farmer/orders?' + params, { keepPreviousData: true });
  const { refresh } = useAuth();
  const [brief, setBrief] = useState(false);
  const [action, setAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if ([401, 403].includes(error?.status)) refresh();
  }, [error, refresh]);
  useEffect(() => {
    if (!loading && data && data.page > data.pages) {
      const next = new URLSearchParams(params);
      next.set('page', data.pages);
      setParams(next, { replace: true });
    }
  }, [data, loading, params, setParams]);

  function choose(group, page = 1) {
    const next = new URLSearchParams();
    if (group !== 'all') next.set('filter', group);
    if (page > 1) next.set('page', page);
    setParams(next);
    setFeedback('');
  }
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const result = await submitOrderAction(action.order.id, action);
      setFeedback(action.order.cropName + ' · ' + result.message);
      setAction(null);
      notificationsChanged();
      reload();
    } catch (err) {
      setFailure(err);
      if ([401, 403].includes(err.status)) refresh();
    } finally { setBusy(false); }
  }
  return <section className="page-container market-page market-browse farmer-work">
    <div className="market-heading">
      <h1>আমার অর্ডার</h1>
      <div className="work-tools">
        <div className="market-chips work-filters" role="group" aria-label="অর্ডার বাছাই">
          {Object.entries(orderWorkFilters).map(([key, label]) => <button type="button" key={key}
            aria-pressed={filter === key} onClick={() => choose(key)}>{label} {data && <span>{bangla(data.counts[key])}</span>}</button>)}
        </div>
        <button className="market-ai-search work-ai" aria-haspopup="dialog" aria-label="এআই সারাংশ · আমার কোন কাজ আগে?"
          title="আমার কোন কাজ আগে?" onClick={() => setBrief(true)}><AiButtonTrack /><Sparkles size={18} /></button>
      </div>
    </div>
    {feedback && <p role="status" className="work-feedback">{feedback}</p>}
    {error ? <div className="form-alert" role="alert">{error.message} <button className="text-link"
      onClick={() => error.status === 422 ? choose('all') : reload()}>আবার দেখুন</button></div>
      : !data ? <p className="order-loading" role="status">অর্ডার দেখা হচ্ছে…</p> :
      <div aria-busy={loading}>
        {data.orders.length ? <div className="order-list farmer-work-grid">
          {data.orders.map(order => <WorkCard key={order.id} order={order} disabled={loading || busy}
            onAction={next => { setFailure(null); setAction(next); }} />)}
        </div> : <div className="listing-empty"><ClipboardList size={28} />
          <h2>{data.counts.all ? 'এই তালিকায় কোনো অর্ডার নেই' : 'এখনো কোনো অর্ডার আসেনি'}</h2>
          {data.counts.all > 0 && <button className="text-link" onClick={() => choose('all')}>সব অর্ডার দেখুন</button>}</div>}
        {data.pages > 1 && <nav className="review-pagination" aria-label="অর্ডারের পাতা">
          <button className="button button-secondary" disabled={loading || data.page <= 1} onClick={() => choose(filter, data.page - 1)}>আগের পাতা</button>
          <span>পাতা {bangla(data.page)} / {bangla(data.pages)}</span>
          <button className="button button-secondary" disabled={loading || data.page >= data.pages} onClick={() => choose(filter, data.page + 1)}>পরের পাতা</button>
        </nav>}
      </div>}
    {brief && <FarmerOrderBrief onClose={() => setBrief(false)} />}
    {action && <OrderResponseDialog action={action} cropName={action.order.cropName} unit={unitLabels[action.order.unit]}
      busy={busy} error={failure?.message} stale={failure?.status === 409} onConfirm={confirm}
      onClose={() => setAction(null)} onReload={() => { setAction(null); reload(); }} />}
  </section>;
}
