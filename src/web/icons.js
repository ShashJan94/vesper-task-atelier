// Hand-drawn icon set + the Vesper rose window (all SVG, no external assets).
const P = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

export const icons = {
  dashboard: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'),
  board: P('<path d="M2 20h20M4 20V9l4-5 4 5v11M12 20V9l4-5 4 5v11"/><path d="M4 12h8M12 12h8"/>'),
  tasks: P('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 15h7M9 18h4"/>'),
  candle: P('<path d="M12 2c1.8 2.4 3.2 4 3.2 6.2a3.2 3.2 0 1 1-6.4 0C8.8 6 10.2 4.4 12 2z"/><path d="M9 11h6v10H9zM7 21h10"/>'),
  keys: P('<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8 2 2-2 2 2 2-2 2-2-2-4 4"/>'),
  letter: P('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/><circle cx="12" cy="13" r="1.6"/>'),
  eye: P('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  logout: P('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/>'),
  arrowUp: P('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  arrowDown: P('<path d="M12 5v14M19 12l-7 7-7-7"/>'),
  chevRight: P('<path d="M9 6l6 6-6 6"/>'),
  chevLeft: P('<path d="M15 6l-6 6 6 6"/>'),
  x: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: P('<path d="M4 12l5 5L20 6"/>'),
  link: P('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  copy: P('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  flag: P('<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>'),
  send: P('<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>'),
  user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  alert: P('<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17h.01"/>'),
  refresh: P('<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>'),
  spark: P('<path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/>'),
  sliders: P('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
};

let uid = 0;
export function rose(className = 'brand-mark') {
  const id = `rose${++uid}`;
  const petals = Array.from({ length: 12 }, (_, i) => {
    const tones = ['#b3153d', '#7d5cff', '#d9b45f', '#2fb3a0'];
    const c = tones[i % 4];
    return `<g transform="rotate(${i * 30} 50 50)"><path d="M50 7 C58 18 58 31 50 41 C42 31 42 18 50 7Z" fill="${c}" opacity="${i % 2 ? 0.55 : 0.8}"/></g>`;
  }).join('');
  const spokes = Array.from({ length: 12 }, (_, i) => `<line x1="50" y1="6" x2="50" y2="16" transform="rotate(${i * 30 + 15} 50 50)" stroke="#d9b45f" stroke-width="0.7" opacity="0.7"/>`).join('');
  return `<svg viewBox="0 0 100 100" class="${className}" aria-hidden="true">
    <defs><radialGradient id="${id}" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#3a2c55"/><stop offset="100%" stop-color="#0b0911"/></radialGradient></defs>
    <circle cx="50" cy="50" r="48" fill="url(#${id})" stroke="#d9b45f" stroke-width="0.9"/>
    <circle cx="50" cy="50" r="44" fill="none" stroke="#d9b45f" stroke-width="0.5" opacity="0.55"/>
    ${petals}${spokes}
    <circle cx="50" cy="50" r="17" fill="#0d0b14" stroke="#d9b45f" stroke-width="1"/>
    ${Array.from({ length: 6 }, (_, i) => `<g transform="rotate(${i * 60} 50 50)"><path d="M50 36 C54 41 54 46 50 50 C46 46 46 41 50 36Z" fill="#d9b45f" opacity="0.75"/></g>`).join('')}
    <circle cx="50" cy="50" r="5.5" fill="#b3153d" stroke="#f4dc97" stroke-width="0.9"/>
  </svg>`;
}

export function flame() {
  return `<svg viewBox="0 0 54 74" class="flame" aria-hidden="true">
    <defs><linearGradient id="flameG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffe08a"/><stop offset="45%" stop-color="#e8556c"/><stop offset="100%" stop-color="#7a0f2a"/></linearGradient></defs>
    <path d="M27 2 C34 17 46 25 44 45 C43 60 36 70 27 70 C18 70 11 60 10 45 C8 25 21 17 27 2Z" fill="url(#flameG)"/>
    <path d="M27 33 C31 41 36 46 35 55 C34 62 31 66 27 66 C23 66 20 62 19 55 C18 46 23 41 27 33Z" fill="#ffe9a8" opacity="0.9"/>
  </svg>`;
}
