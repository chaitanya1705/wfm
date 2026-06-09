import React from 'react';

interface WorkForgeMarkProps {
  /** 'dark' = on dark sidebar/panel background, 'light' = on white/light background */
  theme?: 'dark' | 'light';
  /** Base font size in px for "WORK" line; "FORGE" matches automatically */
  size?: number;
}

/**
 * Inline wordmark — "Work" + "Forge" on a single line in Playfair Display.
 * "Work" is white/dark and "Forge" is blue — editorial serif headline treatment.
 */
const WorkForgeMark: React.FC<WorkForgeMarkProps> = ({ theme = 'dark', size = 22 }) => {
  const isDark = theme === 'dark';
  return (
    <div
      className="leading-none select-none"
      style={{
        fontFamily: "'Playfair Display', Georgia, serif",
        fontSize: size,
        fontWeight: 800,
        letterSpacing: '-0.01em',
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ color: isDark ? '#ffffff' : '#1e293b' }}>Work</span>
      <span style={{ color: isDark ? '#60a5fa' : '#2563eb' }}>Forge</span>
    </div>
  );
};

export default WorkForgeMark;
