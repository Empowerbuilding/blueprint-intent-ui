// An in-memory stand-in for the supabase client, for the app's own tests. It keeps rows per table,
// answers the query-builder calls the server code makes (select / insert / update / upsert / delete with
// eq / neq / is / in / like / order / limit / single / maybeSingle), can be told to fail the next write
// to a table, and holds uploaded files for the storage calls. Nothing leaves the process.
let seq = 0

export function createFakeDb(seed = {}) {
  const tables = new Map(Object.entries(seed).map(([table, rows]) => [table, rows.map((row) => ({ ...row }))]))
  const state = {
    calls: [],
    /** `${table}:${op}` or `${table}` → a message, or { message, code } (the database's own code, such as 23505 for a unique constraint): the next such call fails and writes nothing */
    fail: {},
    files: new Map(),
    uploadError: null,
    /** the signed-in user the client reports */
    user: { id: 'u1', email: 'michael@example.test' },
    /** users the admin lookup knows, by id */
    users: {},
  }
  const clone = (value) => (value === undefined ? undefined : structuredClone(value))
  const rowsOf = (table) => {
    if (!tables.has(table)) tables.set(table, [])
    return tables.get(table)
  }
  const later = { gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b }
  const value = (row, col) => (row[col] === undefined ? null : row[col])
  const passes = (row, f) => {
    const v = value(row, f.col)
    switch (f.op) {
      case 'eq': return v === f.val
      case 'neq': return v !== f.val
      case 'is': return v === f.val
      case 'in': return Array.isArray(f.val) && f.val.includes(v)
      case 'like': return typeof v === 'string' && new RegExp('^' + f.val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*') + '$').test(v)
      default: return f.op in later && v != null ? later[f.op](v, f.val) : false
    }
  }
  const columns = (row, cols) => (cols && cols !== '*' ? Object.fromEntries(cols.split(',').map((c) => c.trim()).filter(Boolean).map((c) => [c, row[c]])) : row)
  const list = (payload) => (Array.isArray(payload) ? payload : [payload]).map((p) => ({ id: 'row-' + ++seq, ...clone(p) }))

  function from(name) {
    const q = {
      _filters: [],
      _op: 'select',
      _payload: null,
      _cols: null,
      _single: null,
      _order: [],
      _limit: null,
      _upsert: null,
      select(cols) { q._cols = typeof cols === 'string' ? cols : '*'; return q },
      insert(payload) { q._op = 'insert'; q._payload = payload; return q },
      upsert(payload, opts) { q._op = 'upsert'; q._payload = payload; q._upsert = opts || {}; return q },
      update(payload) { q._op = 'update'; q._payload = payload; return q },
      remove() { q._op = 'delete'; return q },
      delete() { q._op = 'delete'; return q },
      eq: (col, val) => add('eq', col, val),
      neq: (col, val) => add('neq', col, val),
      is: (col, val) => add('is', col, val),
      in: (col, vals) => add('in', col, vals),
      like: (col, val) => add('like', col, val),
      gt: (col, val) => add('gt', col, val),
      gte: (col, val) => add('gte', col, val),
      lt: (col, val) => add('lt', col, val),
      lte: (col, val) => add('lte', col, val),
      order(col, opts) { q._order.push([col, opts && opts.ascending === false ? -1 : 1]); return q },
      limit(n) { q._limit = n; return q },
      single() { q._single = 'single'; return q },
      maybeSingle() { q._single = 'maybe'; return q },
      then(ok, bad) { return q._run().then(ok, bad) },
      async _run() {
        state.calls.push({ table: name, op: q._op, filters: clone(q._filters), payload: clone(q._payload) })
        const failKey = Object.keys(state.fail).find((k) => k === name + ':' + q._op || k === name)
        if (failKey) {
          const failure = state.fail[failKey]
          delete state.fail[failKey]
          return { data: null, error: { message: typeof failure === 'string' ? failure : failure.message, code: typeof failure === 'string' ? 'XX000' : failure.code }, count: null }
        }
        const rows = rowsOf(name)
        const hit = (row) => q._filters.every((f) => passes(row, f))
        let out = []
        if (q._op === 'select') out = rows.filter(hit)
        else if (q._op === 'insert') { out = list(q._payload); rows.push(...out) }
        else if (q._op === 'update') { out = rows.filter(hit); for (const row of out) Object.assign(row, clone(q._payload)) }
        else if (q._op === 'upsert') {
          const key = String(q._upsert.onConflict || '').split(',').map((c) => c.trim()).filter(Boolean)
          for (const incoming of list(q._payload)) {
            const existing = key.length ? rows.find((row) => key.every((c) => row[c] === incoming[c])) : null
            if (existing) { if (!q._upsert.ignoreDuplicates) { Object.assign(existing, clone(incoming)); out.push(existing) } } else { rows.push(incoming); out.push(incoming) }
          }
        } else if (q._op === 'delete') { out = rows.filter(hit); for (const row of out) rows.splice(rows.indexOf(row), 1) }
        for (const [col, dir] of [...q._order].reverse()) out.sort((a, b) => (a[col] > b[col] ? dir : a[col] < b[col] ? -dir : 0))
        if (q._limit != null) out = out.slice(0, q._limit)
        // a write answers with rows only when it asked for them (.select after the write)
        if (q._op !== 'select' && !q._cols) out = null
        else if (out && q._cols && q._cols !== '*') out = out.map((row) => columns(row, q._cols))
        if (q._single === 'single') {
          if (!out || out.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } }
          out = out[0]
        }
        if (q._single === 'maybe') out = out && out[0] ? out[0] : null
        return { data: clone(out), error: null, count: null }
      },
    }
    const add = (op, col, val) => { q._filters.push({ op, col, val: clone(val) }); return q }
    return q
  }

  const client = {
    from,
    rpc: async () => ({ data: null, error: null }),
    auth: {
      getUser: async () => ({ data: { user: clone(state.user) }, error: null }),
      admin: {
        getUserById: async (id) => {
          const user = state.users[id] || (id === state.user?.id ? state.user : null)
          return user ? { data: { user: clone(user) }, error: null } : { data: { user: null }, error: { message: 'User not found' } }
        },
      },
    },
    storage: {
      from: () => ({
        upload: async (objectPath, body) => {
          state.calls.push({ table: 'storage', op: 'upload', path: objectPath })
          if (state.uploadError) { const message = state.uploadError; state.uploadError = null; return { data: null, error: { message } } }
          state.files.set(objectPath, Buffer.isBuffer(body) ? Buffer.from(body) : Buffer.from(await new Blob([body]).arrayBuffer()))
          return { data: { path: objectPath }, error: null }
        },
        download: async (objectPath) => {
          state.calls.push({ table: 'storage', op: 'download', path: objectPath })
          const bytes = state.files.get(objectPath)
          return bytes ? { data: new Blob([bytes]), error: null } : { data: null, error: { message: 'Object not found' } }
        },
        remove: async (paths) => {
          for (const p of [].concat(paths)) state.files.delete(p)
          return { data: null, error: null }
        },
      }),
    },
  }
  return { client, state, rows: rowsOf }
}
