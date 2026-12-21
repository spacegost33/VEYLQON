import {cloudBytes} from '../../core/platform.js';
import { assert, text, uuid, now, findUser } from '../../core/util.js';
import { canMoveFolder, FILE_LIMIT, STORAGE_LIMIT } from '../../../web/core/cloud-model.js';
export default async function cloud(ctx) {
    const { db, user, path, method, body, send, res } = ctx;
    async function folder(id, q=db) { if(id===undefined||id===null||id==='') return ''; assert(typeof id==='string','Invalid folder'); const r=(await q.query('SELECT id FROM nx2_folders WHERE id=? AND owner=?',[id,user.id])).rows[0]; assert(r,'Folder not found',404); return r.id; }
    const lock=async q=>q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);
    const touch=async(id)=>db.query('INSERT INTO nx2_file_access(owner,file_id,accessed) VALUES(?,?,?) ON CONFLICT(owner,file_id) DO UPDATE SET accessed=excluded.accessed',[user.id,id,now()]);
    if(path==='/api/cloud/folders'&&method==='GET')return send((await db.query('SELECT * FROM nx2_folders WHERE owner=? ORDER BY name',[user.id])).rows);
    if(path==='/api/cloud/folders'&&method==='POST'){
        const b=await body(), name=text(b.name,180), id=uuid();
        await db.transaction(async q=>{await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);const parent=await folder(b.parent,q);const count=(await q.query('SELECT COUNT(*) AS n FROM nx2_folders WHERE owner=?',[user.id])).rows[0];assert(Number(count.n)<500,'Folder limit reached');await q.query('INSERT INTO nx2_folders(id,owner,parent,name,created) VALUES(?,?,?,?,?)',[id,user.id,parent,name,now()]);});return send({id},201);
    }
    const fm=path.match(/^\/api\/cloud\/folders\/([\w-]+)$/);
    if(fm&&['PATCH','DELETE'].includes(method)){
        const b=method==='PATCH'?await body():{};await db.transaction(async q=>{await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);await folder(fm[1],q);if(method==='PATCH'){const all=(await q.query('SELECT * FROM nx2_folders WHERE owner=?',[user.id])).rows,current=all.find(x=>x.id===fm[1]);const parent=b.parent===undefined?current.parent:await folder(b.parent,q);assert(canMoveFolder(all,fm[1],parent),'Cannot move folder into itself or a descendant',409);if(b.starred!==undefined)assert(typeof b.starred==='boolean','Invalid folder flag');await q.query('UPDATE nx2_folders SET name=?,parent=?,starred=?,updated=? WHERE id=? AND owner=?',[b.name===undefined?current.name:text(b.name,180),parent,b.starred===undefined?current.starred:Number(b.starred),now(),fm[1],user.id]);}else {const children=(await q.query('SELECT id FROM nx2_folders WHERE parent=? AND owner=? UNION SELECT id FROM nx2_files WHERE folder=? AND owner=?',[fm[1],user.id,fm[1],user.id])).rows;assert(!children.length,'Folder must be empty',409);await q.query('DELETE FROM nx2_folders WHERE id=? AND owner=?',[fm[1],user.id]);}});return send({ok:true});
    }
    if (path === '/api/files' && method === 'GET')
        return send((await db.query(`SELECT f.id,f.name,f.mime,f.size,f.created,f.owner,f.folder,f.starred,f.archived,f.updated,a.accessed FROM nx2_files f LEFT JOIN nx2_file_access a ON a.file_id=f.id AND a.owner=? WHERE f.owner=? OR EXISTS(SELECT 1 FROM nx2_shares s WHERE s.file_id=f.id AND s.recipient=?) ORDER BY f.created DESC`, [user.id,user.id,user.id])).rows.map(f => ({ ...f, folder:f.owner===user.id?f.folder:'',starred:f.owner===user.id?f.starred:0,archived:f.owner===user.id?f.archived:0, owned: f.owner === user.id })));
    if (path === '/api/files' && method === 'POST') {
        const b = await body(), name = text(b.name, 180), data = text(b.data, 1500000), mime = text(b.mime || 'application/octet-stream', 100);
        assert(/^[a-zA-Z0-9+/]*={0,2}$/.test(data), 'Invalid base64');
        const bytes = Buffer.from(data, 'base64');
        assert(bytes.toString('base64')===data,'Invalid base64 encoding');
        assert(bytes.length > 0 && bytes.length <= FILE_LIMIT, 'Maximum file size: 1 MiB');
        const id=uuid();await db.transaction(async q=>{await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);const parent=await folder(b.folder,q);const quota=await q.query('SELECT COALESCE(SUM(size),0) AS n FROM nx2_files WHERE owner=?',[user.id]);assert(Number(quota.rows[0].n)+bytes.length<=STORAGE_LIMIT,'10 MiB storage quota reached');await q.query('INSERT INTO nx2_files(id,owner,name,mime,size,data,created,folder) VALUES(?,?,?,?,?,?,?,?)',[id,user.id,name,mime,bytes.length,data,now(),parent]);});
        return send({ id }, 201);
    }
    if(path==='/api/cloud/batch'&&method==='POST'){
        const b=await body();assert(Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=100&&b.ids.every(x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)),'Select 1–100 files');assert(new Set(b.ids).size===b.ids.length,'Duplicate file IDs');assert(['move','star','unstar','archive','restore'].includes(b.action),'Invalid batch action');
        await db.transaction(async q=>{await lock(q);const destination=b.action==='move'?await folder(b.folder,q):'';for(const id of b.ids){const f=(await q.query('SELECT id FROM nx2_files WHERE id=? AND owner=?',[id,user.id])).rows[0];assert(f,'File not found',404);const column=b.action==='move'?'folder':['star','unstar'].includes(b.action)?'starred':'archived';const value=b.action==='move'?destination:['star','archive'].includes(b.action)?1:0;await q.query('UPDATE nx2_files SET '+column+'=?,updated=? WHERE id=? AND owner=?',[value,now(),id,user.id]);}});return send({updated:b.ids.length});
    }
    const m = path.match(/^\/api\/files\/([\w-]+)(?:\/(share|revoke|shares|copy))?$/);
    if (!m)
        return;
    const [_, id, op] = m;
    const f = (await db.query('SELECT * FROM nx2_files WHERE id=? AND (owner=? OR EXISTS(SELECT 1 FROM nx2_shares WHERE file_id=? AND recipient=?))', [id, user.id, id, user.id])).rows[0];
    assert(f, 'File not found', 404);
    if (!op && method === 'GET') {
        const payload=await cloudBytes(db,ctx.store,f);
        await touch(id);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store' });
        res.end(payload);
        return true;
    }
    assert(f.owner === user.id, 'Owner only', 403);
    if(op==='copy'&&method==='POST'){
        const b=await body(),newId=uuid();await db.transaction(async q=>{await lock(q);const current=(await q.query('SELECT * FROM nx2_files WHERE id=? AND owner=?',[id,user.id])).rows[0];assert(current,'File not found',404);const destination=await folder(b.folder===undefined?current.folder:b.folder,q);const used=(await q.query('SELECT COALESCE(SUM(size),0) AS n FROM nx2_files WHERE owner=?',[user.id])).rows[0];assert(Number(used.n)+current.size<=STORAGE_LIMIT,'10 MiB storage quota reached');const name=b.name===undefined?'Copy of '+current.name.slice(0,172):text(b.name,180);await q.query('INSERT INTO nx2_files(id,owner,name,mime,size,data,created,folder) VALUES(?,?,?,?,?,?,?,?)',[newId,user.id,name,current.mime,current.size,current.data,now(),destination]);});return send({id:newId},201);
    }
    if (op === 'share' && method === 'POST') {
        const u = await findUser(db, (await body()).email);
        assert(u.id !== user.id, 'Cannot share with yourself');
        await db.query('INSERT INTO nx2_shares(file_id,recipient) VALUES(?,?) ON CONFLICT DO NOTHING', [id, u.id]);
        return send({ ok: true });
    }
    if (op === 'shares' && method === 'GET')
        return send((await db.query('SELECT u.id,u.email FROM nx2_shares s JOIN nx2_users u ON u.id=s.recipient WHERE s.file_id=?', [id])).rows);
    if (op === 'revoke' && method === 'POST') {
        const u = await findUser(db, (await body()).email);
        const purchased=(await db.query('SELECT o.id FROM nx2_orders o JOIN nx2_listings l ON l.id=o.listing WHERE l.file_id=? AND o.buyer=?',[id,u.id])).rows;assert(!purchased.length,'Access is linked to a Store order',409);await db.query('DELETE FROM nx2_shares WHERE file_id=? AND recipient=?',[id,u.id]);
        return send({ ok: true });
    }
    if (!op && method === 'PATCH') {
        const b=await body();await db.transaction(async q=>{await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);const current=(await q.query('SELECT * FROM nx2_files WHERE id=? AND owner=?',[id,user.id])).rows[0];assert(current,'File not found',404);const parent=b.folder===undefined?current.folder:await folder(b.folder,q);for(const k of ['starred','archived'])if(b[k]!==undefined)assert(typeof b[k]==='boolean','Invalid file flag');await q.query('UPDATE nx2_files SET name=?,folder=?,starred=?,archived=?,updated=? WHERE id=? AND owner=?',[b.name===undefined?current.name:text(b.name,180),parent,b.starred===undefined?current.starred:Number(b.starred),b.archived===undefined?current.archived:Number(b.archived),now(),id,user.id]);});
        return send({ ok: true });
    }
    if (!op && method === 'DELETE') {
        await db.transaction(async q=>{await lock(q);const linked=(await q.query('SELECT id FROM nx2_listings WHERE file_id=?',[id])).rows;assert(!linked.length,'File is linked to a Store listing; permanent deletion is disabled',409);await q.query('DELETE FROM nx2_files WHERE id=? AND owner=?',[id,user.id]);});
        return send({ ok: true });
    }
}
