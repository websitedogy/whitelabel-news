import Image from "next/image";

export function NewsStoryImage({
  src,
  className,
  alt = "",
  priority = false,
}: {
  src: string | null;
  className: string;
  alt?: string;
  priority?: boolean;
}) {
  const imageClassName = src
    ? className
    : `${className} news-image-fallback`;

  if (!src) {
    return <span aria-hidden="true" className={imageClassName} />;
  }

  let cloudflareImage = false;
  try {
    cloudflareImage = new URL(src).hostname === "imagedelivery.net";
  } catch {
    cloudflareImage = false;
  }
  if (cloudflareImage) {
    return (
      <Image
        className={imageClassName}
        src={src}
        alt={alt}
        width={1200}
        height={675}
        sizes="(max-width: 768px) 100vw, 720px"
        priority={priority}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={imageClassName} src={src} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} />
  );
}
