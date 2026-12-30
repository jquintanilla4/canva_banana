import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const statuses = ['queued', 'submitting', 'submitted', 'needs_review', 'failed', 'ready', 'cancelled']
const rowsSchema = `
  CREATE TABLE IF NOT EXISTS flux_image_batch_rows (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL REFERENCES flux_image_batches(id),
    position INTEGER NOT NULL,
    source_row INTEGER NOT NULL,
    input TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN (${statuses.map(status => `'${status}'`).join(', ')})),
    attempt_id TEXT,
    receipt TEXT,
    artifact TEXT,
    error TEXT,
    UNIQUE(batch_id, position),
    CHECK(status IN ('queued', 'cancelled') OR attempt_id IS NOT NULL),
    CHECK(status NOT IN ('submitted', 'ready') OR receipt IS NOT NULL),
    CHECK(status != 'ready' OR artifact IS NOT NULL)
  );
`

const serialize = (value) => JSON.stringify(value, (_, item) => {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item
  return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
})

const conflict = (code, message) => Object.assign(new Error(message), { code })

const decodeRow = (row) => row ? {
  id: row.id,
  batchId: row.batch_id,
  sourceRow: row.source_row,
  input: JSON.parse(row.input),
  status: row.status,
  attemptId: row.attempt_id,
  receipt: row.receipt === null ? null : JSON.parse(row.receipt),
  artifact: row.artifact === null ? null : JSON.parse(row.artifact),
  error: row.error === null ? null : JSON.parse(row.error),
} : null

