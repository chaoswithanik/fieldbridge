import { useEffect, useRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { formatAmount } from '../lib/listings.js';
import { formatMoney } from '../lib/orders.js';
import { progressLabels } from '../../../shared/order-progress.js';

function confirmationCopy({ portion, receipt, progress, decision }) {
  if (receipt) return {
    title: 'এই অংশের পণ্য বুঝে পেয়েছেন?',
    detail: `${portion.farmer.fullName}-এর কাছ থেকে এই অংশের পণ্য বুঝে পেলে নিশ্চিত করুন।`,
    confirm: 'প্রাপ্তি নিশ্চিত করুন',
  };
  if (progress === 'delivered') return {
    title: 'পণ্য পৌঁছে দিয়ে নগদ মূল্য পেয়েছেন?',
    detail: `ক্রেতার নির্ধারিত ঠিকানায় পণ্য পৌঁছে দিয়ে এই অংশের পুরো মূল্য ${formatMoney(portion.totalCost)} নগদ পেলে নিশ্চিত করুন।`,
    confirm: 'ডেলিভারি ও নগদ গ্রহণ নিশ্চিত করুন',
  };
  if (progress) return {
    title: 'সরবরাহের অগ্রগতি বদলাবেন?',
    detail: `পরবর্তী ধাপ — ${progressLabels[progress]}। ক্রেতা এই পরিবর্তনের খবর পাবেন।`,
    confirm: 'ধাপ নিশ্চিত করুন',
  };
  if (decision === 'rejected') return {
    title: 'নিজের অংশ প্রত্যাখ্যান করবেন?',
    detail: 'এই অংশের সব বিজ্ঞাপনের মজুতের সংরক্ষণ ছেড়ে দেওয়া হবে। উত্তর দেওয়ার পর সিদ্ধান্ত বদলানো যাবে না।',
    confirm: 'প্রত্যাখ্যান নিশ্চিত করুন',
  };
  return {
    title: 'নিজের অংশ গ্রহণ করবেন?',
    detail: 'এই পরিমাণ সরবরাহে আপনার সম্মতি সংরক্ষিত হবে। মজুত এই অর্ডারের জন্য সংরক্ষিত থাকবে। উত্তর দেওয়ার পর সিদ্ধান্ত বদলানো যাবে না।',
    confirm: 'গ্রহণ নিশ্চিত করুন',
  };
}

export default function OrderResponseDialog({
  action,
  cropName,
  unit,
  busy,
  error,
  stale,
  onClose,
  onConfirm,
  onReload,
}) {
  const copy = confirmationCopy(action);
  const dialog = useRef(null),
    rejecting = action.decision === 'rejected';
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="listing-dialog"
      aria-labelledby="order-response-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="order-response-title">{copy.title}</h2>
      <p>
        <strong>
          {cropName} · {formatAmount(action.portion.quantity)} {unit}
        </strong>
      </p>
      <p>{copy.detail}</p>
      {error && (
        <p className="form-alert" role="alert">
          {error}
        </p>
      )}
      <div className="listing-dialog-actions">
        <button className="button button-secondary" disabled={busy} onClick={onClose}>
          ফিরে যান
        </button>
        {stale ? (
          <button className="button button-primary" disabled={busy} onClick={onReload}>
            সর্বশেষ অর্ডার দেখুন
          </button>
        ) : (
          <button
            className={`button ${rejecting ? 'button-reject' : 'button-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy && <LoaderCircle className="spin" size={16} aria-hidden="true" />}
            {copy.confirm}
          </button>
        )}
      </div>
    </dialog>
  );
}
