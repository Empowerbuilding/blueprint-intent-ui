// The canvas engine is another process. A test says what its room-lock call should answer
// (globalThis.__codieEngineLock); every call is recorded in globalThis.__codieEngineCalls.
export async function engineRoomLock(...args) {
  ;(globalThis.__codieEngineCalls || (globalThis.__codieEngineCalls = [])).push(args)
  const reply = globalThis.__codieEngineLock
  if (typeof reply === 'function') return reply(...args)
  return { ok: true, data: { id: args[0], status: args[1], locked: args[1] === 'frozen' } }
}
