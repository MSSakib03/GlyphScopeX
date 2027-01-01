// Where the Windows app is had, and from which version on it does what a browser can't. The hints that lead to it show once the app itself is at that
// version: raising "version" in package.json for the release brings them out, and nobody is sent to a release that can't do it yet.
import { version } from '../../package.json';
import { desktop, inElectron } from './desktop';

export const DESKTOP_SINCE = '2.1.0';
export const RELEASES = 'https://github.com/MSSakib03/GlyphScopeX/releases/latest';

/** Whether version `a` is `b` or a later one. */
export const isSince = (a, b) => { const [x, y] = [a, b].map(v => v.split('-')[0].split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return true; };
let shown = isSince(version, DESKTOP_SINCE);
/** Whether a hint that leads to the Windows app may stand on this page. */
export const showsHint = () => shown && !desktop() && !inElectron();
/** For tests: as if the release were out, or not. */
export const setReleased = (yes) => { shown = yes; };
