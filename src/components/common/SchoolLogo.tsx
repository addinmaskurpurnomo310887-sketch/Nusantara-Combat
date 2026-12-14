import React, { useState } from 'react';

export const OFFICIAL_SCHOOL_LOGO_SRC =
  '/assets/aistudio/file_00000000c0cc8207a11d937b7783e3b5_7cd947d0.png';

interface SchoolLogoProps {
  version: number;
  className?: string;
}

export const SchoolLogo: React.FC<SchoolLogoProps> = ({ version, className = 'h-16 w-16' }) => {
  const [customFailed, setCustomFailed] = useState(false);

  const src =
    version > 1 && !customFailed
      ? `/api/school-logo?v=${version}`
      : OFFICIAL_SCHOOL_LOGO_SRC;

  return (
    <img
      src={src}
      alt="Logo Resmi SDN Paluhombo 02"
      onError={() => {
        if (version > 1 && !customFailed) {
          setCustomFailed(true);
        }
      }}
      className={`object-contain select-none ${className}`}
    />
  );
};
