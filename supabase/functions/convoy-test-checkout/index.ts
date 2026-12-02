import Stripe from "npm:stripe@17.7.0";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const origin = "https://fieldnot.github.io";
const home = origin + "/afterlight/";
const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Content-Type":"application/json","Cache-Control":"no-store"};
const reply = (status:number, data:unknown) => new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response(null,{headers});
 if(req.method!=="POST") return reply(405,{message:"Use POST."});
 try {
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if(!token) return reply(401,{message:"Sign in first."});
  const {data:{user}}=await db.auth.getUser(token);
  if(!user) return reply(401,{message:"Sign in again."});
  const input=await req.json();
  const rewards=db.from("afterlight_convoy_sandbox_rewards");
  const existing=await rewards.select("gold_convoy,five_minute_speedups").eq("player_id",user.id).maybeSingle();
  if(existing.error) throw existing.error;
  if(existing.data) return reply(200,{reward:existing.data});
  const key=Deno.env.get("AFTERLIGHT_STRIPE_TEST_KEY");
  if(!key?.startsWith("sk_test_")) return reply(503,{message:"Test checkout is awaiting configuration."});
  const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient()});
  if(input.action==="start"){
   const session=await stripe.checkout.sessions.create({mode:"payment",client_reference_id:user.id,metadata:{pack:"founders_convoy_web_test"},line_items:[{quantity:1,price_data:{currency:"usd",unit_amount:499,product_data:{name:"Afterlight Founder’s Convoy – sandbox"}}}],success_url:home+"?convoy_test={CHECKOUT_SESSION_ID}",cancel_url:home});
   return reply(200,{url:session.url});
  }
  if(input.action!=="recover" || !/^cs_test_[A-Za-z0-9]+$/.test(input.session||"")) return reply(400,{message:"Invalid test session."});
  const s=await stripe.checkout.sessions.retrieve(input.session);
  if(s.livemode || s.status!=="complete" || s.payment_status!=="paid" || s.mode!=="payment" || s.amount_total!==499 || s.currency!=="usd" || s.client_reference_id!==user.id || s.metadata?.pack!=="founders_convoy_web_test") return reply(409,{message:"No completed test purchase for this player."});
  const write=await rewards.upsert({player_id:user.id,checkout_id:s.id},{onConflict:"player_id",ignoreDuplicates:true});
  if(write.error) throw write.error;
  return reply(200,{reward:{gold_convoy:true,five_minute_speedups:3}});
 } catch {return reply(502,{message:"Test checkout unavailable. Try again."});}
});