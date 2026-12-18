import React, { useRef, useState } from 'react';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from 'lucide-react';
import { Button } from './UIComponents';

const PaginationControls = ({ currentPage, setCurrentPage, totalPages }) => {
  const [draft, setDraft] = useState(null);
  const cancelRef = useRef(false);
  if (totalPages <= 1) return null;

  const go = (p) => setCurrentPage(Math.max(1, Math.min(totalPages, Math.round(p) || 1)));
  const commitDraft = () => {
    // Escape leaves the box without jumping to the typed page
    if (cancelRef.current) { cancelRef.current = false; setDraft(null); return; }
    if (draft !== null && draft !== '') go(Number(draft) || 1);
    setDraft(null);
  };

  return (
    <nav className="flex items-center justify-center gap-1 sm:gap-1.5 py-2 sm:py-2.5 px-2 sm:px-4 bg-white/90 dark:bg-gray-900/90 backdrop-blur border-t border-gray-200 dark:border-gray-800 shrink-0" aria-label="Pages">
      <Button variant="ghost" size="icon" onClick={() => go(1)} disabled={currentPage === 1} title="First page"><ChevronsLeft size={16} /></Button>
      <Button variant="secondary" size="sm" onClick={() => go(currentPage - 1)} disabled={currentPage === 1} title="Previous page"><ChevronLeft size={15} /><span className="hidden sm:inline">Prev</span></Button>
      <div className="flex items-center gap-1.5 px-1 sm:px-2 text-sm whitespace-nowrap text-gray-600 dark:text-gray-300">
        <span className="hidden sm:inline">Page</span>
        <input
          type="number" min={1} max={totalPages}
          value={draft ?? currentPage}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => { if (e.key === 'Escape') cancelRef.current = true; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}
          className="w-14 text-center tabular-nums font-semibold text-brand-600 dark:text-brand-300 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md py-0.5"
          aria-label="Page number"
        />
        of <span className="tabular-nums">{totalPages}</span>
      </div>
      <Button variant="secondary" size="sm" onClick={() => go(currentPage + 1)} disabled={currentPage === totalPages} title="Next page"><span className="hidden sm:inline">Next</span><ChevronRight size={15} /></Button>
      <Button variant="ghost" size="icon" onClick={() => go(totalPages)} disabled={currentPage === totalPages} title="Last page"><ChevronsRight size={16} /></Button>
    </nav>
  );
};

export default PaginationControls;
