import React from 'react';
import { Calendar, FileText, X } from 'lucide-react';
import { PATCH_NOTES } from '../data/patchNotes';

interface PatchNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PatchNotesModal: React.FC<PatchNotesModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#0f1420] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 flex flex-col max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-orange-500" />
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">패치노트 (Patch Notes)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                언제 어떤 기능과 모델, 무기가 업데이트되었는지 전체 내역을 확인할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
          {PATCH_NOTES.map((note, idx) => (
            <article
              key={note.version}
              className={`rounded-xl border p-4 ${
                idx === 0
                  ? 'bg-orange-50/70 border-orange-300 dark:bg-orange-500/10 dark:border-orange-500/40'
                  : 'bg-slate-50 border-slate-200 dark:bg-[#141a28] dark:border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-orange-500 text-white font-mono-tabular text-xs font-extrabold">
                    {note.version}
                  </span>
                  <h3 className="text-sm sm:text-base font-extrabold">{note.title}</h3>
                </div>
                <div className="flex items-center gap-1 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{note.date}</span>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2">
                {note.summary}
              </p>

              <ul className="mt-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                {note.highlights.map((line, lineIdx) => (
                  <li key={lineIdx} className="leading-relaxed">
                    {line}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
};
