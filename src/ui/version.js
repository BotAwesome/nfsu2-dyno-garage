import { createContext, useContext } from 'react';

/** Which game the player edits: 'original' (the PC game) or 'revived' (Underground 2 Revived, nfsu2.xyz). */
export const VersionContext = createContext('revived');
export const useRevived = () => useContext(VersionContext) === 'revived';
