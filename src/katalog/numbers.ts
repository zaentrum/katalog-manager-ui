import { formatCount } from '@nalet/design-system';

// The one form of a count on a screen: the digits as the page's language
// writes them ("2,500" in English, "2.500" in German, "2’500" in Swiss
// German). The language is the page's own (the lang of the document), the
// one the design system's tables and filters write their counts in; a count
// of zero is "0". `lang` is for a test; a screen leaves it out.
export function fmtCount(n: number, lang?: string): string {
  return formatCount(n, lang);
}
