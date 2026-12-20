export function NewsStoryImage({
  src,
  className,
}: {
  src: string | null;
  className: string;
}) {
  const imageClassName = src
    ? className
    : `${className} news-image-fallback`;

  if (!src) {
    return <span aria-hidden="true" className={imageClassName} />;
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img className={imageClassName} src={src} alt="" />;
}
