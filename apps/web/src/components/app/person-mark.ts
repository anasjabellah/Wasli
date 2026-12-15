const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN = /[A-Za-z\u00C0-\u024F]/;

function script(char: string): 'ar' | 'lat' | 'other' {
  if (ARABIC.test(char)) return 'ar';
  if (LATIN.test(char)) return 'lat';
  return 'other';
}

function firstLetter(token: string): string {
  const chars = Array.from(token.trim());
  const body = chars[0] === 'ا' && chars[1] === 'ل' && chars.length > 2 ? chars.slice(2) : chars;
  return body.find((char) => script(char) !== 'other') ?? '';
}

export function readableInitials(firstName: string, lastName: string): string {
  const firstToken = firstName.trim().split(/\s+/).find(Boolean) ?? '';
  const lastToken = lastName.trim().split(/\s+/).filter(Boolean).at(-1) ?? '';
  const first = firstLetter(firstToken);
  const last = firstLetter(lastToken);
  if (!first && !last) return '';
  if (!first || !last || script(first) !== script(last)) return (first || last).toLocaleUpperCase();
  return `${first}${last}`.toLocaleUpperCase();
}

export function readableNameInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const last = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
  return readableInitials(parts[0] ?? '', last);
}
