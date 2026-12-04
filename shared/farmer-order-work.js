import { progressActions, progressLabels } from './order-progress.js';

export const orderWorkFilters = { all: 'সব', action: 'আমার করণীয়', waiting: 'ক্রেতার অপেক্ষায়', closed: 'শেষ হয়েছে' };

// The first applicable task represents an order with several portions owned by this farmer.
export const orderWork = {
  pending: { group: 'action', label: 'নতুন অর্ডার', hint: 'অর্ডারটি গ্রহণ করবেন কি না জানান।' },
  collected: { group: 'action', label: progressLabels.collected, next: 'delivered' },
  ready_for_collection: { group: 'action', label: progressLabels.ready_for_collection, next: 'collected' },
  preparing: { group: 'action', label: progressLabels.preparing, next: 'ready_for_collection' },
  accepted: { group: 'action', label: 'অর্ডার গৃহীত', next: 'preparing' },
  received: { group: 'action', label: 'ক্রেতা পণ্য বুঝে পেয়েছেন', next: 'completed' },
  historical: { group: 'action', label: 'পুরোনো সরবরাহ সম্পন্ন', next: 'delivered' },
  waiting: { group: 'waiting', label: 'ক্রেতার নিশ্চিতকরণ বাকি', hint: 'ডেলিভারি ও নগদ গ্রহণ নথিভুক্ত হয়েছে। এখন ক্রেতা প্রাপ্তি নিশ্চিত করবেন।' },
  completed: { group: 'closed', label: 'সরবরাহ সম্পন্ন', hint: 'এই অংশের কাজ শেষ হয়েছে।' },
  rejected: { group: 'closed', label: 'প্রত্যাখ্যাত', hint: 'আপনি এই অংশটি প্রত্যাখ্যান করেছেন।' },
};

export function workHint(stage) {
  return orderWork[stage].hint || progressActions[orderWork[stage].next];
}

export function farmerWorkStage(portion) {
  if (portion.status !== 'accepted') return portion.status;
  if (portion.deliveryConfirmedAt && !portion.receiptConfirmedAt) return 'waiting';
  if (portion.progress === 'completed') return portion.deliveryConfirmedAt ? 'completed' : 'historical';
  if (portion.receiptConfirmedAt) return 'received';
  return portion.progress || 'accepted';
}
