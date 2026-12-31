// Supabase Edge Function: create-employee
// Creates an employee login for the desktop app. Only admins may call it.
// The service-role key stays on Supabase's servers; it is never sent to the browser.

import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

    // 1) Who is calling? (their login token)
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData.user) return json({ error: "Not authenticated" }, 401);

    // 2) Only admins may create accounts
    const { data: prof } = await admin.from("profiles").select("role").eq("id", userData.user.id).single();
    if (!prof || prof.role !== "admin") return json({ error: "Admin only" }, 403);

    // 3) Create the employee (always role "employee")
    const body = await req.json();
    const { email, password, full_name } = body;
    if (!email || !password) return json({ error: "email and password required" }, 400);

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // they can sign in straight away
      user_metadata: { full_name: full_name ?? "" },
    });
    if (createErr) return json({ error: createErr.message }, 400);

    // 4) Profile details (v2.2) — the profile row is created by the database trigger
    const details: Record<string, unknown> = {};
    for (const k of ["designation", "supervisor_id", "phone", "work_email", "joined_on"]) {
      const v = body[k];
      if (v !== undefined && v !== "") details[k] = v;
    }
    if (Object.keys(details).length && created.user) {
      await admin.from("profiles").update({ ...details, full_name: full_name ?? "" }).eq("id", created.user.id);
    }

    return json({ ok: true, user: { id: created.user?.id, email } });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
