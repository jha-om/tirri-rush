import { forwardRef } from 'react';

export const NimbuMirchi = forwardRef<HTMLDivElement>(function NimbuMirchi(_props, ref) {
  return (
    <div className="nimbu-anchor" aria-hidden="true">
      <div className="nimbu-pendulum" ref={ref}>
        <svg width="46" height="106" viewBox="0 0 46 106" fill="none">
          <line x1="23" y1="0" x2="23" y2="92" stroke="#1d1916" strokeWidth="2.4" />
          <polygon points="19,14 27,13 28,21 18,22" fill="#2c2926" stroke="#1d1916" strokeWidth="1.8" />
          <path
            d="M22 25 C11 32, 9 47, 17 55 C20 48, 22 39, 23 31 Z"
            fill="#278c3a"
            stroke="#1d1916"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M24 28 C35 35, 37 50, 29 58 C26 51, 24 42, 23 34 Z"
            fill="#2fa144"
            stroke="#1d1916"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <ellipse cx="23" cy="65" rx="11.5" ry="12.5" fill="#f4c430" stroke="#1d1916" strokeWidth="2.2" />
          <ellipse cx="19.5" cy="60.5" rx="3" ry="4.5" fill="#fff3b0" opacity="0.7" />
          <path
            d="M22 77 C14 83, 13 94, 19 101 C22 95, 23 87, 23 80 Z"
            fill="#237d34"
            stroke="#1d1916"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M24 78 C32 84, 33 95, 27 102 C24 96, 23 88, 23 81 Z"
            fill="#2fa144"
            stroke="#1d1916"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
});
