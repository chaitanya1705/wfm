import React from 'react';
import { getInitials, getAvatarPalette } from '../utils/avatar';

interface AvatarProps {
  name: string;
  size?: number;   // px, default 28
  className?: string;
}

const Avatar: React.FC<AvatarProps> = ({ name, size = 28, className = '' }) => {
  const [bg, text] = getAvatarPalette(name);
  const initials = getInitials(name);
  return (
    <div
      className={`rounded-full flex items-center justify-center shrink-0 font-bold select-none ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
        color: text,
        fontSize: Math.max(9, Math.round(size * 0.36)),
        border: `1.5px solid ${text}22`,
      }}
      title={name}
    >
      {initials}
    </div>
  );
};

export default Avatar;
