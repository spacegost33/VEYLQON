import { mailReady, validMailbox } from './gmail.js';
import { assert, email, text, passwordHash, passwordMatches, secret, digest, uuid, now } from './util.js';
import { safeUser, profileFields, phone, username, profileById, issueMailToken, consumeMailToken, issueMobileCode, redeemCode } from './identity.js';
const ttl = 7 * 86400 * 1000;
export async function isAdmin(db, user) { return !!user && !!(await db.query('SELECT owner FROM nx2_admins WHERE owner=?', [user.id])).rows.length; }
export async function bootstrapAdmin(db) { const address = process.env.ADMIN_EMAIL, pass = process.env.ADMIN_BOOTSTRAP_PASSWORD; if (!address || !pass)
    return; const normalized = email(address); assert(pass.length >= 12 && pass.length <= 128, 'ADMIN_BOOTSTRAP_PASSWORD must be 12–128 characters'); let row = (await db.query('SELECT * FROM nx2_users WHERE email=?', [normalized])).rows[0]; if (!row) {
    row = { id: uuid() };
    await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)', [row.id, normalized, await passwordHash(pass), 'VEYLQON Administrator', now()]);
}
else {
    assert(await passwordMatches(pass, row.password), 'Admin bootstrap password does not match existing account', 403);
} await db.query('INSERT INTO nx2_admins(owner) VALUES(?) ON CONFLICT DO NOTHING', [row.id]); }
const registrationOpen = () => process.env.NODE_ENV === 'production' ? process.env.REGISTRATION_ENABLED === 'true' && mailReady() : process.env.REGISTRATION_ENABLED !== 'false';
function cookie(req) { return (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('nova_session='))?.slice(13) || ''; }
function setCookie(res, t, age, remember=true) { res.setHeader('Set-Cookie', `nova_session=${t}; HttpOnly; SameSite=Lax; Path=/${remember||!age?'; Max-Age='+age:''}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`); }
export function sessionToken(req) { const h=req.headers.authorization; return h===undefined ? cookie(req) : (/^Bearer ([A-Za-z0-9_-]{43})$/.exec(h)?.[1] || ''); }
export async function getUser(db, req) { const t = sessionToken(req); if (!t)
    return null; const r = await db.query('SELECT u.* FROM nx2_sessions s JOIN nx2_users u ON u.id=s.owner WHERE s.token=? AND s.expires>?', [digest(t), now()]); return safeUser(r.rows[0]); }
