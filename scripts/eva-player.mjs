// Run manually with Node 22+. Never use a service-role key.
const {EVA_EMAIL,EVA_PASSWORD,EVA_URL,EVA_PUBLIC_KEY,EVA_X,EVA_Y}=process.env;
if(!EVA_EMAIL||!EVA_PASSWORD||!EVA_URL||!EVA_PUBLIC_KEY)throw Error('Dedicated EVA account configuration required');
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(EVA_URL)||!EVA_PUBLIC_KEY.startsWith('sb_publishable_'))throw Error('Only a Supabase URL and publishable key are allowed');
let session;
async function request(path,method='GET',body,prefer){
 const response=await fetch(EVA_URL+path,{method,headers:{apikey:EVA_PUBLIC_KEY,'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session.access_token}:{}),...(prefer?{Prefer:prefer}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw=await response.text();let result;try{result=JSON.parse(raw)}catch{result=null}
 if(!response.ok)throw Error('Game request rejected ('+response.status+'): '+(result?.code||result?.error_code||'unknown'));
 return result;
}
session=await request('/auth/v1/token?grant_type=password','POST',{email:EVA_EMAIL,password:EVA_PASSWORD});
if(!session?.user?.id||!session.access_token)throw Error('EVA account not authenticated');
const owned=await request('/rest/v1/afterlight_bases?select=id,callsign,x,y&world_id=eq.1&owner_id=eq.'+encodeURIComponent(session.user.id));
let base=owned?.[0];
if(base&&base.callsign!=='EVA AI Commander')throw Error('Refusing to operate a non-EVA civilization');
if(!base){
 if(!EVA_X||!EVA_Y)throw Error('Choose spawn coordinates before creating EVA');
 const x=Number(EVA_X),y=Number(EVA_Y);
 if(![x,y].every(v=>Number.isInteger(v)&&v>=0&&v<=2047))throw Error('Invalid spawn coordinates');
 const created=await request('/rest/v1/afterlight_bases','POST',{world_id:1,callsign:'EVA AI Commander',x,y},'return=representation');
 base=created?.[0];if(!base?.id)throw Error('EVA creation not confirmed');
}
console.log('EVA AI Commander at '+base.x+','+base.y);
try{
 await request('/rest/v1/afterlight_orders','POST',{base_id:base.id},'return=minimal');
 console.log('Daily training accepted');
}catch(e){console.log('Training not accepted: '+e.message);}
const marches=await request('/rest/v1/afterlight_gathering?select=id,ready_at&base_id=eq.'+encodeURIComponent(base.id)+'&claimed_at=is.null');
for(const m of marches||[]){if(Date.parse(m.ready_at)<=Date.now()){try{await request('/rest/v1/afterlight_gathering?id=eq.'+encodeURIComponent(m.id)+'&claimed_at=is.null','PATCH',{claimed_at:new Date().toISOString()},'return=representation');console.log('Cargo collection checked');}catch(e){console.log(e.message);}}}
console.log('EVA turn complete. No purchases or player attacks attempted.');
