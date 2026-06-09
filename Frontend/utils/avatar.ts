const PALETTES: [string, string][] = [
  ['#dbeafe', '#1e40af'], // blue
  ['#d1fae5', '#065f46'], // emerald
  ['#ede9fe', '#5b21b6'], // violet
  ['#fee2e2', '#991b1b'], // red
  ['#fef3c7', '#78350f'], // amber
  ['#e0f2fe', '#075985'], // sky
  ['#fce7f3', '#831843'], // pink
  ['#f3f4f6', '#374151'], // slate
];

export const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

export const getAvatarPalette = (name: string): [string, string] => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETTES[Math.abs(hash) % PALETTES.length];
};
