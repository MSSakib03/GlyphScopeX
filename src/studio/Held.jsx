// The page of the Studio, a step behind the row it was chosen in: the choice shows at once, and the new page is made ready
// in small pieces (React does that for what is not urgent) while the one before it stays and the window goes on answering.
import { memo } from 'react';

/** Its children when `live`; else what it showed before (nothing, when it is new). */
const Held = memo(({ live, children }) => (live ? children : null), (was, now) => !now.live);
Held.displayName = 'Held';
export default Held;
