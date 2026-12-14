const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function search(articles, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const inTitle = a => words.every(w => norm(a.title).includes(w));
  return articles
    .filter(a => { const all = norm(a.title + ' ' + a.text); return words.every(w => all.includes(w)); })
    .sort((a, b) => inTitle(b) - inTitle(a));
}
