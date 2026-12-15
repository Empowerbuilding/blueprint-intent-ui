// The canvas engine is another process: a test says what its room-lock call should answer.
export async function engineRoomLock(...args) {
  const reply = globalThis.__codieEngineLock
  if (typeof reply === 'function') return reply(...args)
  return { ok: true, data: { id: args[0], status: args[1], locked: args[1] === 'frozen' } }
}
