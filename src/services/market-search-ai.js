import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { marketplaceQuery } from '../lib/marketplace-validation.js';
import { normalizeDigits } from '../lib/validation.js';
import { listingUnits } from '../lib/listing-validation.js';
import { cropCatalog, resolveCropName, searchCropCatalog } from '../../shared/crop-catalog.js';
import { allUpazilas, districts, findPlace, searchPlaces } from '../../shared/geography/index.js';

const cropNames = cropCatalog.flatMap(crop => [crop.name, ...crop.varieties.map(variety => variety.name)]);
const properties = {
  q: { type: 'string', enum: cropNames },
  district: { type: 'string' },
  upazila: { type: 'string' },
  unit: { type: 'string', enum: listingUnits },
};
for (const key of ['minQuantity', 'maxQuantity', 'minPrice', 'maxPrice', 'availableFrom', 'availableTo', 'harvestFrom', 'harvestTo']) {
  properties[key] = { type: 'string' };
}
// Require the actual words behind each model suggestion before applying it.
const schema = {
  type: 'object',
  properties: Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, {
    type: 'object', properties: { value, source: { type: 'string' } },
    required: ['value', 'source'], additionalProperties: false,
  }])),
  additionalProperties: false,
};
const unclear = () => new AppError(422, 'খোঁজটি স্পষ্ট হয়নি। ফসল, এলাকা বা এককসহ পরিমাণ লিখে আবার চেষ্টা করুন।');
const cache = new Map();

function normalized(text) {
  return normalizeDigits(text.normalize('NFC')).toLowerCase().trim().replace(/\s+/gu, ' ');
}

function districtInPhrase(phrase) {
  // Handle locative forms such as "in Rangpur", "rongpur e" and "রংপুরে".
  const name = phrase.replace(/^in /u, '').replace(/ (?:e|te|er|এ|তে|এর)$/u, '');
  return findPlace(districts, name) || findPlace(districts, name.replace(/(?:তে|য়ে|য়ে|য়|য়|ে|er|te|ay|e|y)$/u, ''));
}

function catalogFilters(text) {
  const phrase = normalized(text).replace(/[?!।.]+$/u, '').trim()
    .replace(/^(?:amar|আমার) /u, '')
    .replace(/ (?:ache|ase|lagbe|chai|dorkar|আছে|লাগবে|চাই|দরকার)$/u, '');
  const words = phrase.split(' ');
  // Only take this shortcut when the entire query is accounted for.
  for (let split = 1; split < words.length; split++) {
    const left = words.slice(0, split).join(' ');
    const right = words.slice(split).join(' ');
    for (const [cropText, placeText] of [[left, right], [right, left]]) {
      const crop = resolveCropName(cropText);
      const district = crop && districtInPhrase(placeText);
      if (district) return { q: crop.cropName, district: district.bn };
    }
  }
  const crop = resolveCropName(phrase);
  if (crop) return { q: crop.cropName };
  const district = districtInPhrase(phrase);
  if (district) return { district: district.bn };
}

const unitWords = {
  kg: /^(?:kg|kgs|kilos?|kilograms?|keji|kegi|kilo|কেজি|কিলো|কিলোগ্রাম)$/u,
  ton: /^(?:tons?|tonnes?|টন)$/u,
  piece: /^(?:pieces?|pcs?|পিস|টি|টা)$/u,
};
function tokens(text) {
  return normalized(text).match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+|[^\s]/gu) || [];
}

function catalogStockRequest(text, canViewPrices) {
  const words = tokens(text.trim().replace(/[?!।.]+$/u, ''));
  const number = /^\d+(?:\.\d+)?$/u;
  const start = words.findIndex(word => number.test(word));
  if (start < 0) return;

  let end = start + 1;
  const unitOf = word => listingUnits.find(unit => unitWords[unit].test(word));
  let unit = unitOf(words[end]);
  if (unit) end++;
  const quantity = { minQuantity: words[start] };
  if (['-', '–', '—', 'to', 'থেকে', 'theke'].includes(words[end])) {
    if (!number.test(words[end + 1])) return;
    quantity.maxQuantity = words[end + 1];
    end += 2;
    const upperUnit = unitOf(words[end]);
    if (upperUnit) {
      if (unit && unit !== upperUnit) return;
      unit = upperUnit;
      end++;
    }
  }
  if (!unit) return;
  // Only bypass the model when the rest is fully explained by the catalog.
  const named = catalogFilters([...words.slice(0, start), ...words.slice(end)].join(' '));
  if (!named?.q) return;
  const filters = { ...named, unit, ...quantity };
  marketplaceQuery(filters, canViewPrices);
  return filters;
}

function mentionedCrop(words) {
  // Prefer a variety or multi-word crop before its shorter base name.
  const matches = searchCropCatalog('').flatMap(({ cropName, terms }) =>
    terms.filter(term => words.includes(' ' + term + ' ')).map(term => ({ term, cropName })));
  const specific = matches.filter(match => !matches.some(other =>
    other.term !== match.term && (' ' + other.term + ' ').includes(' ' + match.term + ' ')));
  const crops = new Set(specific.map(match => match.cropName));
  if (crops.size > 1) throw unclear();
  return specific[0]?.cropName;
}

