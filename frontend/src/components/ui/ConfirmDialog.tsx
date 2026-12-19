import React from 'react';
import { useChartStore } from '../../store/useChartStore';
import { Dialog } from './Dialog';

const CONFIRM_TONE = {
  buy: 'bg-up text-white hover:opacity-90',
  sell: 'bg-down text-white hover:opacity-90',
  neutral: 'bg-accent text-white hover:opacity-90',
} as const;

/** The one confirmation dialog of the app: orders and line moves ask through `askConfirm`. */
export const ConfirmDialog: React.FC = () => {
  const req = useChartStore((s) => s.confirmRequest);
  const answerConfirm = useChartStore((s) => s.answerConfirm);
  if (!req) return null;

  return (
    <Dialog onClose={() => answerConfirm(false)} label={req.title}>
      <div className="w-[340px] max-w-[calc(100vw-2rem)] bg-surface border border-line rounded-lg shadow-tv p-4 flex flex-col gap-3">
        <h2 className="text-[14px] font-semibold text-fg">{req.title}</h2>
        <p className="text-[12.5px] text-muted whitespace-pre-line">{req.message}</p>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => answerConfirm(false)}
            className="px-3 py-1.5 rounded text-[12.5px] text-fg hover:bg-line"
          >
            Cancel
          </button>
          <button
            type="button"
            data-autofocus
            onClick={() => answerConfirm(true)}
            className={`px-3 py-1.5 rounded text-[12.5px] font-semibold ${CONFIRM_TONE[req.tone]}`}
          >
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
};