export function openFluxImageBatchStore(databasePath) {
  const database = new DatabaseSync(databasePath)
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS flux_image_batches (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE,
      input_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS flux_image_batch_cancellations (
      batch_id TEXT PRIMARY KEY REFERENCES flux_image_batches(id)
    );
    ${rowsSchema}
  `)

  const transact = (operation, mode = 'IMMEDIATE') => {
    database.exec(`BEGIN ${mode}`)
    try {
      const result = operation()
      database.exec('COMMIT')
      return result
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  transact(() => {
    const { sql } = database.prepare("SELECT sql FROM sqlite_master WHERE name = 'flux_image_batch_rows'").get()
    if (!sql.includes("'cancelled'")) {
      database.exec(`
        ALTER TABLE flux_image_batch_rows RENAME TO previous_flux_image_batch_rows;
        ${rowsSchema}
        INSERT INTO flux_image_batch_rows SELECT * FROM previous_flux_image_batch_rows;
        DROP TABLE previous_flux_image_batch_rows;
      `)
    }
    database.exec('CREATE INDEX IF NOT EXISTS flux_image_batch_rows_status ON flux_image_batch_rows(status)')
  })

  const isCancelled = (batchId) => Boolean(database.prepare('SELECT 1 FROM flux_image_batch_cancellations WHERE batch_id = ?').get(batchId))
  const readRow = (id) => decodeRow(database.prepare('SELECT * FROM flux_image_batch_rows WHERE id = ?').get(id))

  const summarizeBatch = (batch) => {
    const counts = Object.fromEntries(statuses.map((status) => [status, 0]))
    for (const entry of database.prepare('SELECT status, COUNT(*) AS count FROM flux_image_batch_rows WHERE batch_id = ? GROUP BY status').all(batch.id)) {
      counts[entry.status] = entry.count
    }
    return {
      id: batch.id,
      requestId: batch.request_id,
      createdAt: batch.created_at,
      updatedAt: batch.updated_at,
      cancelRequested: isCancelled(batch.id),
      total: Object.values(counts).reduce((total, count) => total + count, 0),
      counts,
    }
  }

  const getBatch = (id, { offset = 0, limit = 100 } = {}) => {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) {
      throw new TypeError('Batch offset must be nonnegative and limit must be positive safe integers')
    }
    return transact(() => {
      const batch = database.prepare('SELECT * FROM flux_image_batches WHERE id = ?').get(id)
      if (!batch) return null
      return {
        ...summarizeBatch(batch),
        offset,
        limit,
        rows: database.prepare('SELECT * FROM flux_image_batch_rows WHERE batch_id = ? ORDER BY position LIMIT ? OFFSET ?').all(id, limit, offset).map(decodeRow),
      }
    }, 'DEFERRED')
  }

  const createBatch = ({ requestId, rows }) => {
    if (typeof requestId !== 'string' || !requestId.trim() || !Array.isArray(rows) || !rows.length) {
      throw new TypeError('A batch requires a request ID and at least one row')
    }
    if (rows.some((row) => !Number.isSafeInteger(row.sourceRow) || row.sourceRow < 1 || serialize(row.input) === undefined)) {
      throw new TypeError('Batch rows require a positive source row and serializable input')
    }
    const hash = createHash('sha256').update('[')
    rows.forEach(({ sourceRow, input }, index) => {
      if (index) hash.update(',')
      hash.update(serialize({ sourceRow, input }))
    })
    const inputHash = hash.update(']').digest('hex')
    const id = transact(() => {
      const previous = database.prepare('SELECT id, input_hash FROM flux_image_batches WHERE request_id = ?').get(requestId)
      if (previous) {
        if (previous.input_hash !== inputHash) {
          throw conflict('FLUX_IMAGE_BATCH_REQUEST_CONFLICT', 'This request ID already identifies different batch inputs')
        }
        return previous.id
      }
      const batchId = randomUUID()
      const now = Date.now()
      database.prepare('INSERT INTO flux_image_batches (id, request_id, input_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(batchId, requestId, inputHash, now, now)
      const insertRow = database.prepare("INSERT INTO flux_image_batch_rows (id, batch_id, position, source_row, input, status) VALUES (?, ?, ?, ?, ?, 'queued')")
      rows.forEach(({ sourceRow, input }, position) => insertRow.run(randomUUID(), batchId, position, sourceRow, serialize(input)))
      return batchId
    })
    return getBatch(id)
  }

  const touchBatch = (batchId) => database.prepare('UPDATE flux_image_batches SET updated_at = ? WHERE id = ?').run(Date.now(), batchId)

  const claimNext = () => transact(() => {
    const row = database.prepare(`
      SELECT r.* FROM flux_image_batch_rows r
      JOIN flux_image_batches b ON b.id = r.batch_id
      WHERE r.status = 'queued' ORDER BY b.rowid, r.position LIMIT 1
    `).get()
    if (!row) return null
    database.prepare("UPDATE flux_image_batch_rows SET status = 'submitting', attempt_id = ? WHERE id = ? AND status = 'queued'").run(randomUUID(), row.id)
    touchBatch(row.batch_id)
    return readRow(row.id)
  })

  const transition = (id, attemptId, expectedStatuses, status, field, value) => transact(() => {
    const placeholders = expectedStatuses.map(() => '?').join(', ')
    const assignment = field ? `, ${field} = ?` : ''
    const parameters = field ? [status, serialize(value)] : [status]
    const result = database.prepare(`UPDATE flux_image_batch_rows SET status = ?${assignment} WHERE id = ? AND attempt_id = ? AND status IN (${placeholders})`).run(...parameters, id, attemptId, ...expectedStatuses)
    if (result.changes !== 1) {
      throw conflict('FLUX_IMAGE_BATCH_STATE_CONFLICT', 'The row attempt or state has changed')
    }
    const row = readRow(id)
    touchBatch(row.batchId)
    return row
  })

  const recordReceipt = (id, attemptId, receipt) => {
    if (receipt === null || serialize(receipt) === undefined) throw new TypeError('A submitted row requires a receipt')
    return transition(id, attemptId, ['submitting'], 'submitted', 'receipt', receipt)
  }

  const markReady = (id, attemptId, artifact) => {
    if (artifact === null || serialize(artifact) === undefined) throw new TypeError('A ready row requires an artifact')
    return transition(id, attemptId, ['submitted'], 'ready', 'artifact', artifact)
  }

  const cancelBatch = (batchId) => transact(() => {
    if (!database.prepare('SELECT 1 FROM flux_image_batches WHERE id = ?').get(batchId)) return false
    database.prepare('INSERT OR IGNORE INTO flux_image_batch_cancellations (batch_id) VALUES (?)').run(batchId)
    database.prepare("UPDATE flux_image_batch_rows SET status = 'cancelled' WHERE batch_id = ? AND status = 'queued'").run(batchId)
    touchBatch(batchId)
    return true
  })

  const retryRow = ({ batchId, rowId, expectedAttemptId, acceptUnconfirmed }) => transact(() => {
    if (isCancelled(batchId)) throw conflict('FLUX_IMAGE_BATCH_STATE_CONFLICT', 'This batch was cancelled')
    const retryable = acceptUnconfirmed ? ['failed', 'needs_review'] : ['failed']
    const result = database.prepare(`
      UPDATE flux_image_batch_rows SET status = 'queued', attempt_id = NULL, receipt = NULL, artifact = NULL, error = NULL
      WHERE batch_id = ? AND id = ? AND attempt_id = ? AND status IN (${retryable.map(() => '?').join(', ')})
    `).run(batchId, rowId, expectedAttemptId, ...retryable)
    if (result.changes !== 1) throw conflict('FLUX_IMAGE_BATCH_STATE_CONFLICT', 'The row attempt or state has changed')
    touchBatch(batchId)
  })

  const recoverInterrupted = () => transact(() => {
    const interrupted = database.prepare("SELECT * FROM flux_image_batch_rows WHERE status = 'submitting' ORDER BY rowid").all()
    database.prepare("UPDATE flux_image_batch_rows SET status = 'needs_review', error = ? WHERE status = 'submitting'")
      .run(serialize('Fal submission was interrupted before a receipt was saved.'))
    for (const batchId of new Set(interrupted.map((row) => row.batch_id))) touchBatch(batchId)
    return {
      needsReview: interrupted.map((row) => readRow(row.id)),
      submitted: database.prepare("SELECT * FROM flux_image_batch_rows WHERE status = 'submitted' ORDER BY rowid").all().map(decodeRow),
    }
  })

  return {
    close: () => database.close(),
    createBatch,
    listBatches: ({ offset, limit }) => transact(() => database.prepare(
      'SELECT * FROM flux_image_batches ORDER BY rowid DESC LIMIT ? OFFSET ?',
    ).all(limit, offset).map(summarizeBatch), 'DEFERRED'),
    getBatch,
    getBatchRow: (batchId, rowId) => decodeRow(database.prepare('SELECT * FROM flux_image_batch_rows WHERE id = ? AND batch_id = ?').get(rowId, batchId)),
    getSourceRow: (batchId, sourceRow) => decodeRow(database.prepare('SELECT * FROM flux_image_batch_rows WHERE batch_id = ? AND source_row = ?').get(batchId, sourceRow)),
    claimNext,
    recordReceipt,
    markNeedsReview: (id, attemptId, detail = null) => transition(id, attemptId, ['submitting'], 'needs_review', 'error', detail),
    markFailed: (id, attemptId, detail) => transition(id, attemptId, ['submitting', 'submitted'], 'failed', 'error', detail),
    markReady,
    markCancelled: (id, attemptId) => transition(id, attemptId, ['submitting', 'submitted'], 'cancelled'),
    isCancelled,
    cancelBatch,
    retryRow,
    recoverInterrupted,
  }
}
