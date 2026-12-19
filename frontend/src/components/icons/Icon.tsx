import React from 'react';
import type { Spec } from './draw';

export interface IconProps extends Omit<React.SVGProps<SVGSVGElement>, 'ref'> {
  size?: number | string;
}

/**
 * Draws one icon from its spec. The lines stay 1px wide at every size (see .pc-icon in index.css)
 * and take the colour of the text around them.
 */
export const SpecIcon: React.FC<IconProps & { spec: Spec }> = ({
  spec,
  size = 24,
  strokeWidth = 1,
  className = '',
  ...rest
}) => (
  <svg
    viewBox="0 0 28 28"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`pc-icon shrink-0 ${className}`}
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    {spec.f && <path d={spec.f} fill="currentColor" fillOpacity={0.18} />}
    {spec.s && <path d={spec.s} />}
    {spec.d && <path d={spec.d} strokeDasharray="2 2" />}
    {spec.k && <path d={spec.k} fill="currentColor" stroke="none" />}
  </svg>
);
