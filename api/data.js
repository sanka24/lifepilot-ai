import { put, get, del } from '@vercel/blob';
import crypto from 'node:crypto';

async function readJson(p){try{const r=await get(p,{access:'private',useCache:false});if(!r||r.statusCode!==200)return null;return JSON.parse(await new Response(r.stream).text());}catch{return null;}}
async function writeJson(p,o){await put(p,JSON.stringify(o),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json',cacheControlMaxAge:0});}
const clean=(s,n=300)=>String(s??'').trim().slice(0,n);
const sha=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
function hashSecret(secret,salt){return crypto.scryptSync(String(secret),salt,64).toString('hex');}
function verifySecret(secret,salt,hash){try{return crypto.timingSafeEqual(Buffer.from(hashSecret(secret,salt),'hex'),Buffer.from(hash,'hex'));}catch{return false;}}
const id=()=>crypto.randomBytes(8).toString('hex');
const normMobile=r=>clean(r,15).replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'');
const userPath=uid=>`users/${uid}.json`;
const indexPath=key=>`index/${sha(key)}.json`;

async function createSession(uid){
  const token=crypto.randomBytes(32).toString('hex');
  await writeJson(`sessions/${sha(token)}.json`,{uid,exp:Date.now()+30*864e5});
  return token;
}
async function auth(req){
  const t=clean(req.headers['x-session']||'',200); if(!t)return null;
  const s=await readJson(`sessions/${sha(t)}.json`);
  if(!s||s.exp<Date.now())return null;
  const u=await readJson(userPath(s.uid)); return u?{uid:s.uid,user:u,token:t}:null;
}
function publicUser(u){return {name:u.name||'',mobile:u.mobile||'',email:u.email||'',settings:u.settings||{},plan:u.plan||'free'};}
function emptyData(u){return {...u,tasks:u.tasks||[],reminders:u.reminders||[],expenses:u.expenses||[],family:u.family||[],settings:u.settings||{language:'en',currency:'INR',timezone:'Asia/Kolkata',budget:30000,alertSound:'beep',quietFrom:'22:00',quietTo:'07:00'},plan:u.plan||'free'};}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'POST only'});
  const b=req.body||{}; const action=clean(b.action,50);
  try{
    if(action==='requestOtp'){
      const mobile=normMobile(b.mobile);
      if(!/^[6-9]\d{9}$/.test(mobile))return res.status(400).json({error:'Sahi 10-digit mobile number dalo'});
      const otp=String(crypto.randomInt(100000,1000000));
      const salt=crypto.randomBytes(16).toString('hex');
      await writeJson(`otp/${sha(mobile)}.json`,{salt,hash:hashSecret(otp,salt),exp:Date.now()+5*6e4,attempts:0,name:clean(b.name,80)});
      // DEMO ONLY: real SMS provider (MSG91/Twilio) not connected yet.
      return res.json({ok:true,demoOtp:otp,note:'DEMO OTP — real SMS launch se pehle connect hoga'});
    }
    if(action==='verifyOtp'){
      const mobile=normMobile(b.mobile), otp=clean(b.otp,10);
      const rec=await readJson(`otp/${sha(mobile)}.json`);
      if(!rec||rec.exp<Date.now())return res.status(400).json({error:'OTP expire ho gaya, dobara mangao'});
      if(rec.attempts>=5)return res.status(429).json({error:'Bahut galat try, naya OTP mangao'});
      if(!verifySecret(otp,rec.salt,rec.hash)){rec.attempts++;await writeJson(`otp/${sha(mobile)}.json`,rec);return res.status(401).json({error:'OTP galat hai'});}
      await del(`otp/${sha(mobile)}.json`).catch(()=>{});
      let idx=await readJson(indexPath('m:'+mobile)); let uid=idx?.uid;
      if(!uid){uid=id();const u=emptyData({name:rec.name||clean(b.name,80)||'LifePilot User',mobile,email:'',createdAt:Date.now()});
        await writeJson(userPath(uid),u);await writeJson(indexPath('m:'+mobile),{uid});}
      const token=await createSession(uid);
      const u=await readJson(userPath(uid));
      return res.json({ok:true,token,user:publicUser(u)});
    }
    if(action==='signupEmail'||action==='loginEmail'){
      const email=clean(b.email,120).toLowerCase(), pw=String(b.password||'');
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return res.status(400).json({error:'Sahi email dalo'});
      if(pw.length<6)return res.status(400).json({error:'Password kam se kam 6 character'});
      let idx=await readJson(indexPath('e:'+email));
      if(action==='signupEmail'){
        if(idx)return res.status(409).json({error:'Ye email pehle se registered hai, login karo'});
        const uid=id(),salt=crypto.randomBytes(16).toString('hex');
        const u=emptyData({name:clean(b.name,80)||'LifePilot User',mobile:'',email,salt,pwHash:hashSecret(pw,salt),createdAt:Date.now()});
        await writeJson(userPath(uid),u);await writeJson(indexPath('e:'+email),{uid});
        return res.json({ok:true,signup:true});
      }
      if(!idx)return res.status(401).json({error:'Email ya password galat hai'});
      const u=await readJson(userPath(idx.uid));
      if(!u||!verifySecret(pw,u.salt,u.pwHash))return res.status(401).json({error:'Email ya password galat hai'});
      const token=await createSession(idx.uid);
      return res.json({ok:true,token,user:publicUser(u)});
    }
    const a=await auth(req);
    if(!a)return res.status(401).json({error:'Login karo pehle'});
    const u=emptyData(a.user);
    const save=async()=>writeJson(userPath(a.uid),u);
    if(action==='getState')return res.json({ok:true,user:publicUser(u),tasks:u.tasks,reminders:u.reminders,expenses:u.expenses,family:u.family});
    if(action==='logout'){await del(`sessions/${sha(a.token)}.json`).catch(()=>{});return res.json({ok:true});}
    if(action==='saveTask'){
      const t={id:clean(b.id,40)||id(),title:clean(b.title,200),due:clean(b.due,40),priority:['low','medium','high'].includes(b.priority)?b.priority:'medium',category:clean(b.category,60)||'General',repeat:clean(b.repeat,20)||'none',assignee:clean(b.assignee,80),notes:clean(b.notes,500),done:!!b.done};
      if(!t.title)return res.status(400).json({error:'Task title chahiye'});
      const i=u.tasks.findIndex(x=>x.id===t.id); if(i>=0)u.tasks[i]={...u.tasks[i],...t};else u.tasks.unshift(t);
      await save();return res.json({ok:true,task:t});
    }
    if(action==='deleteTask'){u.tasks=u.tasks.filter(x=>x.id!==b.id);await save();return res.json({ok:true});}
    if(action==='toggleTask'){const t=u.tasks.find(x=>x.id===b.id);if(t)t.done=!t.done;await save();return res.json({ok:true});}
    if(action==='saveReminder'){
      const r={id:clean(b.id,40)||id(),title:clean(b.title,200),at:clean(b.at,40),repeat:clean(b.repeat,20)||'none',done:false,notifiedAt:null};
      if(!r.title||!r.at)return res.status(400).json({error:'Reminder title aur time chahiye'});
      const i=u.reminders.findIndex(x=>x.id===r.id); if(i>=0)u.reminders[i]={...u.reminders[i],...r};else u.reminders.unshift(r);
      await save();return res.json({ok:true,reminder:r});
    }
    if(action==='deleteReminder'){u.reminders=u.reminders.filter(x=>x.id!==b.id);await save();return res.json({ok:true});}
    if(action==='reminderDone'){
      const r=u.reminders.find(x=>x.id===b.id);
      if(r){ if(r.repeat&&r.repeat!=='none'){const d=new Date(r.at); if(r.repeat==='daily')d.setDate(d.getDate()+1); else if(r.repeat==='weekly')d.setDate(d.getDate()+7); else if(r.repeat==='monthly')d.setMonth(d.getMonth()+1); r.at=d.toISOString(); r.notifiedAt=null;}
        else r.done=true; }
      await save();return res.json({ok:true});
    }
    if(action==='reminderSnooze'){const r=u.reminders.find(x=>x.id===b.id);if(r){r.at=new Date(Date.now()+(Number(b.mins)||10)*6e4).toISOString();r.notifiedAt=null;r.done=false;}await save();return res.json({ok:true});}
    if(action==='markNotified'){let n=0;for(const r of u.reminders){if((b.ids||[]).includes(r.id)&&!r.notifiedAt){r.notifiedAt=Date.now();n++;}}await save();return res.json({ok:true,marked:n});}
    if(action==='saveExpense'){
      const amt=Math.round(Number(b.amount)*100);
      if(!amt||amt<=0)return res.status(400).json({error:'Sahi amount dalo'});
      const e={id:clean(b.id,40)||id(),amountPaise:amt,category:clean(b.category,60)||'Other',note:clean(b.note,200),date:clean(b.date,20)||new Date().toISOString().slice(0,10)};
      const i=u.expenses.findIndex(x=>x.id===e.id); if(i>=0)u.expenses[i]=e;else u.expenses.unshift(e);
      await save();return res.json({ok:true,expense:e});
    }
    if(action==='deleteExpense'){u.expenses=u.expenses.filter(x=>x.id!==b.id);await save();return res.json({ok:true});}
    if(action==='addFamily'){const name=clean(b.name,80);if(!name)return res.status(400).json({error:'Naam chahiye'});u.family.push({id:id(),name});await save();return res.json({ok:true,family:u.family});}
    if(action==='deleteFamily'){u.family=u.family.filter(x=>x.id!==b.id);await save();return res.json({ok:true});}
    if(action==='saveSettings'){u.settings={...u.settings,...(b.settings||{})};if(b.name)u.name=clean(b.name,80);if(b.plan)u.plan=b.plan==='premium'?'premium':'free';await save();return res.json({ok:true,user:publicUser(u)});}
    if(action==='deleteAll'){u.tasks=[];u.reminders=[];u.expenses=[];u.family=[];await save();return res.json({ok:true});}
    if(action==='deleteAccount'){
      if(u.mobile)await del(indexPath('m:'+u.mobile)).catch(()=>{});
      if(u.email)await del(indexPath('e:'+u.email)).catch(()=>{});
      await del(userPath(a.uid)).catch(()=>{});
      await del(`sessions/${sha(a.token)}.json`).catch(()=>{});
      return res.json({ok:true});
    }
    return res.status(400).json({error:'Unknown action'});
  }catch(e){console.error(e);return res.status(500).json({error:'Server error, dobara try karo'});}
}
