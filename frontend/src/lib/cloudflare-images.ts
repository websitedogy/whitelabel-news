export function getCloudflareImageUrl(
  imageId: string,
  variant = "public",
): string {
  const accountHash = process.env.NEXT_PUBLIC_CLOUDFLARE_IMAGES_ACCOUNT_HASH;
  if (!accountHash) {
    return imageId;
  }

  return `https://imagedelivery.net/${accountHash}/${imageId}/${variant}`;
}
