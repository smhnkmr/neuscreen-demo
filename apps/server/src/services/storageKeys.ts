// Every object a recording owns is stored under a key derived from its slug.
// Keys are never accepted from the client: a slug is bound to its owner, so a
// key derived from it can only ever name that owner's objects.

export function videoKey(slug: string): string {
  return `${slug}.webm`;
}

export function thumbnailKey(slug: string): string {
  return `${slug}-thumb.jpg`;
}

export function contextKey(slug: string): string {
  return `${slug}-context.json`;
}
