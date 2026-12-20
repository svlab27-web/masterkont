// Поиск научных исследований в PubMed (бесплатный сервис E-utilities Национальной медицинской библиотеки США).
// Берём обзоры, метаанализы и рандомизированные исследования за последние годы, у каждого номер, название, год и аннотацию.
// Сбой поиска не ломает текст: тогда исследований нет, и ИИ помечает факты «(проверить)».
const EU = () => process.env.PUBMED_URL || 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const strip = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export async function studies(query, n = 4) {
  if (!query) return [];
  try {
    const term = `(${query}) AND (meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR review[pt]) AND ${new Date().getFullYear() - 12}:3000[dp] AND hasabstract`;
    const s = await fetch(`${EU()}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&tool=masterkont&retmax=${n}&term=${encodeURIComponent(term)}`, { signal: AbortSignal.timeout(8000) });
    if (!s.ok) throw new Error(`esearch ${s.status}`);
    const ids = ((await s.json()).esearchresult?.idlist || []).filter(x => /^\d{1,9}$/.test(x)).slice(0, n);
    if (!ids.length) return [];
    const f = await fetch(`${EU()}/efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&tool=masterkont&id=${ids.join(',')}`, { signal: AbortSignal.timeout(8000) });
    if (!f.ok) throw new Error(`efetch ${f.status}`);
    const xml = await f.text();
    return xml.split(/<PubmedArticle[\s>]/).slice(1).map(a => ({
      pmid: /<PMID[^>]*>(\d+)<\/PMID>/.exec(a)?.[1] || '',
      title: strip(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/.exec(a)?.[1]).slice(0, 240),
      year: /<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/.exec(a)?.[1] || /<Year>(\d{4})<\/Year>/.exec(a)?.[1] || '',
      abstract: strip([...a.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map(m => m[1]).join(' ')).slice(0, 1400),
    })).filter(x => x.pmid && ids.includes(x.pmid) && x.title && x.abstract);
  } catch (e) { console.error('pubmed', e.name, e.message); return []; }
}
