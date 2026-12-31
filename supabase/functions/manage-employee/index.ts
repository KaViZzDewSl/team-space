// Supabase Edge Function: manage-employee
// Admin-only account changes that need the service-role key:
//   { action: "set_password", user_id, password }
//   { action: "set_email",    user_id, email }      ← same account, same chats and history; only the sign-in email changes
// The service-role key stays on Supabase's servers.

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
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData.user) return json({ error: "Not authenticated" }, 401);
    const { data: prof } = await admin.from("profiles").select("role").eq("id", userData.user.id).single();
    if (!prof || prof.role !== "admin") return json({ error: "Admin only" }, 403);

    const { action, user_id, password, email } = await req.json();
    if (!user_id) return json({ error: "user_id required" }, 400);

    if (action === "set_password") {
      if (!password || String(password).length < 8) return json({ error: "Password must be at least 8 characters." }, 400);
      const { error } = await admin.auth.admin.updateUserById(user_id, { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (action === "set_email") {
      const clean = String(email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return json({ error: "Enter a valid email address." }, 400);
      const { data: taken } = await admin.from("profiles").select("id").eq("email", clean).neq("id", user_id).maybeSingle();
      if (taken) return json({ error: "Another account already uses that email." }, 409);
      const { error } = await admin.auth.admin.updateUserById(user_id, { email: clean, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      await admin.from("profiles").update({ email: clean, updated_at: new Date().toISOString() }).eq("id", user_id);
      return json({ ok: true, email: clean });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
