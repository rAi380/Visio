import crypto from 'node:crypto';

const AVATAR_PALETTES = [
  ['#2563EB', '#1D4ED8'],
  ['#7C3AED', '#5B21B6'],
  ['#059669', '#047857'],
  ['#D97706', '#B45309'],
  ['#E11D48', '#BE123C'],
  ['#0891B2', '#0E7490'],
  ['#4F46E5', '#4338CA'],
  ['#0D9488', '#0F766E'],
];

function getInitials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function generateRandomAvatarUrl(name = '') {
  const index = crypto.randomInt(0, AVATAR_PALETTES.length);
  const [c1, c2] = AVATAR_PALETTES[index];
  const initials = getInitials(name).replace(/[^A-Z0-9]/g, '') || 'VM';
  const ringOpacity = (0.12 + crypto.randomInt(0, 10) * 0.01).toFixed(2);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="160" height="160" rx="80" fill="url(#g)"/><circle cx="80" cy="80" r="66" fill="none" stroke="#ffffff" stroke-opacity="${ringOpacity}" stroke-width="4"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,sans-serif" font-size="58" font-weight="700" letter-spacing="1">${initials}</text></svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
