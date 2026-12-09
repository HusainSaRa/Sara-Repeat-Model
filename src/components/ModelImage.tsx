import { useEffect, useState } from 'react';
import { Shirt } from 'lucide-react';

interface ModelImageProps {
  modelNumber: string;
  imageUrl?: string;
  className?: string;
  compact?: boolean;
}

export function ModelImage({ modelNumber, imageUrl, className = '', compact = false }: ModelImageProps) {
  const cleanModel = modelNumber.trim().toUpperCase();
  const primaryUrl = imageUrl || `https://pos.saraplaza.net/MODELIMAGES/${encodeURIComponent(cleanModel)}.JPG`;
  const lowerExtUrl = `https://pos.saraplaza.net/MODELIMAGES/${encodeURIComponent(cleanModel)}.jpg`;

  const [src, setSrc] = useState(primaryUrl);
  const [attempt, setAttempt] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setSrc(primaryUrl);
    setAttempt(0);
  }, [primaryUrl]);

  const handleError = () => {
    if (attempt === 0) {
      setAttempt(1);
      setSrc(lowerExtUrl);
    } else {
      setAttempt(2);
    }
  };

  if (attempt === 2 || !cleanModel) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-indigo-100 via-sky-100 to-teal-100 border border-indigo-200 text-indigo-900 select-none ${className}`}
      >
        <Shirt className={compact ? 'w-5 h-5 text-indigo-600' : 'w-12 h-12 text-indigo-600 mb-2'} />
        {!compact && (
          <>
            <span className="font-mono text-sm font-bold tracking-wide text-indigo-950">
              {cleanModel || 'MODEL'}
            </span>
            <span className="text-xs text-indigo-700 mt-1 px-3 text-center">
              Preview unavailable or offline
            </span>
          </>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Model ${cleanModel}`}
      referrerPolicy="no-referrer"
      onError={handleError}
      className={`object-contain bg-white ${className}`}
    />
  );
}
