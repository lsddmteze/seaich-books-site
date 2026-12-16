/* seaich-mailer: sends website contact messages through Cloudflare Email Service.
   It has no public address (workers_dev = false, no routes); only the seaich-books Pages project
   reaches it, through the MAILER service binding. Settings on this Worker (Cloudflare dashboard):
     CONTACT_TO    the inbox that receives messages; must be a verified Email Routing destination
     CONTACT_FROM  optional sender on an onboarded domain, default "contact@eugeneseaich.com" */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/send") return new Response("not found", { status: 404 });
    if (!env.CONTACT_TO) return new Response("CONTACT_TO not set", { status: 503 });
    let m;
    try { m = await request.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
    const s = (v, n) => String(v == null ? "" : v).slice(0, n);
    try {
      const r = await env.EMAIL.send({
        to: env.CONTACT_TO.split(",").map((x) => x.trim()).filter(Boolean),
        from: { email: env.CONTACT_FROM || "contact@eugeneseaich.com", name: "Seaich Legacy Publications" },
        replyTo: s(m.replyTo, 254) || undefined,
        subject: s(m.subject, 200) || "Website message",
        text: s(m.text, 12000),
        html: s(m.html, 40000) || undefined
      });
      return Response.json({ ok: true, id: r && r.messageId });
    } catch (e) {
      console.error("email send failed", e && e.code, e && e.message);
      return Response.json({ ok: false, code: (e && e.code) || "error" }, { status: 502 });
    }
  }
};
