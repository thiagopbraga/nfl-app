import { Newspaper } from "lucide-react";
import { useState } from "react";

interface NewsThumbnailProps {
  src: string | null;
  alt: string;
  className: string;
}

export function NewsThumbnail({ src, alt, className }: NewsThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className={`flex items-center justify-center bg-slate-800/70 ${className}`}>
        <Newspaper className="h-8 w-8 text-slate-600" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
