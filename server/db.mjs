import pg from 'pg'
import { createHash, timingSafeEqual } from 'node:crypto'
import { legacyIds, publishedStats, voteVersion } from '../lib/experiment.mjs'
import { validPicks } from '../lib/answers.mjs'
import { pairedChoices, publishedAssociations } from './associations.mjs'

const cap = Number(process.env.MAX_RECORDS || 15000)
if (!Number.isSafeInteger(cap) || cap < 1 || cap > 15000) throw Error('MAX_RECORDS must be 1..15000')
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL?.replace(/([?&]sslmode=)require(?=&|$)/, '$1verify-full'),
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: true,
})
// The provider can suspend idle sockets. The pool drops those connections.
pool.on('error', err => console.warn('Idle database connection closed', err.code))
const hash = text => createHash('sha256').update(text).digest()
// The DB knows only hash(token). Never derive this digest from that stored
// value: the token itself is required to verify a ballot during deletion.
const ballotDigest = (secret, picks) =>
  hash(secret + ':' + JSON.stringify(picks, Object.keys(picks).sort()))
const metadata = 'created, expires, vote_version IS NOT NULL AS linked'
const schema = `
  CREATE SCHEMA IF NOT EXISTS normal_v1;
  CREATE TABLE IF NOT EXISTS normal_v1.records (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    token bytea UNIQUE NOT NULL,
    payload bytea NOT NULL CHECK (octet_length(payload) <= 16384),
    created timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires timestamptz NOT NULL DEFAULT clock_timestamp()+interval '720 hours',
    vote_digest bytea,
    vote_version smallint
  );
  DO $migration$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema='normal_v1' AND table_name='records' AND column_name='expires') THEN
      ALTER TABLE normal_v1.records ADD COLUMN expires timestamptz;
      UPDATE normal_v1.records SET expires=created+interval '720 hours';
      ALTER TABLE normal_v1.records ALTER COLUMN expires SET NOT NULL,
        ALTER COLUMN expires SET DEFAULT clock_timestamp()+interval '720 hours';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema='normal_v1' AND table_name='records' AND column_name='vote_version') THEN
      ALTER TABLE normal_v1.records ADD COLUMN IF NOT EXISTS vote_digest bytea, ADD COLUMN vote_version smallint;
      UPDATE normal_v1.records SET vote_version=2 WHERE vote_digest IS NOT NULL;
    END IF;
  END $migration$;
  CREATE INDEX IF NOT EXISTS record_expiry ON normal_v1.records(expires,seq);
  CREATE TABLE IF NOT EXISTS normal_v1.voters (
    token bytea PRIMARY KEY, expires timestamptz NOT NULL DEFAULT now()+interval '30 days'
  );
  CREATE INDEX IF NOT EXISTS voter_expiry ON normal_v1.voters(expires);
  CREATE TABLE IF NOT EXISTS normal_v1.totals (
    topic text PRIMARY KEY, positive bigint NOT NULL, total bigint NOT NULL
  );
  CREATE TABLE IF NOT EXISTS normal_v1.choice_totals (
    topic text NOT NULL, option_index integer NOT NULL CHECK (option_index >= 0),
    total bigint NOT NULL CHECK (total > 0), PRIMARY KEY(topic, option_index)
  );
  CREATE TABLE IF NOT EXISTS normal_v1.pair_totals (
    topic text NOT NULL, other_topic text NOT NULL,
    option_index integer NOT NULL CHECK (option_index >= 0),
    other_index integer NOT NULL CHECK (other_index >= 0),
    total bigint NOT NULL CHECK (total > 0),
    CHECK (topic COLLATE "C" < other_topic),
    PRIMARY KEY(topic, other_topic, option_index, other_index)
  );`
let ready
export async function init() {
  if (!process.env.DATABASE_URL) throw Error('Database unavailable')
  if (!ready) {
    ready = transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(7759001)')
      await client.query(schema)
    }).catch(err => { ready = undefined; throw err })
  }
  return ready
}

async function transaction(fn) {
  const client = await pool.connect()
  let broken = false
  try {
    await client.query('BEGIN')
    const value = await fn(client)
    await client.query('COMMIT')
    return value
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { broken = true }
    throw error
  } finally { client.release(broken) }
}

// Expiry tracks the latest save or renewal. Sequence only breaks ties.
async function trimRecords(client) {
  await client.query(`DELETE FROM normal_v1.records
    WHERE seq IN (SELECT seq FROM normal_v1.records ORDER BY expires DESC,seq DESC OFFSET $1)`, [cap])
}

