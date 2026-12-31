/**
 * The uploaded logo. It sits on white in dark mode, since logos are usually
 * drawn for a light page.
 */
export function Logo({ src, alt, className }: { src: string; alt: string; className: string }) {
  return (
    // A small image from our own database; next/image would add nothing.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={`w-auto max-w-full dark:rounded dark:bg-white ${className}`} />
  )
}
