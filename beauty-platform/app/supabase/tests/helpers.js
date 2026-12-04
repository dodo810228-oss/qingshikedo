// 測試輔助：每個測試檔建立一個全新的資料庫，套用本機模擬層與所有 migration。
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const HOST = process.env.PGHOST || '/tmp';
const PORT = +(process.env.PGPORT || 54329);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export async function freshDb(name) {
  const admin = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: 'postgres' });
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();

  const pool = new pg.Pool({ host: HOST, port: PORT, user: 'postgres', database: name, max: 80 });
  await pool.query(fs.readFileSync(path.join(ROOT, 'local/00_supabase_stub.sql'), 'utf8'));
  const files = fs.readdirSync(path.join(ROOT, 'migrations')).filter(f => f.endsWith('.sql')).sort();
  for (const f of files) {
    try { await pool.query(fs.readFileSync(path.join(ROOT, 'migrations', f), 'utf8')); }
    catch (e) { throw new Error(`migration ${f} failed: ${e.message}`); }
  }
  return new Db(pool);
}

export class Db {
  constructor(pool) { this.pool = pool; }

  // 以 postgres（等同 service_role，略過 RLS）執行
  async sql(text, params = []) { return (await this.pool.query(text, params)).rows; }

  // 以某個登入使用者身分執行（套用 RLS 與權限）；uid = null 表示未登入（anon）
  async as(uid, text, params = []) {
    const c = await this.pool.connect();
    try {
      await c.query('begin');
      await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || '']);
      const r = await c.query(text, params);
      await c.query('commit');
      return r.rows;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally { c.release(); }
  }

  async rpc(uid, fn, args = []) {
    const ph = args.map((_, i) => `$${i + 1}`).join(', ');
    const rows = await this.as(uid, `select * from public.${fn}(${ph})`, args);
    return rows;
  }

  async newUser(name = 'user') {
    const id = randomUUID();
    await this.sql(`insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3)`,
      [id, `${name}-${id.slice(0, 6)}@test.local`, { display_name: name }]);
    return id;
  }

  async close() { await this.pool.end(); }
}

export const uuid = randomUUID;

// 台北時間某天某時 → ISO 字串（測試用）
export async function taipei(db, dayOffset, hhmm) {
  const [r] = await db.sql(
    `select ((current_date at time zone 'Asia/Taipei')::date + $1::int + $2::time) at time zone 'Asia/Taipei' as t`,
    [dayOffset, hhmm]);
  return r.t;
}

export async function expectError(promise, code) {
  try { await promise; } catch (e) {
    if (!(String(e.message) + ' ' + String(e.detail || '')).includes(code)) throw new Error(`expected ${code}, got: ${e.message}`);
    return e;
  }
  throw new Error(`expected error ${code}, but call succeeded`);
}

// 建立一個已審核、有班表、有服務的獨立設計師（新竹東區）
export async function seedSoloStylist(db, opts = {}) {
  const owner = await db.newUser(opts.name || 'mika');
  const admin = await db.newUser('admin');
  await db.sql(`insert into platform_admins(user_id) values ($1)`, [admin]);
  const [org] = await db.rpc(owner, 'become_provider', [
    'solo', opts.name || 'Mika Chen', opts.orgName || 'Mika 手繪美甲', '新竹市', '東區', '關新路 100 號 5 樓', '關新路附近',
    opts.lat ?? 24.7905, opts.lng ?? 121.0170, opts.private ?? false, true]);
  const [m] = await db.as(owner, `select * from memberships where org_id = $1`, [org.id]);
  const [loc] = await db.as(owner, `select * from locations where org_id = $1`, [org.id]);
  const [svc] = await db.as(owner, `insert into services(org_id, category_code, name, duration_min, buffer_after_min, price_min, deposit_type, deposit_value)
      values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [org.id, opts.category || 'nail_gel_solid', opts.serviceName || '單色凝膠', opts.duration || 60, opts.bufferAfter ?? 0,
     opts.price || 1200, opts.depositType || 'none', opts.depositValue || 0]);
  await db.as(owner, `insert into staff_services(membership_id, service_id) values ($1, $2)`, [m.id, svc.id]);
  // 每天 11:00–20:00 上班
  for (let d = 0; d < 7; d++) {
    await db.as(owner, `insert into shift_templates(membership_id, location_id, weekday, start_local, end_local) values ($1,$2,$3,'11:00','20:00')`,
      [m.id, loc.id, d]);
  }
  await db.rpc(owner, 'confirm_schedule');
  await db.rpc(owner, 'submit_for_review', [org.id]);
  await db.rpc(admin, 'admin_review_org', [org.id, true, null]);
  return { owner, admin, org, membership: m, location: loc, service: svc };
}