export async function authRoutes(ctx) {
    const { db, req, res, path, method, body, user, send } = ctx;
    if (method === 'GET' && path === '/api/session') {
        return send({ user, registration: registrationOpen(), admin: await isAdmin(db, user), emailDelivery: mailReady() });
    }
    if(method==='POST'&&path==='/api/auth/forgot'){
        const b=await body(),address=email(b.email);assert(mailReady(),'Password recovery email is not configured',503);
        const r=(await db.query('SELECT id,email FROM nx2_users WHERE email=?',[address])).rows[0];
        // Same public response for existing and absent accounts.
        if(r){try{await issueMailToken(db,r,'reset');}catch{}}
        return send({ok:true,message:'If the account exists, a recovery message will be sent.'});
    }
    if(method==='POST'&&path==='/api/auth/reset'){
        const b=await body();assert(typeof b.password==='string'&&b.password.length>=12&&b.password.length<=128&&b.password===b.confirmPassword,'Passwords must match and contain 12–128 characters');
        const hash=await passwordHash(b.password),owner=await consumeMailToken(db,b.token,'reset');
        await db.query('UPDATE nx2_users SET password=? WHERE id=?',[hash,owner]);
        await db.query('DELETE FROM nx2_sessions WHERE owner=?',[owner]);setCookie(res,'',0);return send({ok:true});
    }
    if(method==='POST'&&path==='/api/auth/recovery-code'){
        const b=await body(),address=email(b.email);assert(mailReady(),'Password recovery email is not configured',503);
        const r=(await db.query('SELECT id,email FROM nx2_users WHERE email=?',[address])).rows[0];
        if(r){try{await issueMobileCode(db,r,'reset-code')}catch{}}
        // Identical response for unknown accounts, throttling and send failures.
        return send({ok:true,message:'If the account exists, a six-digit code will be sent.',expiresIn:300,resendIn:60});
    }
    if(method==='POST'&&path==='/api/auth/reset-code'){
        const b=await body(),address=email(b.email);assert(mailReady(),'Password recovery email is not configured',503);
        assert(typeof b.password==='string'&&b.password.length>=12&&b.password.length<=128&&b.password===b.confirmPassword,'Passwords must match and contain 12–128 characters');
        const r=(await db.query('SELECT id FROM nx2_users WHERE email=?',[address])).rows[0];
        const hash=await passwordHash(b.password);
        assert(r,'Incorrect or expired verification code');
        try{await redeemCode(db,r.id,'reset-code',b.code,async tx=>{
            await tx.query('UPDATE nx2_users SET password=?,email_verified=1 WHERE id=?',[hash,r.id]);
            await tx.query('DELETE FROM nx2_sessions WHERE owner=?',[r.id]);
            await tx.query('DELETE FROM nx2_mail_tokens WHERE owner=?',[r.id]);
        });
        }catch(e){if(e.status===429)assert(false,'Incorrect or expired verification code');throw e;}
        setCookie(res,'',0);return send({ok:true});
    }
    if(method==='POST'&&path==='/api/auth/verify-code'){
        assert(user,'Sign in required',401);assert(!user.emailVerified,'Incorrect or expired verification code');
        const b=await body();
        await redeemCode(db,user.id,'verify-code',b.code,async tx=>{await tx.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[user.id]);await tx.query("DELETE FROM nx2_mail_tokens WHERE owner=? AND kind='verify'",[user.id]);});
        return send({ok:true});
    }
    if(method==='POST'&&path==='/api/auth/send-verification-code'){
        assert(user,'Sign in required',401);assert(!user.emailVerified,'Email already verified',409);
        return send({ok:true,...await issueMobileCode(db,user)});
    }
    if(method==='POST'&&path==='/api/auth/verify-email'){
        const b=await body(),owner=await consumeMailToken(db,b.token,'verify');await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[owner]);return send({ok:true});
    }
    if(method==='POST'&&path==='/api/auth/send-verification'){
        assert(user,'Sign in required',401);if(!user.emailVerified)await issueMailToken(db,user,'verify');return send({ok:true});
    }
    if(method==='POST'&&['/api/register','/api/login','/api/mobile/login','/api/mobile/register'].includes(path)){
        const mobile=path.startsWith('/api/mobile/');
        if(mobile)assert(!req.headers.origin&&!req.headers.cookie,'Mobile authentication requires a native client without browser cookies',403);
        const b=await body(),p=b.password;assert(typeof p==='string'&&p.length>=12&&p.length<=128,'Password must contain 12–128 characters');let id;
        if(path.endsWith('register')){
            assert(registrationOpen(),'Registration is closed',403);assert(process.env.NODE_ENV!=='production'||mailReady(),'Public registration requires configured verification email',503);const address=email(b.email),f=profileFields(b),name=text(b.name,80);assert(validMailbox(address),'Enter a valid email address');assert(p===b.confirmPassword,'Passwords do not match');id=uuid();
            try{await db.query('INSERT INTO nx2_users(id,email,password,name,created,username,phone,dob,gender,timezone,address,occupation,username_changed,email_required) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,address,await passwordHash(p),name,now(),f.username,f.phone,f.dob,f.gender,f.timezone,f.address,f.occupation,now(),process.env.NODE_ENV==='production'?1:0]);}
            catch(e){if(e.code==='23505'||String(e.message).includes('UNIQUE'))assert(false,'Email, username or mobile number already registered',409);throw e;}
        }else{
            const identifier=text(b.identifier??b.email,254);let col,key;
            if(identifier.includes('@')&&!identifier.startsWith('@')){col='email';key=email(identifier);}
            else if(identifier.startsWith('+')){col='phone';key=phone(identifier);}
            else{col='username';key=username(identifier);}
            const r=(await db.query('SELECT * FROM nx2_users WHERE '+col+'=?',[key])).rows[0];const valid=await passwordMatches(p,r?.password||'0'.repeat(32)+':'+'0'.repeat(128));assert(r&&valid,'Invalid login or password',401);id=r.id;
        }
        const t=secret(),remember=b.remember!==false,life=remember?ttl:86400000,device=String(req.headers['user-agent']||'Unknown device').slice(0,250),at=now();
        await db.query('DELETE FROM nx2_sessions WHERE expires<?',[at]);if(cookie(req))await db.query('DELETE FROM nx2_sessions WHERE token=?',[digest(cookie(req))]);
        await db.query('INSERT INTO nx2_sessions(token,owner,expires,created,device,public_id) VALUES(?,?,?,?,?,?)',[digest(t),id,new Date(Date.now()+life).toISOString(),at,device,uuid()]);
        await db.query('INSERT INTO nx2_login_activity(id,owner,device,created) VALUES(?,?,?,?)',[uuid(),id,device,at]);
        if(!mobile)setCookie(res,t,life/1000,remember);const u=await profileById(db,id);
        // Preserve the unverified session so the user can request a new email after a delivery error.
        let verificationSent,verification;
        if (path.endsWith('register') && mailReady()) {
            try {
                if (mobile || b.codeVerification===true) verification=await issueMobileCode(db, u);
                else await issueMailToken(db, u, 'verify');
                verificationSent = true;
            } catch {
                verificationSent = false;
                console.error('Registration verification email failed');
            }
        }
        return send(mobile ? { user: u, token: t, expires: new Date(Date.now()+life).toISOString(), verificationSent, verification } : { user: u, verificationSent, verification });
    }
    if (method === 'POST' && path === '/api/logout') {
        if (sessionToken(req))
            await db.query('DELETE FROM nx2_sessions WHERE token=?', [digest(sessionToken(req))]);
        setCookie(res, '', 0);
        return send({ ok: true });
    }
}
