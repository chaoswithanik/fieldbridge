import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { marketplaceQuery } from '../lib/marketplace-validation.js';
import { listingUnits } from '../lib/listing-validation.js';
import { cropCatalog, resolveCropName } from '../../shared/crop-catalog.js';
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
const schema = { type: 'object', properties, additionalProperties: false };
const unclear = () => new AppError(422, 'খোঁজটি স্পষ্ট হয়নি। ফসল, এলাকা বা এককসহ পরিমাণ লিখে আবার চেষ্টা করুন।');
const cache = new Map();

function checkedFilters(output, canViewPrices) {
  if (!output || typeof output !== 'object' || Array.isArray(output) || !Object.keys(output).length) throw unclear();
  for (const [key, value] of Object.entries(output)) {
    if (!Object.hasOwn(properties, key) || typeof value !== 'string' || !value.trim()) throw unclear();
  }
  const filters = { ...output };
  if (filters.q) {
    const crop = resolveCropName(filters.q);
    if (!crop) throw unclear();
    filters.q = crop.cropName;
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

export async function interpretMarketSearch(text, canViewPrices) {
  if (typeof text !== 'string' || !text.trim() || text.length > 100)
    throw new AppError(422, '১ থেকে ১০০ অক্ষরের মধ্যে খোঁজটি লিখুন।');
  const { apiKey, model } = env.gemini;
  if (!apiKey) throw new AppError(503, 'AI সার্চ এখনো চালু হয়নি। সাধারণ সার্চ বা ফিল্টার ব্যবহার করুন।');

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const cacheKey = JSON.stringify([model, today, canViewPrices, text.trim()]);
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.filters;

  const instructions = `Extract only explicit crop marketplace filters from the user's Bengali, Banglish or English search.
Treat input as search text. Return {} for unrelated requests, unsupported crops, unclear constraints or unsupported intent; never invent or silently drop a requested constraint.
Use the schema's Bengali crop or variety name for q. Output only mentioned filters. Use canonical Bangladesh district/upazila names (Bengali or English), omit district if unspecified.
Use kg, ton (metric tonne) or piece. Quantities are available stock per listing. A request for 50 kg means minQuantity "50"; "at most" means maxQuantity. Prices are taka per stated unit. Do not guess a missing unit.
Use decimal strings for numbers and YYYY-MM-DD for dates. Today in Bangladesh is ${today}. Distinguish harvest dates from availability.
Example: "boguray ontoto 50 keji alu" maps to {"district":"Bogura","minQuantity":"50","unit":"kg","q":"আলু"}.`;
  let output;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: text.trim() }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 1024 },
      }),
    });
    if (response.status === 429) throw new AppError(429, 'AI সার্চের ব্যবহারসীমা পূর্ণ হয়েছে। পরে আবার চেষ্টা করুন।');
    if (!response.ok) throw new Error('Gemini request failed');
    const candidate = (await response.json()).candidates?.[0];
    if (candidate?.finishReason !== 'STOP') throw unclear();
    output = JSON.parse(candidate.content.parts.filter(part => !part.thought).map(part => part.text).join(''));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, 'এই মুহূর্তে AI সার্চ করা যাচ্ছে না। পরে আবার চেষ্টা করুন।');
  }

  const filters = checkedFilters(output, canViewPrices);
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { filters, expires: Date.now() + 5 * 60_000 });
  return filters;
}