export async function cleanup() {
  await init()
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(7759002)')
    await client.query('DELETE FROM normal_v1.records WHERE expires <= statement_timestamp()')
    await trimRecords(client)
    await client.query('DELETE FROM normal_v1.voters WHERE expires <= now()')
  })
}

export async function readRecord(token, metaOnly = false) {
  await init()
  const {rows} = await pool.query(`SELECT ${metadata}${metaOnly ? '' : ', payload'}
    FROM normal_v1.records WHERE token=$1 AND expires > clock_timestamp()`, [hash(token)])
  if (rows[0]?.payload) rows[0].payload = rows[0].payload.toString('base64')
  return rows[0]
}
export async function renewRecord(token) {
  await init()
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(7759002)')
    const {rows} = await client.query(`UPDATE normal_v1.records
      SET expires=clock_timestamp()+interval '720 hours'
      WHERE token=$1 AND expires > clock_timestamp() RETURNING ${metadata}`, [hash(token)])
    return rows[0]
  })
}

export class BallotConflict extends Error {}

export async function forget(token, picks) {
  await init()
  return transaction(async client => {
    // DELETE obtains the same row lock as linking and renewing. A mismatch
    // aborts this deletion and any counter changes in the same transaction.
    const {rows} = await client.query(`DELETE FROM normal_v1.records
      WHERE token=$1 RETURNING vote_digest,vote_version,expires > clock_timestamp() AS active`, [hash(token)])
    if (!rows[0]?.active) return 'absent'
    if (rows[0].vote_version == null) return 'deleted'
    const paired = rows[0].vote_version === pairedVersion
    const ballot = ballots.get(paired ? 3 : rows[0].vote_version)
    if (!ballot || !validVersionPicks(picks,ballot) ||
        !timingSafeEqual(rows[0].vote_digest,ballotDigest(token,picks))) {
      throw new BallotConflict()
    }
    await withdraw(client, ballotTotals({picks},ballot), picks)
    if (paired) await updatePairs(client,pairedChoices(picks,ballot),true)
    return 'withdrawn'
  })
}

const validSecret = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
export function validVote(vote, linked = false) {
  if (!vote || typeof vote !== 'object' || Array.isArray(vote) ||
      !Object.hasOwn(vote,'browser') || Object.keys(vote).length !== (linked ? 3 : 2) ||
      !validSecret(vote.browser)) return false
  if (linked && (!Object.hasOwn(vote,'salt') || !validSecret(vote.salt) || !Object.hasOwn(vote,'picks'))) return false
  if (Object.hasOwn(vote,'picks')) return validPicks(vote.picks) && validVersionPicks(vote.picks,currentBallot)
  if (!Object.hasOwn(vote,'answers')) return false
  const { answers } = vote
  return !!answers && typeof answers === 'object' && !Array.isArray(answers) &&
    Object.keys(answers).length === legacyIds.length &&
    legacyIds.every(id => Object.hasOwn(answers, id) && [null, 0, 1].includes(answers[id])) &&
    legacyIds.some(id => answers[id] !== null)
}

export async function saveRecord(token, payload, commitment) {
  if (commitment !== undefined && !validSecret(commitment)) throw TypeError('Invalid commitment')
  await init()
  return transaction(async client => {
    // Serialize insert + trim, independent of voting. Expiry is enforced on reads too.
    await client.query('SELECT pg_advisory_xact_lock(7759002)')
    await client.query('DELETE FROM normal_v1.records WHERE expires <= statement_timestamp()')
    const saved = await client.query(`INSERT INTO normal_v1.records(token,payload,created,expires,vote_digest)
      VALUES ($1,$2,statement_timestamp(),statement_timestamp()+interval '720 hours',$3)
      ON CONFLICT DO NOTHING RETURNING ${metadata},seq`,
      [hash(token), payload, commitment ? Buffer.from(commitment,'hex') : null])
    if (!saved.rowCount) return { duplicate: true }
    const {seq, ...record} = saved.rows[0]
    if (Number(seq) > cap) await trimRecords(client)
    return record
  })
}

