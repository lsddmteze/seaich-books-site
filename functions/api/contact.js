/* Cloudflare Pages route for /api/contact: runs the same handler as Vercel (api/contact.js),
   which delivers through the MAILER service binding (workers/mailer). */
import handler from "../../api/contact.js";
import { adapt } from "../_lib/adapter.js";
export const onRequest = adapt(handler);
