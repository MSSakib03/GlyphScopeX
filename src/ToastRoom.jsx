// Keeps the messages off the buttons of a dialog or a wizard (toastPlace.js), and tells the other parts what messages stand (toasts.js).

import { useLayoutEffect } from 'react';
import { useToasterStore } from 'react-hot-toast';
import { roomNow } from './toastPlace';
import { standing } from './toasts';

const ToastRoom = () => {
  const { toasts } = useToasterStore(); const on = toasts.filter(x => x.visible).map(x => x.id).join('|');
  useLayoutEffect(() => { standing.set(toasts); });
  useLayoutEffect(() => {
    const root = document.documentElement; if (!on) { root.style.removeProperty('--toast-over'); return undefined; }
    const place = () => { const px = roomNow(document.querySelector('.app-toasts [role="status"]')?.parentElement); if (px) root.style.setProperty('--toast-over', `${px}px`); else root.style.removeProperty('--toast-over'); };
    place(); const timer = setInterval(place, 400); return () => clearInterval(timer); // (a dialog may open or change while it stands)
  }, [on]);
  return null;
};

export default ToastRoom;
