// That the projects of this device changed, and when: the automatic backup of the desktop app (src/desktop/autoBackup.js) goes by it.
const KEY = 'gsx-projects-changed';
export const noteChange = () => { try { if (typeof window !== 'undefined' && window.desktop) localStorage.setItem(KEY, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`); } catch { /* full: the next one is noted */ } };
export const lastChange = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
