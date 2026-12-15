// The picture of a 2D outline, for deciding whether a pushed drawing is the one a person already
// approved (work order of 14 December 2026). An approval carries over only to the same picture with the
// same elements; before this, a re-push with the same elements kept its approval whatever was drawn.

type StorageReader = {
  from: (bucket: string) => { download: (path: string) => PromiseLike<{ data: Blob | null; error: unknown }> }
}

/** the bytes of a stored picture; null when they cannot be read (nothing is then assumed to be the same) */
export async function pictureBytes(storage: StorageReader, bucket: string, path: string | null | undefined): Promise<Buffer | null> {
  if (!path) return null
  try {
    const { data, error } = await storage.from(bucket).download(path)
    if (error || !data) return null
    return Buffer.from(await data.arrayBuffer())
  } catch {
    return null
  }
}

/** the same picture: the same bytes. Two missing pictures are not "the same" — they are missing. */
export function samePicture(a: Buffer | null, b: Buffer | null): boolean {
  if (!a || !b) return false
  return a.length === b.length && a.equals(b)
}
