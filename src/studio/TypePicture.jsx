// A word in a type of design, as a small drawing that came with the app (data/typeCards).
import React from 'react';

/** `side`: Mongolian, whose word is turned upright; `middle`: in the middle of its room, not at its left. */
const TypePicture = ({ picture, side = false, middle = false, className }) => {
  const [x, y, w, h] = picture.box;
  return <svg viewBox={side ? `${-y - h - 6} ${x - 6} ${h + 12} ${w + 12}` : `${x - 4} ${Math.min(y, -78) - 4} ${w + 8} ${Math.max(y + h, 22) - Math.min(y, -78) + 8}`} className={className} preserveAspectRatio={middle ? 'xMidYMid meet' : 'xMinYMid meet'} aria-hidden="true"><path d={picture.d} fill="currentColor" transform={side ? 'rotate(90)' : undefined} /></svg>;
};
export default TypePicture;
