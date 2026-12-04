import { env } from '../config/env.js';

const bn = value => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 3 }).format(value);

// All displayed sentences come from verified figures. The model may prioritize
// these sentences, but cannot introduce text, figures or identifying details.
export async function summarizeFarmerReport(report) {
  const { demand, stock, recent, prior, priceBand } = report;
  const unit = report.unit === 'piece' ? 'পিস' : 'কেজি';
  const facts = [];
  if (recent?.orders === 0 && prior?.orders === 0) {
    facts.push('গত চৌদ্দ দিনে এই জেলায় এই ফসলের কোনো অর্ডার সম্পন্ন হয়নি।');
  } else if (recent && prior) {
    const movement = recent.quantity > prior.quantity ? 'বেশি' : 'কম';
    facts.push(recent.quantity === prior.quantity
      ? 'দুই সপ্তাহে সম্পন্ন অর্ডারে সরবরাহের পরিমাণ সমান ছিল।'
      : `আগের সাত দিনের তুলনায় গত সাত দিনে ${bn(Math.abs(recent.quantity - prior.quantity))} ${unit} ${movement} সরবরাহ হয়েছে।`);
    if (recent.quantity > prior.quantity && recent.orders < prior.orders)
      facts.push('কমসংখ্যক অর্ডারে বেশি ফসল সরবরাহ হয়েছে। প্রতি অর্ডারে সরবরাহের গড় পরিমাণ বেড়েছে।');
  }
  if (demand?.records) facts.push(`সারা প্ল্যাটফর্মে ${bn(demand.people)} জন ক্রেতার সক্রিয় চাহিদা মোট ${bn(demand.quantity)} ${unit}।`);
  if (stock?.records) facts.push(`জেলার ${bn(stock.records)}টি সক্রিয় বিজ্ঞাপনে এখন ${bn(stock.quantity)} ${unit} মজুত আছে।`);
  if (priceBand) facts.push(`গত সাত দিনে জেলার ${bn(recent.orders)}টি সম্পন্ন অর্ডারের মাঝামাঝি দর ${bn(priceBand.low)} থেকে ${bn(priceBand.high)} টাকার নিচে ছিল।`);
  if (!facts.length) facts.push('বাজারের প্রবণতা বোঝানোর মতো পর্যাপ্ত সম্মিলিত তথ্য এখনও নেই।');
  const fallback = { sentences: facts.slice(0, 2), curatedByAi: false };
  if (facts.length <= 2 || !env.gemini.apiKey) return fallback;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.gemini.model)}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.gemini.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'কৃষকের বাজার বোঝার জন্য সবচেয়ে প্রাসঙ্গিক দুটি ভিন্ন বাক্য বেছে নিন। শুধু তাদের শূন্য থেকে শুরু হওয়া ক্রমিক নম্বর দিন।' }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(facts) }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: {
          type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2,
        }, maxOutputTokens: 512 },
      }),
    });
    if (!response.ok) return fallback;
    const candidate = (await response.json()).candidates?.[0];
    if (candidate?.finishReason !== 'STOP') return fallback;
    const indices = JSON.parse(candidate.content.parts.filter(p => !p.thought).map(p => p.text).join(''));
    if (!Array.isArray(indices) || indices.length !== 2 || new Set(indices).size !== 2 ||
        !indices.every(i => Number.isInteger(i) && i >= 0 && i < facts.length)) return fallback;
    return { sentences: indices.map(i => facts[i]), curatedByAi: true };
  } catch {
    return fallback;
  }
}
