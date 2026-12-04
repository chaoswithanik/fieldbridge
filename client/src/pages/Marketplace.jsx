import { CompactSelect, FloatingPanel, SuggestInput } from '../components/CompactPickers.jsx';
import MarketAiSearch from '../components/MarketAiSearch.jsx';
import MarketFilters, { rangeErrors } from '../components/MarketFilters.jsx';
import { cropSuggestions } from '../components/CropPicker.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  X,
  Search,
  SlidersHorizontal,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import MarketAccessNotice from '../components/MarketAccessNotice.jsx';
import MarketCropCard from '../components/MarketCropCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { bangla } from '../lib/registration.js';
import { unitLabels } from '../lib/listings.js';
import { emptyMarketFilters, marketFilterKeys, useMarketResource } from '../lib/marketplace.js';

export default function Marketplace() {
  const { user } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const [draft, setDraft] = useState(null);
  const [aiNotice, setAiNotice] = useState(null);
  const filterButton = useRef(null);
  const aiButton = useRef(null);
  const emptyRetry = useRef(null);
  const timer = useRef(null);
  const composing = useRef(false);
  const applied = Object.fromEntries(marketFilterKeys.map(key => [key, params.get(key) || '']));
  const form = draft && (draft.query === query || draft.nextQuery === query) ? draft.values : applied;
  useEffect(() => () => clearTimeout(timer.current), [query]);
  const { data, loading, error, reload } = useMarketResource(
    `marketplace/listings${query ? `?${query}` : ''}`,
    { keepPreviousData: true },
  );
  const categories = useMarketResource('marketplace/categories').data?.categories || [];
  const fullAccess =
    error?.status === 403
      ? false
      : (data?.access.canViewPrices ??
        (user?.role === 'admin' ||
          (user?.role === 'buyer' && user.buyerProfile?.status === 'approved')));
  const viewer = JSON.stringify([user?.id, fullAccess]);
  useEffect(() => {
    const ticket = emptyRetry.current;
    if (!ticket || ticket.query !== query || loading) return;
    emptyRetry.current = null;
    if (ticket.viewer === viewer && !error && data?.total === 0) reload();
  }, [query, viewer, loading, error, data, reload]);
  function commit(values, sort = params.get('sort')) {
    emptyRetry.current = null;
    clearTimeout(timer.current);
    const next = new URLSearchParams();
    for (const key of marketFilterKeys) {
      const value = values[key].trim();
      if (value && (fullAccess || !['minPrice', 'maxPrice'].includes(key))) next.set(key, value);
    }
    if (sort && sort !== 'newest' && (values.unit || !['quantity_desc', 'price_asc', 'price_desc'].includes(sort)) &&
        (fullAccess || !sort.startsWith('price_'))) next.set('sort', sort);
    if (next.toString() !== query) {
      setDraft({ query, nextQuery: next.toString(), values });
      setParams(next, { replace: true, preventScrollReset: true });
    }
    return next.toString();
  }
  function update(patch, debounce = false) {
    emptyRetry.current = null;
    clearTimeout(timer.current);
    const values = { ...form, ...patch };
    if (patch.unit === '') Object.assign(values, { minQuantity: '', maxQuantity: '', minPrice: '', maxPrice: '' });
    setDraft({ query, values });
    if (composing.current || Object.keys(rangeErrors(values)).length) return;
    if (debounce) timer.current = setTimeout(() => commit(values), 350);
    else commit(values);
  }
  function clear() {
    emptyRetry.current = null;
    clearTimeout(timer.current);
    setDraft(null);
    setParams({}, { replace: true, preventScrollReset: true });
  }
  function page(number) {
    emptyRetry.current = null;
    const next = new URLSearchParams(params);
    next.set('page', String(number));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const fieldErrors = { ...error?.fields, ...rangeErrors(form) };
  const activeKeys = marketFilterKeys.filter(key => applied[key] &&
    !(key === 'unit' && (applied.minQuantity || applied.maxQuantity)));
  const activeFilters = activeKeys.length;
  const resultText = data ? `${bangla(data.total)}টি বিজ্ঞাপন পাওয়া গেছে` : loading ? 'ফসল খোঁজা হচ্ছে…' : 'ফলাফল দেখা যাচ্ছে না';
  const searchKey = JSON.stringify([form, params.get('sort'), params.get('page'), user?.id, fullAccess]);
  const resultsCurrent = !loading && !error && marketFilterKeys.every(key => form[key].trim() === applied[key]);
  function pieceSearch() {
    const next = new URLSearchParams(params);
    next.set('unit', 'piece');
    for (const key of ['minQuantity', 'maxQuantity', 'minPrice', 'maxPrice', 'page']) next.delete(key);
    if (['quantity_desc', 'price_asc', 'price_desc'].includes(next.get('sort'))) next.delete('sort');
    return '?' + next.toString();
  }
  function aiMessage(message) {
    setAiNotice(message ? { key: searchKey, message } : null);
  }
  function applyAiFilters(filters, retried) {
    // The AI button runs the sentence as a new search. Previous bounds may
    // be the reason the ordinary search returned no results in the first place.
    const values = { ...emptyMarketFilters, ...filters };
    const target = commit(values, null);
    if (!retried) emptyRetry.current = { query: target, viewer };
    if (target === query) {
      setDraft(null);
      if (loading) return;
      emptyRetry.current = null;
      if (!retried && !error && data?.total === 0) reload();
      else if (marketFilterKeys.every(key => form[key].trim() === applied[key]))
        aiMessage('এই ফিল্টার দিয়েই খোঁজা হয়েছে।');
      return;
    }
    setAiNotice(null);
  }
  function chipLabel(key) {
    const value = applied[key];
    if (key === 'category') return categories.find(c => c.id === value)?.name || 'ফসলের শ্রেণি';
    if (key === 'unit') return unitLabels[value] || value;
    const labels = { minQuantity: 'অন্তত', maxQuantity: 'সর্বোচ্চ', minPrice: 'দাম কমপক্ষে', maxPrice: 'দাম সর্বোচ্চ',
      harvestFrom: 'ফসল কাটা শুরু', harvestTo: 'ফসল কাটা শেষ', availableFrom: 'সরবরাহ শুরু', availableTo: 'সরবরাহ শেষ' };
    if (!labels[key]) return value;
    const suffix = key.endsWith('Quantity') ? (unitLabels[applied.unit] || '') : key.endsWith('Price') ? 'টাকা/' + unitLabels[applied.unit] : '';
    return [labels[key], bangla(value), suffix].filter(Boolean).join(' ');
  }
  const filterChips = activeFilters > 0 && <>
    {activeKeys.map(key => <button key={key} aria-label={chipLabel(key) + ' মুছুন'}
      onClick={() => update(key === 'district' ? { district: '', upazila: '' } : { [key]: '' })}>
      {chipLabel(key)} <X size={13} aria-hidden="true" />
    </button>)}
    <button className="market-clear" onClick={clear}>সব মুছুন</button>
  </>;
  return (
    <section className="page-container market-page market-browse">
      <div className="market-heading">
        <h1>ফসলের বাজার</h1>
        <div className="market-live-search" role="search" aria-label="বাজারে ফসল খুঁজুন">
          <div className="market-query"><Search size={18} aria-hidden="true" />
            <SuggestInput type="search" name="q" aria-label="ফসলের নাম" placeholder="ফসলের নাম দিয়ে খুঁজুন…" maxLength={100}
              choices={cropSuggestions(form.q)} onPick={q => update({ q })} autoComplete="off" value={form.q}
              onEnter={e => {
                if (composing.current || !aiButton.current || aiButton.current.disabled) return;
                e.preventDefault();
                aiButton.current.click();
              }}
              onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }}
              onCompositionEnd={e => { composing.current = false; update({ q: e.currentTarget.value }, true); }}
              onChange={e => update({ q: e.target.value }, true)} />
            <MarketAiSearch buttonRef={aiButton} text={form.q.trim()} searchKey={searchKey} onFilters={applyAiFilters} onMessage={aiMessage} />
          </div>
          <button type="button" className="button market-filter-trigger" ref={filterButton} popoverTarget="market-filter-panel">
            <SlidersHorizontal size={16} /> ফিল্টার
            {activeFilters > 0 && <span className="market-filter-count" aria-hidden="true">{bangla(activeFilters)}</span>}
          </button>
          <FloatingPanel anchor={filterButton} id="market-filter-panel" align="end" role="group" aria-label="বাজারের ফিল্টার">
            <MarketFilters form={form} update={update} fullAccess={fullAccess} categories={categories} errors={fieldErrors} />
            {filterChips && <div className="market-chips market-popup-chips">{filterChips}</div>}
          </FloatingPanel>
        </div>
        {user?.role === 'farmer' && (
          <Link className="button button-secondary" to="/account/listings">
            আমার বিজ্ঞাপন
          </Link>
        )}
      </div>
      <MarketAccessNotice compact access={{ canViewPrices: fullAccess }} />
      {aiNotice?.key === searchKey && <p role="status">{aiNotice.message}</p>}
      <div className="market-results-toolbar">
        <p role="status">{resultText}{loading && data && <span className="sr-only">। হালনাগাদ হচ্ছে…</span>}</p>
        <div className="market-chips market-toolbar-chips">{filterChips}</div>
        <div className="market-sort">
          <label htmlFor="market-sort">সাজান</label>
          <CompactSelect
            id="market-sort"
            value={params.get('sort') || 'newest'}
            onChange={e => commit(Object.keys(rangeErrors(form)).length ? applied : form, e.target.value)}
          >
            <option value="newest">নতুন বিজ্ঞাপন আগে</option>
            <option value="available_asc">আগে সরবরাহ হবে</option>
            <option value="harvest_asc">আগে ফসল কাটা হবে</option>
            {params.get('unit') && <option value="quantity_desc">বেশি মজুত আগে</option>}
            {fullAccess && params.get('unit') && (
              <>
                <option value="price_asc">কম দাম আগে</option>
                <option value="price_desc">বেশি দাম আগে</option>
              </>
            )}
          </CompactSelect>
          <button
            type="button"
            className="market-reload"
            onClick={reload}
            disabled={loading}
            aria-label="বাজারের তালিকা হালনাগাদ করুন"
          >
            <RefreshCw className={loading ? 'spin' : undefined} size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      {loading && !data ? (
        <div className="admin-loading" role="status">
          <LoaderCircle className="spin" size={22} aria-hidden="true" /> ফসলের বিজ্ঞাপনগুলো দেখা
          হচ্ছে…
        </div>
      ) : error ? (
        <div className="market-error">
          <p className="form-alert" role="alert">
            {error.message}
          </p>
          <button className="button button-secondary" onClick={reload}>
            আবার চেষ্টা করুন
          </button>
        </div>
      ) : data?.listings.length ? (
        <>
          <div className="listing-grid">
            {data.listings.map((listing) => (
              <MarketCropCard
                key={listing.id}
                listing={listing}
                searchUnit={applied.unit}
                from={location.pathname + location.search}
              />
            ))}
          </div>
          {data.pages > 1 && (
            <nav className="review-pagination" aria-label="বাজারের পাতা">
              <button
                className="button button-secondary"
                disabled={loading || data.page <= 1}
                onClick={() => page(data.page - 1)}
              >
                আগের পাতা
              </button>
              <span>
                পাতা {bangla(data.page)} / {bangla(data.pages)}
              </span>
              <button
                className="button button-secondary"
                disabled={loading || data.page >= data.pages}
                onClick={() => page(data.page + 1)}
              >
                পরের পাতা
              </button>
            </nav>
          )}
        </>
      ) : (
        <div className="listing-empty">
          <span className="listing-empty-icon">
            <Search size={30} aria-hidden="true" />
          </span>
          <h2>
            {activeFilters ? 'এই খোঁজে কোনো ফসল পাওয়া যায়নি' : 'বাজারে এখন কোনো ফসলের বিজ্ঞাপন নেই'}
          </h2>
          <p role="status">
            {applied.q ? 'অন্য নামে খুঁজে দেখুন অথবা AI দিয়ে খুঁজতে Enter চাপুন।'
              : activeFilters ? 'অন্য নাম বা অবস্থান দিয়ে খুঁজুন, অথবা ফিল্টার মুছে আবার দেখুন।'
              : 'কৃষকের নতুন বিজ্ঞাপন প্রকাশ হলে এখানে দেখা যাবে।'}
          </p>
          {data?.page > 1 ? (
            <button className="button button-secondary" onClick={() => page(1)}>
              প্রথম পাতায় যান
            </button>
          ) : (
            activeFilters > 0 && (
              <button className="button button-secondary" onClick={clear}>
                সব ফিল্টার মুছুন
              </button>
            )
          )}
        </div>
      )}
      {resultsCurrent && data?.hasPieceAlternatives && (
        <div className="market-piece-alternative">
          <Link className="text-link" to={pieceSearch()}>{applied.q ? `পিসে দেওয়া ${applied.q}ও দেখুন` : 'পিসে দেওয়া বিজ্ঞাপনও দেখুন'}</Link>
          <span>ওজন দেওয়া নেই বলে এগুলো আলাদা দেখানো হচ্ছে।</span>
        </div>
      )}
    </section>
  );
}
