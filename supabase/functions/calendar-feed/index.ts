import {createClient} from 'npm:@supabase/supabase-js@2.95.0';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Cache-Control':'no-store'};
const response=(body:string,status=200,extra:Record<string,string>={})=>new Response(status===204||status===205||status===304?null:body,{status,headers:{...headers,...extra}});
const json=(body:unknown,status=200)=>response(JSON.stringify(body),status,{'Content-Type':'application/json; charset=utf-8'});
const encoder=new TextEncoder();
function hex(bytes:Uint8Array){return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function sha256(value:string){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));}
function escapeICS(value:string){return String(value).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');}
function nextDate(day:string){const dt=new Date(day+'T00:00:00Z');dt.setUTCDate(dt.getUTCDate()+1);return dt.toISOString().slice(0,10);}
function calendarDate(day:string){return day.replace(/-/g,'');}
function fold(value:string){const out:string[]=[];let line='';for(const ch of value){if(encoder.encode(line+ch).length>73){out.push(line);line=' '+ch;}else line+=ch;}out.push(line);return out.join('\r\n');}
const timezone=['BEGIN:VTIMEZONE','TZID:Europe/London','X-LIC-LOCATION:Europe/London','BEGIN:DAYLIGHT','TZOFFSETFROM:+0000','TZOFFSETTO:+0100','TZNAME:BST','DTSTART:19700329T010000','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU','END:DAYLIGHT','BEGIN:STANDARD','TZOFFSETFROM:+0100','TZOFFSETTO:+0000','TZNAME:GMT','DTSTART:19701025T020000','RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU','END:STANDARD','END:VTIMEZONE'];
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return response('',204);
 if(req.method!=='GET'&&req.method!=='POST')return response('Method not allowed',405);
 try{
  const url=Deno.env.get('SUPABASE_URL');
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)return response('Configuration unavailable',503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const requestUrl=new URL(req.url);
  const token=requestUrl.searchParams.get('token');
  if(req.method==='GET'&&token!==null){
   if(!/^[0-9a-f]{64}$/.test(token))return response('Not found',404);
   const tokenHash=await sha256(token);
   const {data:sub,error:lookupError}=await db.from('calendar_subscriptions').select('user_id').eq('token_hash',tokenHash).maybeSingle();
   if(lookupError)throw lookupError;
   if(!sub)return response('Not found',404);
   const {data:profile,error:profileError}=await db.from('profiles').select('status,role').eq('id',sub.user_id).maybeSingle();
   if(profileError)throw profileError;
   if(profile?.status!=='approved')return response('Not found',404);
   const {data:memberships,error:membershipError}=await db.from('band_memberships').select('band_id').eq('user_id',sub.user_id);
   if(membershipError)throw membershipError;
   const bandIds=[...new Set((memberships||[]).map(m=>m.band_id))];
   const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//88 Bunkspace//Personal Practice Feed//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:88 Bunkspace Practices','X-WR-TIMEZONE:Europe/London',...timezone];
   if(bandIds.length){
    const {data:bands,error:bandError}=await db.from('bands').select('id,name,archived_at').in('id',bandIds);
    if(bandError)throw bandError;
    const names=new Map((bands||[]).filter(b=>!b.archived_at).map(b=>[b.id,b.name]));
    const activeIds=[...names.keys()];
    if(activeIds.length){
     const {data:bookings,error:bookingError}=await db.from('bookings').select('id,band_id,practice_date,start_time,created_at,updated_at').in('band_id',activeIds).eq('status','confirmed').gte('practice_date',new Date(Date.now()-86400000*30).toISOString().slice(0,10)).order('practice_date',{ascending:true}).limit(2000);
     if(bookingError)throw bookingError;
     for(const b of bookings||[]){
      const date=calendarDate(b.practice_date);
      const time=String(b.start_time).replace(/:/g,'').padEnd(6,'0').slice(0,6);
      const bandName=names.get(b.band_id)||'Your band';
      const modified=(b.updated_at||b.created_at||new Date().toISOString()).replace(/[-:]/g,'').replace(/\.\d+/,'').replace(/\+00:00/,'Z');
      const created=(b.created_at||b.updated_at||new Date().toISOString()).replace(/[-:]/g,'').replace(/\.\d+/,'').replace(/\+00:00/,'Z');
      lines.push('BEGIN:VEVENT','UID:'+b.id+'@88bunkspace','DTSTAMP:'+modified,'CREATED:'+created,'LAST-MODIFIED:'+modified,'DTSTART;TZID=Europe/London:'+date+'T'+time,'DTEND;TZID=Europe/London:'+calendarDate(nextDate(b.practice_date))+'T000000','SUMMARY:'+escapeICS(bandName+' practice'),'DESCRIPTION:'+escapeICS('88 Bunkspace booking. Start: '+String(b.start_time).slice(0,5)+'. Room reserved for the rest of the day.'),'END:VEVENT');
     }
    }
   }
   // Superadmin QA events exist only in this personal feed; they never reserve the studio.
   if(profile.role==='superadmin'){
    const {data:testEvents,error:testError}=await db.from('calendar_test_events').select('id,practice_date,start_time,title,created_at').eq('user_id',sub.user_id).gte('practice_date',new Date(Date.now()-86400000*30).toISOString().slice(0,10)).limit(100);
    if(testError)throw testError;
    for(const test of testEvents||[]){
     const date=calendarDate(test.practice_date);
     const time=String(test.start_time).replace(/:/g,'').padEnd(6,'0').slice(0,6);
     const stamp=String(test.created_at).replace(/[-:]/g,'').replace(/\\.\\d+/,'').replace(/\\+00:00/,'Z');
     lines.push('BEGIN:VEVENT','UID:test-'+test.id+'@88bunkspace','DTSTAMP:'+stamp,'DTSTART;TZID=Europe/London:'+date+'T'+time,'DTEND;TZID=Europe/London:'+calendarDate(nextDate(test.practice_date))+'T000000','SUMMARY:'+escapeICS(test.title),'DESCRIPTION:'+escapeICS('Private superadmin calendar feed test only. This is not a studio booking.'),'END:VEVENT');
    }
   }
   lines.push('END:VCALENDAR');
   return response(lines.map(fold).join('\r\n')+'\r\n',200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':requestUrl.searchParams.get('download')==='1'?'attachment; filename="88-bunkspace.ics"':'inline; filename="88-bunkspace.ics"'});
  }
  const auth=req.headers.get('Authorization')||'';
  if(!auth.startsWith('Bearer '))return json({error:'Sign in required'},401);
  const {data:{user},error:userError}=await db.auth.getUser(auth.slice(7));
  if(userError||!user)return json({error:'Sign in required'},401);
  const {data:profile,error:profileError}=await db.from('profiles').select('status').eq('id',user.id).maybeSingle();
  if(profileError)throw profileError;
  if(profile?.status!=='approved')return json({error:'Account not approved'},403);
  if(req.method==='GET'){
   const {data,error}=await db.from('calendar_subscriptions').select('user_id').eq('user_id',user.id).maybeSingle();
   if(error)throw error;
   return json({enabled:Boolean(data)});
  }
  const body=await req.json().catch(()=>({}));
  if(body?.action==='disable'){
   const {error}=await db.from('calendar_subscriptions').delete().eq('user_id',user.id);
   if(error)throw error;
   return json({enabled:false});
  }
  if(body?.action!=='enable')return json({error:'Invalid action'},400);
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const raw=hex(bytes);
  const {error}=await db.from('calendar_subscriptions').upsert({user_id:user.id,token_hash:await sha256(raw),updated_at:new Date().toISOString()},{onConflict:'user_id'});
  if(error)throw error;
  return json({enabled:true,url:url+'/functions/v1/calendar-feed?token='+raw});
 }catch(error){console.error('Calendar feed failed',error);return json({error:'Calendar feed unavailable'},500);}
});
