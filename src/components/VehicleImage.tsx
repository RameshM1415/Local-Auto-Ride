import React, { useEffect, useState } from 'react';
import type { VehicleType } from '../types/driver';
import { VehicleFallbackIllustration } from './AutoLogo';

interface VehicleImageProps {
  src?: string;
  alt: string;
  vehicleType: VehicleType;
  className?: string;
}

export const VehicleImage: React.FC<VehicleImageProps> = ({
  src,
  alt,
  vehicleType,
  className = '',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div className={`w-full h-full ${className}`}>
        <VehicleFallbackIllustration vehicleType={vehicleType} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};
