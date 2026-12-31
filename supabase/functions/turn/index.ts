// Supabase Edge Function: turn
// Gives a signed-in, active employee addresses for the Cloudflare relay, so calls work between
// different networks (home Wi-Fi, mobile data). Cloudflare's first 1,000 GB a month are free.
// The key stays on Supabase's servers; the app only gets a user name and password that last a day.
//
// Secrets to set: TURN_KEY_ID and TURN_KEY_API_TOKEN (Cloudflare dashboard > Realtime > TURN Server > create a key)

import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return json({ error: "Not authenticated" }, 401);
    const { data: prof } = await admin.from("profiles").select("is_active").eq("id", data.user.id).single();
    if (!prof || prof.is_active === false) return json({ error: "Account is off" }, 403);

    const id = Deno.env.get("TURN_KEY_ID"), secret = Deno.env.get("TURN_KEY_API_TOKEN");
    if (!id || !secret) return json({ error: "Relay isn't set up" }, 503);
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (!r.ok) { console.error("cloudflare", r.status, await r.text()); return json({ error: "Relay refused" }, 502); }
    const { iceServers } = await r.json();
    return json({ iceServers });
  } catch (e) {
    console.error(e);
    return json({ error: "Relay error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
