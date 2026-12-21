// The saved canvas state of a project (intent_project_matrices) is another table read with the service key.
// A test says what is saved: globalThis.__codieMatrix = { '<project id>': <canvas state> }. Nothing saved = null,
// as the real hydrateMatrix answers when there is no snapshot. snapshotMatrix records its calls and saves nothing.
export async function snapshotMatrix(projectId) {
  ;(globalThis.__codieMatrixSnapshots || (globalThis.__codieMatrixSnapshots = [])).push(projectId)
  return true
}
export async function hydrateMatrix(projectId) {
  ;(globalThis.__codieMatrixReads || (globalThis.__codieMatrixReads = [])).push(projectId)
  if (typeof globalThis.__codieMatrixFn === 'function') return globalThis.__codieMatrixFn(projectId)
  const saved = globalThis.__codieMatrix && globalThis.__codieMatrix[projectId]
  return saved && typeof saved === 'object' ? JSON.parse(JSON.stringify(saved)) : null
}
