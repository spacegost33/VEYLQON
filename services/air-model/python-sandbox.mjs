import {spawn} from 'node:child_process';
import {realpathSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const runner=fileURLToPath(new URL('./python-sandbox-runner.py',import.meta.url));
const MAX_SOURCE=19200,MAX_OUTPUT=16384,BOOT='AIR_SANDBOX_BOOT_1\n';
const probe=`import os, socket, resource, sys
assert os.getuid() != 0
assert all(not os.path.exists(p) for p in ('/workspace','/home','/root','/etc/passwd'))
assert 'VEYLQON_AIR_API_KEY' not in os.environ
assert resource.getrlimit(resource.RLIMIT_CPU)[1] <= 2
assert resource.getrlimit(resource.RLIMIT_AS)[1] <= 256*1024*1024
assert resource.getrlimit(resource.RLIMIT_NPROC)[1] <= 8
try:
    socket.socket()
    raise AssertionError('socket allowed')
except PermissionError:
    pass
try:
    os.fork()
    raise AssertionError('fork allowed')
except PermissionError:
    pass
try:
    open('/root-write-probe','w')
    raise AssertionError('root writable')
except OSError:
    pass
assert 'eth' not in open('/proc/net/dev').read()
print('AIR_SANDBOX_OK')
`;

function sandboxArgs(){
 if(process.platform!=='linux'||!['x64','arm64'].includes(process.arch)||process.getuid?.()===0)throw Error('A dedicated non-root Linux x64 or arm64 execution host is required');
 for(const p of ['/usr/bin/unshare','/usr/bin/bwrap','/usr/bin/python3',runner])if(!existsSync(p))throw Error('Install unshare, bubblewrap, system Python and libseccomp2');
 const python=realpathSync('/usr/bin/python3');
 if(!/^\/usr\/bin\/python3\.\d+$/.test(python))throw Error('Use the system Python 3 installation');
 const version=python.slice('/usr/bin/'.length);
 const libraryarch=process.arch==='x64'?'x86_64-linux-gnu':'aarch64-linux-gnu';
 const stdlib='/usr/lib/'+version;
 const libs='/lib/'+libraryarch;
 if(!existsSync(stdlib)||!existsSync(libs)||!existsSync(libs+'/libseccomp.so.2'))throw Error('Required system Python stdlib, runtime libraries or libseccomp2 are missing');
 return ['--user','--map-current-user','--net','--','/usr/bin/bwrap',
  '--unshare-user','--disable-userns','--unshare-pid','--unshare-ipc','--unshare-uts',
  '--new-session','--die-with-parent','--cap-drop','ALL',
  '--ro-bind',python,'/usr/bin/python3','--ro-bind',stdlib,stdlib,
  '--ro-bind',libs,libs,'--ro-bind-try','/lib64','/lib64',
  '--proc','/proc','--remount-ro','/proc','--dev','/dev',
  '--size','1048576','--tmpfs','/tmp','--dir','/work','--chdir','/work',
  '--ro-bind',runner,'/runner.py','--remount-ro','/',
  '--clearenv','--setenv','PATH','/usr/bin','--setenv','HOME','/tmp',
  '--','/usr/bin/python3','-I','-S','-B','-u','/runner.py'];
}
function run(args,code,{timeoutMs=6000,signal}={}){
 if(typeof code!=='string'||!code.trim()||code.length>4800||Buffer.byteLength(code)>MAX_SOURCE)throw Error('A Python draft of 1–4,800 characters is required');
 return new Promise(resolve=>{
  if(signal?.aborted)return resolve({status:'cancelled',stdout:'',stderr:'',exitCode:null});
  const child=spawn('/usr/bin/unshare',args,{stdio:['pipe','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},shell:false,detached:true});
  const out=[],err=[];let bytes=0,limited=null,finished=false;
  const kill=why=>{if(limited)return;limited=why;try{process.kill(-child.pid,'SIGKILL')}catch{}try{child.kill('SIGKILL')}catch{}};
  const abort=()=>kill('cancelled');
  const timer=setTimeout(()=>kill('timeout'),timeoutMs);
  signal?.addEventListener('abort',abort,{once:true});
  const append=(array,chunk)=>{
   const left=MAX_OUTPUT-bytes;
   if(left>0)array.push(chunk.subarray(0,left));
   bytes+=chunk.length;
   if(bytes>MAX_OUTPUT)kill('output-limit');
  };
  child.stdout.on('data',x=>append(out,x));child.stderr.on('data',x=>append(err,x));
  child.stdin.on('error',()=>{});child.stdin.end(code,'utf8');
  if(signal?.aborted)abort();
  function done(status,exitCode){
   if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
   const stdout=Buffer.concat(out).toString('utf8');
   if(!stdout.startsWith(BOOT)){
    // Drop any bwrap/setup diagnostics; these can contain private host paths.
    return resolve({status:status==='rejected'?'rejected':status==='timeout'||status==='cancelled'?status:'unavailable',exitCode:null,stdout:'',stderr:'Python sandbox did not start or compile the draft.'});
   }
   resolve({status,exitCode,stdout:stdout.slice(BOOT.length),stderr:Buffer.concat(err).toString('utf8')});
  }
  child.on('error',()=>done('unavailable',null));
  child.on('close',(code, sig)=>done(limited||(code===0?'completed':code===78?'rejected':'failed'),Number.isInteger(code)?code:null));
 });
}
// Boot probe is mandatory and actual, not just checking executables. A failed
// namespace, mount, seccomp, or resource gate disables the service.
export async function createPythonSandbox(){
 const args=sandboxArgs();
 const checked=await run(args,probe);
 if(checked.status!=='completed'||checked.stdout.trim()!=='AIR_SANDBOX_OK')throw Error('Python sandbox isolation probe failed; execution disabled');
 let active=false;
 return async (code,opts={})=>{
  if(active)return {status:'busy',stdout:'',stderr:'',exitCode:null};
  active=true;try{return await run(args,code,opts)}finally{active=false}
 };
}
