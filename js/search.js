// sin tildes ni mayúsculas, carácter a carácter para que las posiciones coincidan con el texto original
export const norm = s => Array.from(s, c => c.normalize('NFD')[0].toLowerCase()).join('');

// una palabra vale desde su principio (nivel también encuentra niveles); un número, solo entero (5 no encuentra 15 ni 5,80)
const pattern = word => `(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/\d$/.test(word) ? '(?![0-9]|[.,][0-9])' : ''}`;
const wordsOf = query => norm(query.normalize('NFC')).split(/\s+/).filter(Boolean);

// trozos a resaltar: la frase tal cual si aparece en el texto; si no, cada palabra
export function marks(text, query) {
  const words = wordsOf(query), flat = norm(text);
  if (!words.length) return [];
  const find = re => [...flat.matchAll(re)].map(m => [m.index, m.index + m[0].length]);
  const exact = find(new RegExp(words.map(pattern).join('\\s+'), 'g'));
  return exact.length ? exact : find(new RegExp(words.map(pattern).join('|'), 'g'));
}

// exact: la frase seguida; loose: todas las palabras, pero sueltas
export function search(articles, query) {
  const words = wordsOf(query), exact = [], loose = [];
  if (!words.length) return { exact, loose };
  const phrase = new RegExp(words.map(pattern).join('\\s+')), each = words.map(w => new RegExp(pattern(w)));
  for (const a of articles) {
    const title = norm(a.title), all = `${title} ${norm(a.text)}`;
    if (phrase.test(all)) exact.push([a, phrase.test(title)]);
    else if (each.every(re => re.test(all))) loose.push([a, each.every(re => re.test(title))]);
  }
  const titleFirst = list => list.sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return { exact: titleFirst(exact), loose: titleFirst(loose) };
}
