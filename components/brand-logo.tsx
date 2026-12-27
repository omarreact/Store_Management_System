import { useId } from 'react';

/** PIN Store mark, drawn inline so it shows offline without a network request. Pass title="" when text beside it already names the app. */
export function BrandLogo({ size = 42, title = 'PIN Store' }: { size?: number; title?: string }) {
  const id = `pin-grad-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true })} className="brand-logo">
      <defs>
        <linearGradient id={id} x1="0.12" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#00E894" />
          <stop offset="0.48" stopColor="#00D5A3" />
          <stop offset="1" stopColor="#00B6B9" />
        </linearGradient>
      </defs>
      <path d="M64 8 112.5 36v56L64 120 15.5 92V36Z" fill={`url(#${id})`} stroke={`url(#${id})`} strokeWidth="10" strokeLinejoin="round" />
      <g fill="#fff">
        <path d="M42 37h44l9 17H33z" />
        <path d="M33 54h15.5a7.75 7.75 0 0 1-15.5 0zm15.5 0H64a7.75 7.75 0 0 1-15.5 0zM64 54h15.5a7.75 7.75 0 0 1-15.5 0zm15.5 0H95a7.75 7.75 0 0 1-15.5 0z" />
        <path fillRule="evenodd" d="M39 66h50v24a4 4 0 0 1-4 4H43a4 4 0 0 1-4-4zm18 8v20h14V74z" />
      </g>
    </svg>
  );
}
