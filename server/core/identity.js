import { randomInt, createHmac } from 'node:crypto';
import { mailReady, sendMail } from './gmail.js';
import { assert, text, now, secret, digest } from './util.js';
export const genders = ['Woman','Man','Non-binary','Self-described','Prefer not to say'];
export const novaId = id => 'NX-'+id.toUpperCase();
export function username(v){const s=text(v,30).toLowerCase().replace(/^@/,'');assert(/^[a-z][a-z0-9_.]{2,29}$/.test(s),'Username must start with a letter and contain 3–30 letters, digits, dots or underscores');return s;}
export function phone(v){const s=text(v,32).replace(/[\s()-]/g,'');assert(/^\+[1-9]\d{7,14}$/.test(s),'Enter an international mobile number with country code');return s;}
export function birthDate(v){const s=text(v,10);assert(/^\d{4}-\d{2}-\d{2}$/.test(s),'Invalid date of birth');const d=new Date(s+'T00:00:00Z');assert(Number.isFinite(+d)&&d.toISOString().slice(0,10)===s&&d.getUTCFullYear()>=1900,'Invalid date of birth');const t=new Date(), cutoff=String(t.getUTCFullYear()-18)+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0');assert(s<=cutoff,'You must be at least 18 years old');return s;}
export function timezone(v){if(!v)return 'UTC';const s=text(v,80);try{new Intl.DateTimeFormat('en',{timeZone:s});}catch{assert(false,'Invalid time zone');}return s;}
export function profileFields(b){const gender=text(b.gender,40);assert(genders.includes(gender),'Choose a gender option');return {username:username(b.username),phone:phone(b.phone),dob:birthDate(b.dob),gender,timezone:timezone(b.timezone),address:text(b.address||'',500,false),occupation:text(b.occupation||'',100,false)};}
export function safeUser(r){if(!r)return null;const {id,email,name,created,username,phone,dob,gender,timezone,address,occupation,country,state,city,language,visibility,email_verified,email_required,username_changed,home_services,avatar}=r;let homeServices=null;try{homeServices=home_services?JSON.parse(home_services):null;}catch{}return {id,email,name,created,novaId:novaId(id),username:username||'',phone:phone||'',dob:dob||'',gender:gender||'',timezone:timezone||'UTC',address:address||'',occupation:occupation||'',country:country||'',state:state||'',city:city||'',language:language||'',visibility:visibility||'Private',emailVerified:!!email_verified,emailRequired:!!email_required,usernameChanged:username_changed||null,homeServices,avatar:avatar||''};}
export async function profileById(db,id){return safeUser((await db.query('SELECT * FROM nx2_users WHERE id=?',[id])).rows[0]);}
export async function findPeer(db,actor,v,forBlock=false){const q=text(v,254),isId=/^NX-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);const r=(await db.query(isId?'SELECT id,name,username,visibility,email_verified,email_required FROM nx2_users WHERE id=?':'SELECT id,name,username,visibility,email_verified,email_required FROM nx2_users WHERE username=?',[isId?q.slice(3).toLowerCase():q.toLowerCase().replace(/^@/,'')])).rows[0];assert(r&&(!r.email_required||r.email_verified),'Account not found',404);if(r.id!==actor){const block=(await db.query('SELECT owner FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[actor,r.id,r.id,actor])).rows.length;const known=(await db.query('SELECT id FROM nx2_messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) LIMIT 1',[actor,r.id,r.id,actor])).rows.length;const met=(await db.query('SELECT id FROM nx2_rooms WHERE (owner=? AND guest=?) OR (owner=? AND guest=?) LIMIT 1',[actor,r.id,r.id,actor])).rows.length;assert((!block||forBlock)&&(r.visibility==='Public'||known||met||forBlock&&block),'Account not found or not discoverable',404);}return r;}

async function deliver(db, tokenHash, message) {
    try {
        await sendMail(message);
    } catch (error) {
        // Invalidate only this undelivered secret, never a newer one.
        await db.query('DELETE FROM nx2_mail_tokens WHERE token=?', [tokenHash]);
        throw error;
    }
}

export async function issueMailToken(db, user, kind) {
    assert(mailReady(), 'Email delivery is not configured', 503);
    assert(kind === 'verify' || kind === 'reset', 'Invalid email type');
    const token = secret(), tokenHash = digest(token), time = Date.now();
    // Rate limit per account and purpose, including simultaneous reset requests.
    const created = await db.query(
        'INSERT INTO nx2_mail_tokens(token,owner,kind,expires) VALUES(?,?,?,?) ' +
        'ON CONFLICT(owner,kind) DO UPDATE SET token=excluded.token,expires=excluded.expires ' +
        'WHERE nx2_mail_tokens.expires<=? RETURNING owner',
        [tokenHash, user.id, kind, new Date(time + 30*60000).toISOString(), new Date(time + 29*60000).toISOString()]);
    assert(created.rows.length, 'Wait 60 seconds before requesting another email', 429);
    const verify = kind === 'verify';
    const link = process.env.APP_ORIGIN + '/#' + (verify ? 'verify-email' : 'reset-password') + '/' + token;
    await deliver(db, tokenHash, {
        to: user.email,
        subject: verify ? 'Verify your VEYLQON email' : 'Reset your VEYLQON password',
        text: (verify ? 'Verify your VEYLQON email' : 'Reset your VEYLQON password') +
            ' using this link within 30 minutes.\r\n\r\n' + link +
            '\r\n\r\nIf you did not request this email, you can ignore it.'
    });
}

export async function consumeMailToken(db,token,kind){assert(typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token),'Invalid or expired link');const r=(await db.query('DELETE FROM nx2_mail_tokens WHERE token=? AND kind=? AND expires>? RETURNING owner',[digest(token),kind,now()])).rows[0];assert(r,'Invalid or expired link');return r.owner;}

// Keyed hashes prevent offline guessing of six-digit codes from leaked database rows.
export const codeHash = (owner, kind, code) => createHmac('sha256', process.env.GMAIL_CLIENT_SECRET || 'test-only').update('nova-x-otp:'+kind+':'+owner+':'+code).digest('hex');
const codeLimits = kind => kind === 'reset-code' ? 'nx2_reset_code_limits' : 'nx2_mobile_code_limits';
export async function issueMobileCode(db, user, kind='verify-code') {
    assert(mailReady(), 'Email delivery is not configured', 503);
    assert(['verify-code','reset-code'].includes(kind), 'Invalid code purpose');
    const time=Date.now(), expires=new Date(time+300000).toISOString();
    const code=String(randomInt(0,1000000)).padStart(6,'0'), hash=codeHash(user.id,kind,code);
    const table=codeLimits(kind);
    await db.transaction(async tx=>{
        const claim=await tx.query('INSERT INTO '+table+'(owner,attempts,last_sent) VALUES(?,0,?) ON CONFLICT(owner) DO UPDATE SET attempts=0,last_sent=excluded.last_sent WHERE '+table+'.last_sent IS NULL OR '+table+'.last_sent<=? RETURNING owner',[user.id,new Date(time).toISOString(),new Date(time-60000).toISOString()]);
        assert(claim.rows.length,'Wait 60 seconds before requesting another code',429);
        await tx.query('INSERT INTO nx2_mail_tokens(token,owner,kind,expires) VALUES(?,?,?,?) ON CONFLICT(owner,kind) DO UPDATE SET token=excluded.token,expires=excluded.expires',[hash,user.id,kind,expires]);
        // Invalidate any older link for the same purpose.
        await tx.query('DELETE FROM nx2_mail_tokens WHERE owner=? AND kind=?',[user.id,kind==='reset-code'?'reset':'verify']);
    });
    await deliver(db,hash,{to:user.email,subject:kind==='reset-code'?'Your VEYLQON recovery code':'Your VEYLQON verification code',text:'Your VEYLQON '+(kind==='reset-code'?'password recovery':'email verification')+' code is '+code+'. It expires in 5 minutes. Do not share this code. If you did not request this, ignore this email.'});
    return {expiresAt:expires,resendAt:new Date(time+60000).toISOString()};
}
export async function redeemCode(db,owner,kind,code,apply) {
    assert(typeof code==='string'&&/^\d{6}$/.test(code),'Enter a six-digit code');
    const table=codeLimits(kind);
    const result=await db.transaction(async tx=>{
        const count=await tx.query('UPDATE '+table+' SET attempts=attempts+1 WHERE owner=? AND attempts<5 RETURNING attempts',[owner]);
        if(!count.rows.length)return 'limited';
        const found=await tx.query('DELETE FROM nx2_mail_tokens WHERE token=? AND owner=? AND kind=? AND expires>? RETURNING owner',[codeHash(owner,kind,code),owner,kind,now()]);
        if(!found.rows.length)return 'wrong';
        await apply(tx);
        return 'ok';
    });
    assert(result!=='limited','Too many attempts. Request a new code after 60 seconds.',429);
    assert(result==='ok','Incorrect or expired verification code',400);
}
