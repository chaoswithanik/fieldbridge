import { useId, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { FloatingPanel } from './CompactPickers.jsx';
import LocationFields from './LocationFields.jsx';
import FormField from './FormField.jsx';
import { unitLabels } from '../lib/listings.js';

export const rangeFields = [
  ['minQuantity', 'maxQuantity', 'মজুতের পরিমাণ'],
  ['minPrice', 'maxPrice', 'প্রতি এককের দাম (৳)'],
  ['harvestFrom', 'harvestTo', 'ফসল কাটার সময়'],
  ['availableFrom', 'availableTo', 'সরবরাহ শুরুর সময়'],
];

export function rangeErrors(form) {
  const errors = {};
  const digits = value => value.replace(/[০-৯]/g, n => '০১২৩৪৫৬৭৮৯'.indexOf(n)).trim();
  for (const [min, max] of rangeFields) {
    const numeric = min.startsWith('min');
    const price = min === 'minPrice';
    const pattern = price ? /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/ : /^(0|[1-9]\d{0,8})(\.\d{1,3})?$/;
    for (const key of [min, max]) {
      const value = digits(form[key]);
      if (numeric && value && (!pattern.test(value) || (!price && form.unit === 'piece' && !Number.isInteger(Number(value)))))
        errors[key] = 'সঠিক পরিমাণ লিখুন।';
    }
    if (form[min] && form[max] && !errors[min] && !errors[max]) {
      const outOfOrder = numeric ? Number(digits(form[min])) > Number(digits(form[max])) : form[min] > form[max];
      if (outOfOrder) errors[max] = 'শেষ মান শুরুর মানের চেয়ে কম হতে পারে না।';
    }
  }
  return errors;
}

function Group({ label, children }) {
  const trigger = useRef(null);
  const id = useId();
  return <div>
    <button type="button" ref={trigger} popoverTarget={id} className="market-group-trigger">
      {label}<ChevronDown size={14} aria-hidden="true" />
    </button>
    <FloatingPanel anchor={trigger} id={id} className="market-group-content" role="group" aria-label={label}>
      {children}
    </FloatingPanel>
  </div>;
}

export default function MarketFilters({ form, update, fullAccess, categories, errors }) {
  function range([min, max, label]) {
    const numeric = min.startsWith('min');
    return <fieldset key={min} className="market-range-set">
      <legend>{label}</legend>
      <div className="market-range">{[min, max].map((key, index) => (
        <FormField key={key} name={key} label={(numeric ? ['সর্বনিম্ন', 'সর্বোচ্চ'] : ['শুরু', 'শেষ'])[index]}
          type={numeric ? 'text' : 'date'} inputMode={numeric ? 'decimal' : undefined}
          disabled={numeric && !form.unit} optional value={form[key]} error={errors[key]}
          onChange={e => update({ [key]: e.target.value }, numeric)} />
      ))}</div>
    </fieldset>;
  }
  return <div className="market-filter-groups">
    <Group label="এলাকা"><div className="market-range"><LocationFields optional values={form} errors={errors} onChange={patch => update(patch)} /></div></Group>
    <Group label={fullAccess ? 'পরিমাণ ও দাম' : 'পরিমাণ'}>
      <FormField name="unit" label="একক" optional value={form.unit} error={errors.unit}
        options={[{ value: '', label: 'একক বেছে নিন' }, ...Object.entries(unitLabels).map(([value, label]) => ({ value, label }))]}
        onChange={e => update({ unit: e.target.value })} />
      {range(rangeFields[0])}{fullAccess && range(rangeFields[1])}
    </Group>
    <Group label="তারিখ">{rangeFields.slice(2).map(range)}</Group>
    {categories.length > 0 && <Group label="ফসলের শ্রেণি"><FormField name="category" label="শ্রেণি" optional
      options={[{ value: '', label: 'সব শ্রেণি' }, ...categories.map(({ id, name }) => ({ value: id, label: name }))]}
      value={form.category} onChange={e => update({ category: e.target.value })} /></Group>}
  </div>;

}
