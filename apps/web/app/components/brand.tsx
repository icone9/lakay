import type { SVGProps } from 'react';

export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" {...props}>
    <path d="M24 4.5 4.5 20.2c-.9.7-1.4 1.8-1.4 3V40a4 4 0 0 0 4 4h33.8a4 4 0 0 0 4-4V23.2c0-1.2-.5-2.3-1.4-3L24 4.5Z" fill="currentColor"/>
    <path d="M17 35.5c0-9 6-14.5 15-15 .4 9-5 15.4-13.2 15.3l-1.8-.3Z" fill="#F5F3EE"/>
    <path d="M18.8 35.8c2.6-4.6 5.9-7.8 9.6-10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
  </svg>;
}

export function Arrow({ diagonal = false, ...props }: SVGProps<SVGSVGElement> & { diagonal?: boolean }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {diagonal ? <path d="M5 19 19 5M5 5h14v14"/> : <path d="M4 12h16m-6-6 6 6-6 6"/>}
  </svg>;
}

export function Emoji({ name, className = '' }: { name: string; className?: string }) {
  return <img src={`/emoji/${name}.png`} alt="" width="160" height="160" className={`emoji ${className}`} loading="lazy" decoding="async"/>;
}
