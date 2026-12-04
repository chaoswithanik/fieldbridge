import { env } from '../config/env.js';

// Only these predefined Bengali observations can leave the server or reach the UI.
export async function summarizeFarmerReport(report) {
  const balances = {
    moreDemand: 'জেলায় সরবরাহ চেয়ে যে পরিমাণ চাহিদা দেওয়া হয়েছে, তা স্থানীয় বিজ্ঞাপনগুলোর মজুতের চেয়ে বেশি।',
    moreStock: 'জেলার বিজ্ঞাপনগুলোতে এখন যে পরিমাণ ফসল আছে, স্থানীয় সরবরাহের জন্য চাওয়া পরিমাণ তার চেয়ে কম।',
    equal: 'জেলায় চাওয়া ফসলের পরিমাণ আর স্থানীয় বিজ্ঞাপনের মজুত এখন সমান।',
    stockOnly: 'জেলায় ফসলের মজুত আছে। এই জেলায় সরবরাহ চেয়ে সক্রিয় চাহিদা পাওয়া যায়নি।',
    demandOnly: 'এই জেলায় সরবরাহ চেয়ে চাহিদা আছে। স্থানীয় বিজ্ঞাপনে এখন মজুত পাওয়া যায়নি।',
    none: 'জেলায় এই ফসলের সক্রিয় চাহিদা বা বিক্রির মজুত পাওয়া যায়নি।',
  };
  const facts = [];
  if (balances[report.balance]) facts.push(balances[report.balance]);
  else if (report.stock === 'available') facts.push('জেলায় এই ফসল বিক্রির জন্য আছে। চাহিদার সঙ্গে তুলনা করার মতো সম্মিলিত তথ্য এখনও কম।');
  else if (report.demand === 'active') facts.push('এই জেলায় ফসল সরবরাহের চাহিদা আছে। মজুতের সঙ্গে তুলনা করার মতো সম্মিলিত তথ্য এখনও কম।');
  if (report.sales === 'active') facts.push('গত সাত দিনে এই জেলার কৃষকেরা সম্পন্ন অর্ডারে ফসল সরবরাহ করেছেন।');
  if (report.sales === 'none') facts.push('গত সাত দিনে এই জেলায় এই ফসলের কোনো অর্ডার সম্পন্ন হয়নি।');
  if (report.price !== 'insufficient' && report.price) facts.push('সাম্প্রতিক লেনদেনের ভিত্তিতে আপনার চাওয়া দামের অবস্থান দেখা যাচ্ছে।');
  if (!facts.length) facts.push('জেলার বাজার বুঝতে আরও কয়েকজন ক্রেতা ও কৃষকের তথ্য প্রয়োজন।');
  if (facts.length <= 2) return { sentences: facts, curatedByAi: false };
  const indices = await chooseObservationIndices(facts, 2,
    'কৃষকের বাজার বোঝার জন্য সবচেয়ে প্রাসঙ্গিক দুটি ভিন্ন বাক্য বেছে নিন।');
  return { sentences: indices ? indices.map(i => facts[i]) : facts.slice(0, 2), curatedByAi: Boolean(indices) };
}

export async function chooseObservationIndices(facts, count, instruction) {
  if (!env.gemini.apiKey) return null;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.gemini.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction + ' শুধু শূন্য থেকে শুরু হওয়া ক্রমিক নম্বর দিন।' }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(facts) }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: {
          type: 'array', items: { type: 'integer' }, minItems: count, maxItems: count,
        }, maxOutputTokens: 512 },
      }),
    });
    if (!response.ok) return null;
    const candidate = (await response.json()).candidates?.[0];
    if (candidate?.finishReason !== 'STOP') return null;
    const indices = JSON.parse(candidate.content.parts.filter(p => !p.thought).map(p => p.text).join(''));
    if (!Array.isArray(indices) || indices.length !== count || new Set(indices).size !== count ||
        !indices.every(i => Number.isInteger(i) && i >= 0 && i < facts.length)) return null;
    return indices;
  } catch {
    return null;
  }
}
