import React from 'react';
import type { EconomicEventItem } from '../../types/chart';
import { eventTime, nearest } from '../../utils/symbolDetail';

export const NewsList: React.FC<{ events: EconomicEventItem[] }> = ({ events }) => {
  if (events.length === 0) return null;
  const now = Date.now();
  return (
    <ul aria-label="News" className="flex flex-col gap-[5px] text-[11.5px] text-soft">
      {nearest(events, now, 3).map((e) => (
        <li key={e.id} className="flex gap-2">
          <time className="font-mono-num text-muted shrink-0 w-[42px]">{eventTime(e.event_time_ms, now)}</time>
          {/^https?:\/\//.test(e.url) ? (
            <a href={e.url} target="_blank" rel="noopener noreferrer" className="truncate hover:text-fg" title={e.title}>
              {e.title}
            </a>
          ) : (
            <span className="truncate" title={e.title}>
              {e.title}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};
