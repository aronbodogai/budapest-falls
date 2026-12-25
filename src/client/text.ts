import { createContext, useContext } from 'react';
import type { Language } from '../engine/settings';
import { catalogFor, fill } from '../shared/i18n';

export const ownLanguage: Language = navigator.language.startsWith('hu') ? 'hu' : 'en';
/** The room's language once you are in one, before that the browser's. */
export const LanguageContext = createContext<Language>(ownLanguage);
export const useText = () => { const language = useContext(LanguageContext); return { language, ...catalogFor(language), fill }; };
