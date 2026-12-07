import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { openFluxImageBatchStore } from './flux-image-batch-store.mjs'

const moduleUrl = new URL('./flux-image-batch-store.mjs', import.meta.url).href
const receipt = { endpoint: 'fal-ai/flux-3.1', requestId: 'provider-request-1' }
const artifact = { id: 'attempt-artifact', path: '/artifacts/attempt-artifact.png' }
const rows = (count) => Array.from({ length: count }, (_, index) => ({ sourceRow: index + 2, input: { prompt: `Image ${index + 1}`, seed: index } }))

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'flux-image-batch-store-'))
  const path = join(directory, 'batch.sqlite')
  let store = openFluxImageBatchStore(path)
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  return {
    path,
    get store() { return store },
    reopen() {
      store.close()
      store = openFluxImageBatchStore(path)
      return store
    },
  }
}

function exitAt(path, operation) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { openFluxImageBatchStore } from ${JSON.stringify(moduleUrl)};
    const store = openFluxImageBatchStore(${JSON.stringify(path)});
    ${operation}
    process.exit(0);
  `], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
}

test('batch inputs and ordering persist and identical request IDs reuse the batch', (t) => {
  const state = fixture(t)
  const inputRows = [{ sourceRow: 9, input: { prompt: 'Repeated', settings: { seed: 1, size: 'square' } } }, { sourceRow: 2, input: { prompt: 'Repeated' } }]
  const batch = state.store.createBatch({ requestId: 'confirm-1', rows: inputRows })
  inputRows[0].input.prompt = 'Changed after confirmation'
  const reopened = state.reopen()
  const repeated = reopened.createBatch({ requestId: 'confirm-1', rows: [{ sourceRow: 9, input: { settings: { size: 'square', seed: 1 }, prompt: 'Repeated' } }, { sourceRow: 2, input: { prompt: 'Repeated' } }] })
  assert.equal(repeated.id, batch.id)
  assert.deepEqual(repeated.rows.map((row) => row.id), batch.rows.map((row) => row.id))
  assert.deepEqual(repeated.rows.map((row) => row.sourceRow), [9, 2])
  assert.equal(repeated.rows[0].input.prompt, 'Repeated')
  assert.throws(() => reopened.createBatch({ requestId: 'confirm-1', rows: rows(2) }), { code: 'FLUX_IMAGE_BATCH_REQUEST_CONFLICT' })
  assert.equal(reopened.getBatch(batch.id).total, 2)
})

test('batch creation rolls back every row when one insert fails', (t) => {
  const state = fixture(t)
  const database = new DatabaseSync(state.path)
  database.exec("CREATE TRIGGER fail_row BEFORE INSERT ON flux_image_batch_rows WHEN NEW.source_row = 3 BEGIN SELECT RAISE(ABORT, 'injected disk transaction failure'); END")
  assert.throws(() => state.store.createBatch({ requestId: 'atomic', rows: rows(3) }), /injected disk transaction failure/)
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM flux_image_batches').get().count, 0)
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM flux_image_batch_rows').get().count, 0)
  database.exec('DROP TRIGGER fail_row')
  database.close()
  assert.equal(state.store.createBatch({ requestId: 'atomic', rows: rows(3) }).total, 3)
})

test('a shutdown before claiming preserves queued rows for dispatch', (t) => {
  const state = fixture(t)
  exitAt(state.path, "store.createBatch({ requestId: 'before-claim', rows: [{ sourceRow: 2, input: { prompt: 'Queued' } }] });")
  const recovery = state.reopen().recoverInterrupted()
  assert.deepEqual(recovery, { needsReview: [], submitted: [] })
  const claimed = state.store.claimNext()
  assert.equal(claimed.status, 'submitting')
  assert.ok(claimed.attemptId)
  assert.equal(claimed.receipt, null)
  assert.equal(state.store.claimNext(), null)
})

for (const crashWindow of ['before provider submit', 'after provider acceptance before receipt commit']) {
  test(`a shutdown ${crashWindow} leaves an attempt requiring review`, (t) => {
    const state = fixture(t)
    const batch = state.store.createBatch({ requestId: crashWindow, rows: rows(1) })
    exitAt(state.path, `const claimed = store.claimNext(); ${crashWindow.startsWith('after') ? `const providerReceipt = ${JSON.stringify(receipt)};` : ''}`)
    const recovered = state.reopen().recoverInterrupted()
    assert.equal(recovered.needsReview.length, 1)
    const interrupted = recovered.needsReview[0]
    assert.equal(interrupted.id, batch.rows[0].id)
    assert.equal(interrupted.status, 'needs_review')
    assert.ok(interrupted.attemptId)
    assert.equal(interrupted.receipt, null)
    assert.equal(state.store.claimNext(), null)
    assert.deepEqual(state.store.recoverInterrupted(), { needsReview: [], submitted: [] })
    assert.equal(state.store.getBatch(batch.id).counts.needs_review, 1)
  })
}

test('a shutdown after receipt commit preserves the original request for recovery', (t) => {
  const state = fixture(t)
  const batch = state.store.createBatch({ requestId: 'receipt-committed', rows: rows(1) })
  exitAt(state.path, `const claimed = store.claimNext(); store.recordReceipt(claimed.id, claimed.attemptId, ${JSON.stringify(receipt)});`)
  const recovered = state.reopen().recoverInterrupted()
  assert.deepEqual(recovered.needsReview, [])
  assert.equal(recovered.submitted.length, 1)
  assert.deepEqual(recovered.submitted[0].receipt, receipt)
  assert.equal(recovered.submitted[0].id, batch.rows[0].id)
  assert.equal(state.store.claimNext(), null)
  assert.deepEqual(state.store.recoverInterrupted().submitted, recovered.submitted)
})

test('finished artifacts survive reopen and never become claims', (t) => {
  const state = fixture(t)
  const batch = state.store.createBatch({ requestId: 'finished', rows: rows(2) })
  const claimed = state.store.claimNext()
  state.store.recordReceipt(claimed.id, claimed.attemptId, receipt)
  const ready = state.store.markReady(claimed.id, claimed.attemptId, artifact)
  assert.equal(ready.status, 'ready')
  state.reopen().recoverInterrupted()
  assert.deepEqual(state.store.getBatchRow(batch.id, claimed.id).artifact, artifact)
  assert.equal(state.store.getBatch(batch.id).counts.ready, 1)
  assert.equal(state.store.claimNext().id, batch.rows[1].id)
  assert.equal(state.store.claimNext(), null)
})

test('transitions fence attempt IDs, row IDs and expected states', (t) => {
  const state = fixture(t)
  state.store.createBatch({ requestId: 'fenced', rows: rows(2) })
  const first = state.store.claimNext()
  const second = state.store.claimNext()
  const stale = { code: 'FLUX_IMAGE_BATCH_STATE_CONFLICT' }
  assert.throws(() => state.store.recordReceipt(first.id, second.attemptId, receipt), stale)
  assert.throws(() => state.store.recordReceipt('missing', first.attemptId, receipt), stale)
  assert.throws(() => state.store.markReady(first.id, first.attemptId, artifact), stale)
  state.store.recordReceipt(first.id, first.attemptId, receipt)
  assert.throws(() => state.store.recordReceipt(first.id, first.attemptId, receipt), stale)
  assert.throws(() => state.store.markNeedsReview(first.id, first.attemptId), stale)
  state.store.markReady(first.id, first.attemptId, artifact)
  assert.throws(() => state.store.markFailed(first.id, first.attemptId, 'late error'), stale)
  const detail = { code: 'submit_unknown', message: 'Check provider before retrying' }
  state.store.markNeedsReview(second.id, second.attemptId, detail)
  assert.throws(() => state.store.recordReceipt(second.id, second.attemptId, receipt), stale)
  assert.deepEqual(state.reopen().recoverInterrupted(), { needsReview: [], submitted: [] })
  assert.deepEqual(state.store.getBatchRow(second.batchId, second.id).error, detail)
})

test('definitive failures persist from submission and provider-result states', (t) => {
  const state = fixture(t)
  const batch = state.store.createBatch({ requestId: 'failures', rows: rows(2) })
  const first = state.store.claimNext()
  state.store.markFailed(first.id, first.attemptId, { code: 'rejected', message: 'Invalid provider input' })
  const second = state.store.claimNext()
  state.store.recordReceipt(second.id, second.attemptId, receipt)
  state.store.markFailed(second.id, second.attemptId, { code: 'expired', message: 'Provider result expired' })
  const stored = state.reopen().getBatch(batch.id)
  assert.equal(stored.counts.failed, 2)
  assert.deepEqual(stored.rows.map((row) => row.error.code), ['rejected', 'expired'])
  assert.deepEqual(stored.rows[1].receipt, receipt)
  assert.equal(state.store.claimNext(), null)
})

test('summaries count all rows while pages and targeted lookup stay scoped', (t) => {
  const state = fixture(t)
  const batch = state.store.createBatch({ requestId: 'paging', rows: rows(205) })
  const otherBatch = state.store.createBatch({ requestId: 'other', rows: rows(1) })
  assert.equal(batch.rows.length, 100)
  assert.equal(batch.total, 205)
  const claimed = state.store.claimNext()
  state.store.markFailed(claimed.id, claimed.attemptId, 'rejected')
  const page = state.store.getBatch(batch.id, { offset: 200, limit: 10 })
  assert.deepEqual(page.rows.map((row) => row.sourceRow), [202, 203, 204, 205, 206])
  assert.equal(page.counts.queued, 204)
  assert.equal(page.counts.failed, 1)
  assert.equal(page.total, 205)
  assert.equal(state.store.getBatchRow(otherBatch.id, claimed.id), null)
  assert.equal(state.store.getBatchRow(batch.id, 'missing'), null)
  assert.equal(state.store.getBatch('missing'), null)
  assert.deepEqual(state.store.getBatch(batch.id, { offset: 205 }).rows, [])
  assert.throws(() => state.store.getBatch(batch.id, { offset: -1 }), TypeError)
  assert.throws(() => state.store.getBatch(batch.id, { limit: 0 }), TypeError)
})

function claimInProcess(path) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', `
      import { openFluxImageBatchStore } from ${JSON.stringify(moduleUrl)};
      const store = openFluxImageBatchStore(${JSON.stringify(path)});
      const claimed = [];
      let row;
      while ((row = store.claimNext())) claimed.push(row.id);
      store.close();
      process.stdout.write(JSON.stringify(claimed));
    `])
    let output = ''
    let error = ''
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { error += chunk })
    child.on('error', reject)
    child.on('exit', (code) => code === 0 ? resolve(JSON.parse(output)) : reject(new Error(error)))
  })
}

test('concurrent store processes never claim the same row twice', async (t) => {
  const state = fixture(t)
  const batch = state.store.createBatch({ requestId: 'concurrent', rows: rows(60) })
  const claims = (await Promise.all([claimInProcess(state.path), claimInProcess(state.path)])).flat()
  assert.equal(claims.length, 60)
  assert.equal(new Set(claims).size, 60)
  assert.equal(state.store.getBatch(batch.id).counts.submitting, 60)
  assert.equal(state.store.claimNext(), null)
})
