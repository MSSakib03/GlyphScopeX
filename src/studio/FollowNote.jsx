// Says, when a shared part is opened to be redrawn, which letters will follow it (C8): one passing line, once for each visit.
// It draws nothing itself.

import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';
import { PASSING } from './hints';
import { followText } from './followText';

const FollowNote = ({ project, current }) => {
  const t = useT();
  useEffect(() => { const says = followText(project, current); if (says) toast(t(says), { id: 'follow', duration: 5000, style: PASSING }); else toast.dismiss('follow'); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps -- (once when the glyph opens, not after each stroke)
  return null;
};

export default FollowNote;
