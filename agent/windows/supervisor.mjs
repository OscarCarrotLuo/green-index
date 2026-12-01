import {spawn} from 'node:child_process';
import {mkdirSync,openSync,closeSync,statSync,renameSync,writeFileSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url)),state=resolve(root,'.atlas-state');
mkdirSync(state,{recursive:true});
const lock=resolve(state,'supervisor.pid');
if(existsSync(lock)){
 const pid=Number(readFileSync(lock,'utf8').trim());let alive=false;
 if(pid>0){try{process.kill(pid,0);alive=true}catch{}}
 if(alive){console.log('Ask Atlas supervisor is already running.');process.exit(0)}
}
writeFileSync(lock,String(process.pid),{mode:0o600});
let child,timer,stopping=false,delay=3000;
const log=resolve(state,'service.log');
function rotate(){
 if(existsSync(log)&&statSync(log).size>5*1024*1024){
  const previous=log+'.1';if(existsSync(previous))rmSync(previous);renameSync(log,previous);
 }
}
function start(){
 if(stopping)return;rotate();
 const fd=openSync(log,'a',0o600),started=Date.now();
 child=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{cwd:root,windowsHide:true,stdio:['ignore',fd,fd]});
 closeSync(fd);
 writeFileSync(resolve(state,'service-pid.json'),JSON.stringify({supervisorPid:process.pid,serverPid:child.pid??null,startedAt:new Date().toISOString()})+'\n');
 child.once('error',error=>writeFileSync(log,JSON.stringify({event:'spawn_error',code:error.code??'unknown'})+'\n',{flag:'a'}));
 child.once('close',()=>{
  if(stopping)return;
  if(Date.now()-started>60000)delay=3000;else delay=Math.min(60000,delay*2);
  timer=setTimeout(start,delay);
 });
}
function stop(){if(stopping)return;stopping=true;clearTimeout(timer);child?.kill();if(existsSync(lock)&&readFileSync(lock,'utf8').trim()===String(process.pid))rmSync(lock);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);process.on('exit',stop);
start();

