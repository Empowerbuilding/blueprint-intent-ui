// The canvas engine is another process. A test says what its room-lock call should answer
// (globalThis.__codieEngineLock) and what its state call should answer (globalThis.__codieEngineState);
// calls are recorded in globalThis.__codieEngineCalls and globalThis.__codieEngineStateCalls.
export async function engineRoomLock(...args) {
  ;(globalThis.__codieEngineCalls || (globalThis.__codieEngineCalls = [])).push(args)
  const reply = globalThis.__codieEngineLock
  if (typeof reply === 'function') return reply(...args)
  return { ok: true, data: { id: args[0], status: args[1], locked: args[1] === 'frozen' } }
}

export async function engineState(...args) {
  ;(globalThis.__codieEngineStateCalls || (globalThis.__codieEngineStateCalls = [])).push(args)
  const reply = globalThis.__codieEngineState || globalThis.__revEngineState
  if (typeof reply === 'function') return reply(...args)
  return { ok: false, status: 504, code: 'engine_unavailable', error: 'engine unreachable' }
}

export async function engineSiteEditorGet(...args) {
  ;(globalThis.__codieEngineSiteGetCalls || (globalThis.__codieEngineSiteGetCalls = [])).push(args)
  const reply = globalThis.__codieEngineSiteGet
  if (typeof reply === 'function') return reply(...args)
  return { ok: false, status: 504, code: 'engine_unavailable', error: 'engine unreachable' }
}

export async function engineSiteEditorSave(...args) {
  ;(globalThis.__codieEngineSiteSaveCalls || (globalThis.__codieEngineSiteSaveCalls = [])).push(args)
  const reply = globalThis.__codieEngineSiteSave
  if (typeof reply === 'function') return reply(...args)
  return { ok: false, status: 504, code: 'engine_unavailable', error: 'engine unreachable' }
}
