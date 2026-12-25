import type { Language } from '../../engine/settings';
import en from './en.json';
import hu from './hu.json';

export type Catalog = typeof en;
const catalogs: Record<Language, Catalog> = { en, hu };
export const catalogFor = (language: Language): Catalog => catalogs[language];
export const fill = (text: string, params: Record<string, string | number> = {}) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => key in params ? String(params[key]) : whole);