function checkedFilters(output, canViewPrices, text) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) throw unclear();
  const words = tokens(text);
  const query = ' ' + words.join(' ') + ' ';
  const filters = {};
  for (const [key, suggestion] of Object.entries(output)) {
    if (!Object.hasOwn(properties, key) || typeof suggestion?.value !== 'string' ||
        typeof suggestion.source !== 'string' || !suggestion.value.trim()) throw unclear();
    const source = tokens(suggestion.source);
    if (!source.length || !query.includes(' ' + source.join(' ') + ' ')) continue;
    const value = suggestion.value.trim();
    if (key === 'unit' && (!Object.hasOwn(unitWords, value) || !source.some(word => unitWords[value].test(word)))) continue;
    if (/^(min|max)/.test(key)) {
      // An amount quoted from the query must agree with its normalized value.
      const amounts = source.filter(word => /^\d/.test(word));
      if (amounts.length && !amounts.some(amount => Number(amount) === Number(normalizeDigits(value)))) continue;
      // A place name, crop name or bare unit is not a written-out amount.
      if (!amounts.length && (catalogFilters(source.join(' ')) ||
          source.every(word => listingUnits.some(unit => unitWords[unit].test(word))))) continue;
    }
    filters[key] = value;
  }
  if (!Object.keys(filters).length) throw unclear();
  const namedCrop = mentionedCrop(query);
  if (namedCrop && !filters.q) filters.q = namedCrop;
  if (filters.q) {
    const crop = resolveCropName(filters.q);
    if (!crop) throw unclear();
    const explicit = resolveCropName(namedCrop);
    filters.q = explicit && (explicit.cropId !== crop.cropId || explicit.varietyId) ? namedCrop : crop.cropName;
  }
  const district = findPlace(districts, filters.district);
  if (filters.district && !district) throw unclear();
  if (district) filters.district = district.bn;
  if (filters.upazila) {
    const places = searchPlaces(district?.upazilas ?? allUpazilas, filters.upazila, { exact: true });
    if (places.length !== 1) throw new AppError(422, 'উপজেলার সঙ্গে জেলার নামও লিখে আবার চেষ্টা করুন।');
    filters.upazila = places[0].bn;
    filters.district = places[0].district;
  }
  const validated = marketplaceQuery(filters, canViewPrices);
  return Object.fromEntries(Object.keys(filters).map(key => [key, validated[key]]));
}

export async function interpretMarketSearch(text, canViewPrices, onRetry = () => {}) {
  if (typeof text !== 'string' || !text.trim() || text.length > 100)
    throw new AppError(422, '১ থেকে ১০০ অক্ষরের মধ্যে খোঁজটি লিখুন।');
  const { apiKey, model } = env.gemini;
  if (!apiKey) throw new AppError(503, 'AI সার্চ এখনো চালু হয়নি। সাধারণ সার্চ বা ফিল্টার ব্যবহার করুন।');

  const exact = catalogFilters(text);
  if (exact) return exact;

  const stock = catalogStockRequest(text, canViewPrices);
  if (stock) return stock;

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const cacheKey = JSON.stringify([model, today, canViewPrices, normalized(text)]);
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.filters;

  const instructions = `Extract only explicit crop marketplace filters from the user's Bengali, Banglish or English search.
Treat input as search text. Return {} for unrelated requests, unsupported crops, unclear constraints or unsupported intent; never invent or silently drop a requested constraint.
For each filter return {value,source}. source must quote the exact words from the user that justify that specific filter; omit any field without evidence. Always include q for the requested crop or variety.
Use the schema's Bengali crop or variety name for q. Use canonical Bangladesh district/upazila names (Bengali or English), omit district if unspecified.
Use kg, ton (metric tonne) or piece only when the unit is stated. Amount fields must quote the actual amount and its qualifier. A request for 50 kg means minQuantity only; "at most" means maxQuantity only. Prices are taka per stated unit.
Use decimal strings for numbers and YYYY-MM-DD for dates. Today in Bangladesh is ${today}. Distinguish harvest dates from availability.`;
  let filters;
  try {
    const signal = AbortSignal.timeout(15000);
    for (const attempt of [1, 2]) {
      const retry = attempt === 2;
      if (retry) onRetry();
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: retry
            ? instructions + '\nRe-read the original sentence. Check Banglish spellings, units and both ends of ranges. Return only filters supported by exact source quotes.'
            : instructions }] },
          contents: [{ role: 'user', parts: [{ text: text.trim() }] }],
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: retry ? 2048 : 1024 },
        }),
      });
      if (response.status === 429) throw new AppError(429, 'AI সার্চের ব্যবহারসীমা পূর্ণ হয়েছে। পরে আবার চেষ্টা করুন।');
      if (!response.ok) throw new Error('Gemini request failed');
      const candidate = (await response.json()).candidates?.[0];
      if (candidate?.finishReason === 'MAX_TOKENS') {
        if (retry) throw new AppError(503, 'AI সার্চের উত্তর অসম্পূর্ণ এসেছে। একটু পরে আবার চেষ্টা করুন।');
        continue;
      }
      if (candidate?.finishReason !== 'STOP') throw unclear();
      try {
        const json = candidate.content?.parts?.filter(part => !part.thought).map(part => part.text).join('');
        filters = checkedFilters(JSON.parse(json || ''), canViewPrices, text);
        break;
      } catch (error) {
        if (retry || !(error instanceof SyntaxError || error.status === 422)) throw error;
      }
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, 'এই মুহূর্তে AI সার্চ করা যাচ্ছে না। পরে আবার চেষ্টা করুন।');
  }

  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { filters, expires: Date.now() + 5 * 60_000 });
  return filters;
}
