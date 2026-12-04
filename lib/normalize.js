// Makes Urdu/Arabic text comparable: strips zero-width marks and
// harakat, unifies yeh/kaf variants, collapses whitespace.
export function norm(s) {
  return String(s ?? '')
    .replace(/[​-‏‪-‮ً-ٰٟ]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}
