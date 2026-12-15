// The real storage helpers, with the one that signs a link replaced: no network is reached.
export * from '../../../src/lib/storage.ts'
export async function signedUrl() {
  return 'https://signed.test/outline.png'
}
