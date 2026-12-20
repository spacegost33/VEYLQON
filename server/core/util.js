import { randomUUID, randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
export const uuid = randomUUID, now = () => new Date().toISOString(), secret = () => randomBytes(32).toString('base64url'), digest = x => createHash('sha256').update(x).digest('hex');
export class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
export function assert(ok, message = 'Invalid request', status = 400) { if (!ok)
    throw new HttpError(status, message); }
export const text = (x, max = 200, required = true) => { assert(typeof x === 'string' && x.length <= max && (!required || x.trim()), 'Invalid text'); return x.trim(); };
export const number = (x, min = 0, max = 1e9) => { assert(typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max, 'Invalid number'); return x; };
export const email = x => { x = text(x, 254).toLowerCase(); assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x), 'Invalid email'); return x; };
const derive = promisify(scrypt);
export async function passwordHash(p, s = randomBytes(16).toString('hex')) { return s + ':' + (await derive(p, s, 64)).toString('hex'); }
export async function passwordMatches(p, h) { const [s, hex] = h.split(':'); if (!s || !hex || hex.length !== 128)
    return false; const v = await passwordHash(p, s); return timingSafeEqual(Buffer.from(v), Buffer.from(h)); }
export const parseRow = r => ({ id: r.id, kind: r.kind, ...JSON.parse(r.data), created: r.created, updated: r.updated, revision: r.revision, deleted: !!r.deleted });
export async function readJson(req, max = 3 * 1024 * 1024) { assert((req.headers['content-type'] || '').split(';')[0] === 'application/json', 'Expected application/json', 415); let size = 0, parts = []; for await (const c of req) {
    size += c.length;
    assert(size <= max, 'Request too large', 413);
    parts.push(c);
} try {
    const b = JSON.parse(Buffer.concat(parts).toString('utf8'));
    assert(b && typeof b === 'object' && !Array.isArray(b));
    const pending=[[b,0]];
    let count=0;
    while(pending.length){
        const [obj,depth]=pending.pop();
        assert(depth<=32,'JSON nesting exceeds limit',400);
        for(const key of Object.keys(obj)){
            assert(++count<=180000 && key.length<=512,'JSON structure too large',413);
            assert(!['__proto__','constructor','prototype'].includes(key),'Unsupported field',400);
            if(obj[key] && typeof obj[key]==='object')pending.push([obj[key],depth+1]);
        }
    }
    return b;
}
catch (e) {
    if (e.status)
        throw e;
    throw new HttpError(400, 'Invalid JSON');
} }
export async function findUser(db, address) { const result = await db.query('SELECT id,name,email FROM nx2_users WHERE email=?', [email(address)]); assert(result.rows.length, 'Account not found', 404); return result.rows[0]; }
export function safeUrl(value) { const x = text(value, 2048, false); if (!x)
    return x; let u; try {
    u = new URL(x);
}
catch {
    throw new HttpError(400, 'Invalid URL');
} assert(['https:', 'http:'].includes(u.protocol), 'HTTP(S) URL required'); return x; }
