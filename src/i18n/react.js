import { createContext, useContext } from 'react';
import { createI18n } from './index.js';

export const I18nContext = createContext(createI18n('en', 'metric'));
export const useI18n = () => useContext(I18nContext);
