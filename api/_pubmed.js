// Поиск научных исследований в PubMed (бесплатный сервис E-utilities Национальной медицинской библиотеки США).
// Берём обзоры, метаанализы и рандомизированные исследования за последние годы, у каждого номер, название, год и аннотацию.
// Сбой поиска не ломает текст: тогда исследований нет, и ИИ помечает факты «(проверить)».
const EU = () => process.env.PUBMED_URL || 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const strip = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Без ключа PubMed разрешает 3 запроса в секунду, иначе отвечает 429 (20.12 так терялись все источники).
// Поэтому запросы идут не чаще раза в 400 мс, а на 429 и 503 пробуем ещё раз через секунду.
let last = 0;
async function get(url) {
  for (let i = 0; ; i++) {
    const wait = last + 400 - Date.now(); if (wait > 0) await new Promise(ok => setTimeout(ok, wait));
    last = Date.now();
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (![429, 503].includes(r.status) || i >= 2) return r;
    await new Promise(ok => setTimeout(ok, 1100 * (i + 1)));
  }
}
const PT = '(meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR review[pt])';
async function search(term, n) {
  const s = await get(`${EU()}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&tool=masterkont&retmax=${n}&term=${encodeURIComponent(term)}`);
  if (!s.ok) throw new Error(`esearch ${s.status}`);
  return ((await s.json()).esearchresult?.idlist || []).filter(x => /^\d{1,9}$/.test(x));
}
// queries: 1–3 запроса по 2–4 английских слова. Каждое слово ищем в названии или аннотации.
export async function studies(queries, n = 8) {
  queries = (Array.isArray(queries) ? queries : [queries]).map(q => String(q || '').replace(/[^A-Za-z0-9 -]/g, ' ').trim().split(/\s+/).filter(w => w.length > 1).slice(0, 4)).filter(w => w.length).slice(0, 3);
  if (!queries.length) return [];
  try {
    const ids = [], since = `${new Date().getFullYear() - 15}:3000[dp] AND hasabstract`;
    for (const words of queries) {
      const tiab = words.map(w => `${w}[tiab]`).join(' AND ');
      let got = await search(`(${tiab}) AND ${PT} AND ${since}`, 5);
      if (got.length < 3) got = [...got, ...(await search(`(${tiab}) AND ${since}`, 5))];
      for (const x of got) if (!ids.includes(x)) ids.push(x);
    }
    ids.splice(n);
    return await abstracts(ids);
  } catch (e) { console.error('pubmed', e.name, e.message); return []; }
}
// Номер, название, год и аннотация по номерам работ.
async function abstracts(ids, size = 1100) {
  if (!ids.length) return [];
  const f = await get(`${EU()}/efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&tool=masterkont&id=${ids.join(',')}`);
  if (!f.ok) throw new Error(`efetch ${f.status}`);
  const xml = await f.text();
  return xml.split(/<PubmedArticle[\s>]/).slice(1).map(a => ({
    pmid: /<PMID[^>]*>(\d+)<\/PMID>/.exec(a)?.[1] || '',
    title: strip(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/.exec(a)?.[1]).slice(0, 240),
    year: /<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/.exec(a)?.[1] || /<Year>(\d{4})<\/Year>/.exec(a)?.[1] || '',
    abstract: strip([...a.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map(m => m[1]).join(' ')).slice(0, size),
  })).filter(x => x.pmid && ids.includes(x.pmid) && x.title && x.abstract);
}
// Работы, на которые ссылается автор поста: «Buffey и др., Sports Medicine, 2022» → фамилия первого автора и год.
// refs: строки ссылок. Возвращает [{ref, pmid, title, year, abstract}]: по одной-две работы на ссылку, ref это номер ссылки.
// Ссылку без латинской фамилии или года не ищем: такую работу автор проверяет сам.
export const refOf = s => { const who = String(s ?? ''), au = /\b([A-Z][a-z'\u00C0-\u017F-]{1,40})\b/.exec(who)?.[1], y = /\b(19[5-9]\d|20\d\d)\b/.exec(who)?.[1]; return au && y ? { au, y } : null; };
export async function cited(refs) {
  const want = (Array.isArray(refs) ? refs : []).slice(0, 8).map((s, ref) => ({ ref, q: refOf(s) })).filter(x => x.q);
  if (!want.length) return [];
  try {
    const hits = [];
    for (const { ref, q } of want) for (const pmid of await search(`${q.au}[1au] AND ${q.y}[dp] AND hasabstract`, 4)) hits.push({ ref, pmid });
    const got = new Map((await abstracts([...new Set(hits.map(h => h.pmid))].slice(0, 20), 1200)).map(x => [x.pmid, x]));
    return hits.filter(h => got.has(h.pmid)).map(h => ({ ref: h.ref, ...got.get(h.pmid) }));
  } catch (e) { console.error('pubmed cited', e.name, e.message); return []; }
}
