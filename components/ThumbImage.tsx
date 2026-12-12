"use client";

import Image, { type ImageProps } from "next/image";
import { useMemo, useState } from "react";
import { thumbHashToDataURL } from "thumbhash";
import { decodeThumbhash } from "@/lib/thumbhash";
import styles from "./ThumbImage.module.scss";

type Props = ImageProps & { src: string; thumbhash?: string | null };

export default function ThumbImage(props: Props) {
  return <ImageLayers key={props.src} {...props} />;
}

function ImageLayers({ thumbhash, style, className, onLoad, ...props }: Props) {
  const [ready, setReady] = useState(false);
  const placeholder = useMemo(() => {
    const bytes = decodeThumbhash(thumbhash);
    return bytes ? thumbHashToDataURL(bytes) : null;
  }, [thumbhash]);

  return (
    <span
      className={`${props.fill ? styles.fill : styles.frame} ${className ?? ""}`}
      data-ready={ready}
    >
      {placeholder && (
        <span
          aria-hidden="true"
          className={styles.preview}
          style={{
            backgroundImage: `url("${placeholder}")`,
            backgroundSize: style?.objectFit ?? "cover",
          }}
        />
      )}
      <Image
        {...props}
        className={styles.original}
        style={{ objectFit: "cover", ...style }}
        onLoad={(event) => {
          // Next Image calls onLoad after decode(), including for cached images.
          if (event.currentTarget.naturalWidth) setReady(true);
          onLoad?.(event);
        }}
      />
    </span>
  );
}
