import { assert, text, passwordMatches, passwordHash } from '../../core/util.js';
import { username, phone, birthDate, genders, timezone, novaId, findPeer, profileById } from '../../core/identity.js';
import { now } from '../../core/util.js';
import { listRecords } from '../../core/records.js';
export default async function account(ctx) {
    const { db, user, path, method, body, send } = ctx;
    if (path === '/api/account/profile' && method === 'PATCH') {
        const b=await body(),f={},old=await profileById(db,user.id);
        if(b.name!==undefined)f.name=text(b.name,80);
        if(b.username!==undefined){const next=username(b.username);if(next!==old.username){assert(!old.usernameChanged||Date.now()-Date.parse(old.usernameChanged)>=30*86400000,'Username can be changed once every 30 days',409);f.username=next;f.username_changed=now();}}
        if(b.phone!==undefined)f.phone=phone(b.phone);
        if(b.dob!==undefined)f.dob=birthDate(b.dob);
        if(b.gender!==undefined){assert(genders.includes(b.gender),'Choose a gender option');f.gender=b.gender;}
        if(b.timezone!==undefined)f.timezone=timezone(b.timezone);
        for(const [k,max] of Object.entries({address:500,occupation:100,country:80,state:80,city:80,language:80}))if(b[k]!==undefined)f[k]=text(b[k],max,false);
        if(b.visibility!==undefined){assert(['Private','Public'].includes(b.visibility),'Invalid visibility');f.visibility=b.visibility;}
        if(b.homeServices!==undefined){assert(Array.isArray(b.homeServices)&&b.homeServices.every(x=>['learn','health','money','finance','pay','connect','meet','cloud','store','developer','ai'].includes(x)),'Invalid home services');f.home_services=JSON.stringify([...new Set(b.homeServices)]);}
        if(b.avatar!==undefined){assert(typeof b.avatar==='string'&&b.avatar.length<=350000&&(!b.avatar||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.avatar)),'Invalid profile image (max 250 KB, JPEG/PNG/WebP)');if(b.avatar){const match=b.avatar.match(/^data:image\/(png|jpeg|webp);base64,(.+)$/),bytes=Buffer.from(match[2],'base64');const mime=match[1];assert(bytes.length<=250*1024&&(mime==='png'&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||mime==='jpeg'&&bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))||mime==='webp'&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'),'Invalid image');}f.avatar=b.avatar;}
        const keys=Object.keys(f);if(keys.length){try{await db.query('UPDATE nx2_users SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?',[...keys.map(k=>f[k]),user.id]);}catch(e){if(e.code==='23505'||String(e.message).includes('UNIQUE'))assert(false,'Username or mobile number already registered',409);throw e;}}
        return send({ok:true});
    }
    if (path === '/api/account/password' && method === 'POST') {
        const b = await body(), row = (await db.query('SELECT password FROM nx2_users WHERE id=?', [user.id])).rows[0];
        assert(typeof b.current === 'string' && b.current.length <= 128 && await passwordMatches(b.current, row.password), 'Current password incorrect', 403);
        assert(typeof b.password === 'string' && b.password.length >= 12 && b.password.length <= 128, 'New password must be 12–128 characters');
        await db.query('UPDATE nx2_users SET password=? WHERE id=?', [await passwordHash(b.password), user.id]);
        await db.query('DELETE FROM nx2_mail_tokens WHERE owner=? AND kind=?',[user.id,'reset']);
        await db.query('DELETE FROM nx2_sessions WHERE owner=?', [user.id]);
        return send({ ok: true });
    }
    if(path==='/api/account/milestones'&&method==='GET'){
        const exists=async(sql,args)=>(await db.query(sql,args)).rows.length>0;
        return send({connected:await exists('SELECT id FROM nx2_messages WHERE sender=? OR recipient=? LIMIT 1',[user.id,user.id]),meeting:await exists('SELECT id FROM nx2_rooms WHERE owner=? OR guest=? LIMIT 1',[user.id,user.id]),order:await exists('SELECT id FROM nx2_orders WHERE buyer=? OR seller=? LIMIT 1',[user.id,user.id])});
    }
    if(path==='/api/account/discover'&&method==='GET'){const p=await findPeer(db,user.id,ctx.url.searchParams.get('q'));return send({name:p.name,username:p.username,novaId:novaId(p.id)});}
    if(path==='/api/account/sessions'&&method==='GET')return send((await db.query('SELECT public_id AS id,device,created,expires FROM nx2_sessions WHERE owner=? AND expires>? ORDER BY created DESC',[user.id,now()])).rows);
    if(path==='/api/account/login-activity'&&method==='GET')return send((await db.query('SELECT device,created FROM nx2_login_activity WHERE owner=? ORDER BY created DESC LIMIT 50',[user.id])).rows);
    if(path==='/api/account/session/revoke'&&method==='POST'){const b=await body();await db.query('DELETE FROM nx2_sessions WHERE owner=? AND public_id=?',[user.id,text(b.id,128)]);return send({ok:true});}
    if (path === '/api/account/sessions/revoke' && method === 'POST') {
        await db.query('DELETE FROM nx2_sessions WHERE owner=?', [user.id]);
        return send({ ok: true });
    }
    if (path === '/api/account/export' && method === 'GET')
        return send({ profile: user, loginActivity:(await db.query('SELECT device,created FROM nx2_login_activity WHERE owner=? ORDER BY created DESC LIMIT 1000',[user.id])).rows, records: await listRecords(db, user.id), folders:(await db.query('SELECT id,name,parent,created,updated,starred FROM nx2_folders WHERE owner=?',[user.id])).rows, files: (await db.query('SELECT id,name,mime,size,created,updated,folder,starred,archived FROM nx2_files WHERE owner=?', [user.id])).rows, fileAccess:(await db.query('SELECT file_id,accessed FROM nx2_file_access WHERE owner=?',[user.id])).rows, messages: (await db.query('SELECT * FROM nx2_messages WHERE sender=? OR recipient=?', [user.id, user.id])).rows, chatPreferences:(await db.query('SELECT peer,pinned,archived FROM nx2_chat_prefs WHERE owner=?',[user.id])).rows, reactions:(await db.query('SELECT message,reaction FROM nx2_reactions WHERE owner=?',[user.id])).rows, blocks:(await db.query('SELECT blocked FROM nx2_blocks WHERE owner=?',[user.id])).rows, communityPosts:(await db.query('SELECT id,group_id,body,created FROM nx2_posts WHERE author=?',[user.id])).rows, orders: (await db.query('SELECT * FROM nx2_orders WHERE buyer=? OR seller=?', [user.id, user.id])).rows, shopSeller: (await db.query('SELECT shop_name,locality,postal_code,delivery_pins,public_address,status,revision,created,updated,reviewed_at,review_note FROM nx2_shop_sellers WHERE owner=?',[user.id])).rows[0]||null, shopListings:(await db.query('SELECT * FROM nx2_listings WHERE owner=?',[user.id])).rows });
    if (path === '/api/account/delete' && method === 'POST') {
        const b = await body();
        return send(await db.transaction(async tx => {
            const row=(await tx.query('SELECT password FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[user.id])).rows[0];
            assert(row && b.confirm === 'DELETE' && typeof b.password === 'string' && b.password.length <= 128 && await passwordMatches(b.password,row.password), 'Confirmation or password incorrect',403);
            // Shared identity deletion must not cascade away another learner's
            // confirmed session or the trainer's entitled course material.
            const booking=(await tx.query("SELECT b.id FROM sq_bookings b JOIN sq_slots s ON s.id=b.slot JOIN sq_offers o ON o.id=s.offer WHERE b.status='confirmed' AND (b.learner=? OR o.owner=?) LIMIT 1",[user.id,user.id])).rows[0];
            const course=(await tx.query("SELECT c.id FROM sq_courses c WHERE c.owner=? AND (c.status IN ('published','submitted') OR EXISTS(SELECT 1 FROM sq_enrollments e WHERE e.course=c.id AND e.owner<>?)) LIMIT 1",[user.id,user.id])).rows[0];
            const video=(await tx.query('SELECT v.id FROM sq_lesson_videos v JOIN sq_lessons l ON l.id=v.lesson JOIN sq_courses c ON c.id=l.course WHERE c.owner=? LIMIT 1',[user.id])).rows[0];
            assert(!booking&&!course&&!video,'Resolve MentorSlate bookings, course obligations or stored course media through a privacy review before deleting the shared account',409);
            await tx.query('DELETE FROM nx2_users WHERE id=?',[user.id]);return {ok:true};
        }));
    }
}
