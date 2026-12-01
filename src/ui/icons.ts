import { html, raw } from './html';

/** The flame. The one figure in the system permitted to give light. */
export const flame = (size = 24): ReturnType<typeof html> => html`
  <svg viewBox="0 0 100 160" width="${size}" height="${Math.round((size * 160) / 100)}" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="vw-flame-inner" cx="50%" cy="80%" r="65%">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95"></stop>
        <stop offset="28%" stop-color="#FBBA63" stop-opacity="0.9"></stop>
        <stop offset="70%" stop-color="#C8672A" stop-opacity="0.75"></stop>
        <stop offset="100%" stop-color="#7C2F2C" stop-opacity="0"></stop>
      </radialGradient>
    </defs>
    <path
      d="M 50 12 C 45 42, 28 78, 30 110 C 31 128, 40 142, 50 145 C 60 142, 69 128, 70 110 C 72 78, 55 42, 50 12 Z"
      fill="url(#vw-flame-inner)"
    ></path>
    <path d="M 50 146 Q 48 136, 51 126" fill="none" stroke="#1C221E" stroke-linecap="round" stroke-width="2.5"></path>
  </svg>
`;

export const candle = (): ReturnType<typeof html> => html`
  <div class="flame-stage" data-evidence="lit">
    <div class="glow"></div>
    <div class="fire" aria-hidden="true">${flame(64)}</div>
  </div>
  <div class="candle" aria-hidden="true">
    <div class="rim"></div>
    <div class="wax"></div>
    <div class="plate"></div>
  </div>
`;

export const wordmarkFlame = (): ReturnType<typeof html> => html`
  <svg viewBox="0 0 100 160" width="13" height="21" aria-hidden="true" focusable="false">
    <path
      d="M 50 12 C 45 42, 28 78, 30 110 C 31 128, 40 142, 50 145 C 60 142, 69 128, 70 110 C 72 78, 55 42, 50 12 Z"
      fill="#F2B25C"
    ></path>
  </svg>
`;

export const shield = (): ReturnType<typeof html> => raw(`
  <svg viewBox="0 0 16 18" width="12" height="14" aria-hidden="true" focusable="false" style="vertical-align:-2px">
    <path d="M8 1 L14 3.4 V8.4 C14 12.6 11.4 15.4 8 17 C4.6 15.4 2 12.6 2 8.4 V3.4 Z"
      fill="none" stroke="#A6ACA2" stroke-width="1.1" opacity="0.6"></path>
    <path d="M5.4 8.6 L7.2 10.4 L10.8 6.4" fill="none" stroke="#A6ACA2" stroke-width="1.1" opacity="0.6"></path>
  </svg>
`);