// Historical counter definitions must survive future changes to the live
// questionnaire. Add a new version for changed scoring; retain all earlier
// definitions for withdrawals. Only unchanged criteria can share a topic.
const common = Object.freeze([1,1,0,null])
const sharedRules = Object.freeze({
  correct:Object.freeze([1,0,0,null]), hobby:common, education:common,
  value:common, trust:common, group:common, contact:common,
  blindspot:Object.freeze([1,0,0,null]), odds:Object.freeze([0,1,0,0]),
  cost:Object.freeze([0,0,1,0]), boundary:Object.freeze([1,1,1,0]),
  promise:Object.freeze([1,0,0,0,null]), repair:Object.freeze([1,1,0,null,null]),
})
export const v2Rules = Object.freeze({
  ...sharedRules,solve:common,curiosity:common,decision:common,coping:common,open:common,
})
const firstAction = Object.freeze([1,1,1,0,null])
export const v3Rules = Object.freeze({
  ...sharedRules,improve:Object.freeze([1,1,0,null,null]),
  inquiry:firstAction,judgment:firstAction,regulate:firstAction,welcome:firstAction,
})
function defineBallot(version,rules) {
  const ids = Object.keys(rules)
  const core = ids.filter(id=>id!=='repair').sort()
  return {version,rules,ids,core,joint:'joint:v'+version+':'+core.join(','),sample:'sample:v'+version}
}
const ballots = new Map([[2,defineBallot(2,v2Rules)],[3,defineBallot(3,v3Rules)]])
const currentBallot = ballots.get(voteVersion)
// Counter format 4 adds pair totals to questionnaire 3. A pre-pair v3
// withdrawal must never decrement cells contributed by a newer visitor.
const pairedVersion = 4
export const v2Joint = ballots.get(2).joint
export const v3Joint = ballots.get(3).joint
function validVersionPicks(picks,{version,rules}) {
  if (!picks || typeof picks !== 'object' || Array.isArray(picks)) return false
  const keys = Object.keys(picks)
  if (keys.includes('repair') && (!keys.includes('promise') || picks.promise >= 4)) return false
  // The unscored reflection contributes only its original option index.
  return !!keys.length && keys.every(id => Number.isInteger(picks[id]) && picks[id]>=0 &&
    (version===2 && id==='setback' ? picks[id]<=2147483647 : Object.hasOwn(rules,id) && picks[id]<rules[id].length))
}

// Use the same counter set for counting and undoing a contribution.
function ballotTotals(vote,ballot=currentBallot) {
  const modern = Object.hasOwn(vote,'picks')
  const ids = modern ? ballot.ids : legacyIds
  const flags = modern ? Object.fromEntries(ids.map(id=>[id,ballot.rules[id][vote.picks[id]]])) : vote.answers
  const entries = ids.filter(id => flags[id] != null).map(id => [id, flags[id]])
  const required = modern ? ballot.core : legacyIds
  if (required.every(id => flags[id] != null)) {
    entries.push([modern ? ballot.joint : 'joint', Number(required.every(id => flags[id] === 1))])
  }
  entries.push(['sample',1])
  if (modern) entries.push([ballot.sample,1])
  return Object.fromEntries(entries)
}

async function withdraw(client, totals, picks) {
  // Keep decrements and increments in the same order, including removal
  // of the last occurrence of an option (the schema requires total > 0).
  await client.query('SELECT pg_advisory_xact_lock(7759003)')
  const updated = await client.query(`UPDATE normal_v1.totals AS t
    SET total=t.total-1, positive=t.positive-p.value::int
    FROM jsonb_each_text($1::jsonb) AS p
    WHERE t.topic=p.key AND t.positive>=p.value::int
      AND t.total-t.positive>=1-p.value::int`, [totals])
  if (updated.rowCount !== Object.keys(totals).length) throw Error('Missing condition totals')
  const removed = await client.query(`DELETE FROM normal_v1.choice_totals AS t
    USING jsonb_each_text($1::jsonb) AS p WHERE t.topic=p.key
      AND t.option_index=p.value::int AND t.total=1`, [picks])
  const reduced = await client.query(`UPDATE normal_v1.choice_totals AS t
    SET total=t.total-1 FROM jsonb_each_text($1::jsonb) AS p
    WHERE t.topic=p.key AND t.option_index=p.value::int AND t.total>1`, [picks])
  if (removed.rowCount+reduced.rowCount !== Object.keys(picks).length) throw Error('Missing choice totals')
}

// Send just one small object to PostgreSQL. Form unordered pairs on the
// server under the same aggregate lock and transaction as the other totals.
const pairInput = `WITH choices AS (
    SELECT key AS topic,value::integer AS idx FROM jsonb_each_text($1::jsonb)
  ), pairs AS (
    SELECT a.topic,b.topic AS other_topic,a.idx AS option_index,b.idx AS other_index
    FROM choices a JOIN choices b ON a.topic COLLATE "C" < b.topic
  )`
const pairMatch = `t.topic=p.topic AND t.other_topic=p.other_topic AND
  t.option_index=p.option_index AND t.other_index=p.other_index`
