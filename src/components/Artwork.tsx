import React, { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface ArtworkProps {
  src?: string;
  alt: string;
  className?: string;
  rounded?: string;
  aspect?: 'square' | 'video';
}

export const Artwork: React.FC<ArtworkProps> = ({
  src,
  alt,
  className = '',
  rounded = 'rounded-xl',
  aspect = 'square',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#201A14] via-[#15151A] to-[#0D0D10] ${rounded} ${
          aspect === 'video' ? 'aspect-video' : 'aspect-square'
        } ${className}`}
        aria-label={alt}
      >
        <Disc3 className="h-1/3 w-1/3 text-amber-500/50" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#18181D] ${rounded} ${
        aspect === 'video' ? 'aspect-video' : 'aspect-square'
      } ${className}`}
    />
  );
};
