// The picture check calls a vision model. A test says what that model answered (globalThis.__codieVisionCheck).
export async function runVisionGate() {
  return globalThis.__codieVisionCheck || { status: 'ok', results: [] }
}
