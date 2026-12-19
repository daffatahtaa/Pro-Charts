import React from 'react';
import { highlightParts } from '../../utils/matchText';

/** Text with the parts the search hit in bold. */
export const Highlight: React.FC<{ text: string; query: string }> = ({ text, query }) => (
  <>
    {highlightParts(text, query).map((p, i) =>
      p.hit ? (
        <b key={i} className="font-bold text-strong">
          {p.text}
        </b>
      ) : (
        <React.Fragment key={i}>{p.text}</React.Fragment>
      )
    )}
  </>
);
