"use client";

import Image from "next/image";
import { useState } from "react";

export function BrandMark() {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <span className={`brandMonogram brandMark${loaded ? " brandMarkLoaded" : ""}`} aria-hidden="true">
      {!loaded && <span>A</span>}
      {!failed && (
        <Image
          className={loaded ? "brandMarkImage brandMarkImageLoaded" : "brandMarkImage"}
          src="/brand/aureum-mark-512.webp"
          alt=""
          fill
          sizes="36px"
          onLoad={() => setLoaded(true)}
          onError={() => { setFailed(true); setLoaded(false); }}
        />
      )}
    </span>
  );
}