async function updatePairs(client,choices,undo=false) {
  const count = Object.keys(choices).length
  if (count<2) return
  if (!undo) {
    await client.query(pairInput+`
      INSERT INTO normal_v1.pair_totals(topic,other_topic,option_index,other_index,total)
      SELECT topic,other_topic,option_index,other_index,1 FROM pairs
      ON CONFLICT (topic,other_topic,option_index,other_index)
      DO UPDATE SET total=normal_v1.pair_totals.total+1`,[choices])
    return
  }
  // Both writes use the same snapshot and affect disjoint sets of cells.
  const {rows} = await client.query(pairInput+`, removed AS (
      DELETE FROM normal_v1.pair_totals t USING pairs p
      WHERE ${pairMatch} AND t.total=1 RETURNING 1
    ), reduced AS (
      UPDATE normal_v1.pair_totals t SET total=t.total-1 FROM pairs p
      WHERE ${pairMatch} AND t.total>1 RETURNING 1
    )
    SELECT ((SELECT count(*) FROM removed)+(SELECT count(*) FROM reduced))::int AS affected`,[choices])
  if (rows[0].affected !== count*(count-1)/2) throw Error('Missing pair totals')
}

export async function submitVote(vote, token) {
  if (!validVote(vote,Boolean(token))) throw TypeError('Invalid vote')
  const totals = ballotTotals(vote)
  const modern = Object.hasOwn(vote,'picks')
  const picks = modern ? JSON.stringify(vote.picks) : null
  const choices = modern ? pairedChoices(vote.picks,currentBallot) : null
  const marker = hash('v1:' + vote.browser)
  const record = token && hash(token)
  const digest = token && ballotDigest(token,vote.picks)
  const commitment = token && ballotDigest(vote.salt,vote.picks)
  await init()
  return transaction(async client => {
    if (record) {
      const {rows} = await client.query(`SELECT vote_digest,vote_version
        FROM normal_v1.records WHERE token=$1 AND expires > clock_timestamp() FOR UPDATE`, [record])
      if (!rows.length) return {missing:true}
      if (rows[0].vote_version != null) return {counted:false}
      // Only the choices committed at save time can be linked. A visitor
      // holding a shared key cannot bind a different ballot and block deletion.
      if (!rows[0].vote_digest || !timingSafeEqual(rows[0].vote_digest,commitment)) throw new BallotConflict()
    }
    // Opportunistic cleanup also covers previews without scheduled jobs.
    await client.query('DELETE FROM normal_v1.voters WHERE expires <= now()')
    // The marker and counters share a transaction, so a failed increment
    // never consumes the browser's vote.
    const once = await client.query(`INSERT INTO normal_v1.voters(token) VALUES ($1)
      ON CONFLICT (token) DO NOTHING`, [marker])
    if (!once.rowCount) return { counted:false }
    if (record) await client.query('UPDATE normal_v1.records SET vote_digest=$2,vote_version=$3 WHERE token=$1', [record,digest,pairedVersion])
    await client.query('SELECT pg_advisory_xact_lock(7759003)')
    await client.query(`INSERT INTO normal_v1.totals(topic,positive,total)
      SELECT key, value::int, 1 FROM jsonb_each_text($1::jsonb) ORDER BY key
      ON CONFLICT (topic) DO UPDATE SET positive=normal_v1.totals.positive + EXCLUDED.positive,
        total=normal_v1.totals.total + 1`, [totals])
    if (modern) {
      await client.query(`INSERT INTO normal_v1.choice_totals(topic,option_index,total)
        SELECT key, value::int, 1 FROM jsonb_each_text($1::jsonb) ORDER BY key
        ON CONFLICT (topic,option_index) DO UPDATE SET total=normal_v1.choice_totals.total + 1`,
        [picks])
      await updatePairs(client,choices)
    }
    return {counted:true}
  })
}

export async function statistics() {
  await init()
  // Read all counters from one snapshot. No connection to browser markers.
  const { rows } = await pool.query(`
    SELECT topic,positive,total,NULL::integer AS option_index,
      NULL::text AS other_topic,NULL::integer AS other_index FROM normal_v1.totals
    UNION ALL
    SELECT topic,NULL::bigint,total,option_index,NULL,NULL FROM normal_v1.choice_totals
    UNION ALL
    SELECT topic,NULL::bigint,total,option_index,other_topic,other_index FROM normal_v1.pair_totals`)
  const totals = publishedStats(rows.filter(row=>row.other_topic===null))
  const associations = publishedAssociations(rows.filter(row=>row.other_topic!==null),currentBallot)
  return {...totals,associations}
}
