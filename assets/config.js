/* Site settings — edit these, no other file needs changing.
   amazonPaperback / amazonKindle: paste the Amazon product URLs once the book is live
     (until then, buttons go to an Amazon search for the title).
   newsletterEndpoint: "/api/subscribe" sends signups to Kit through the site's own Vercel Function
     (needs KIT_API_KEY in Vercel → Settings → Environment Variables; see api/subscribe.js).
   contactEndpoint: "/api/contact" delivers contact, press and course forms by email through the site's own
     Vercel Function (needs RESEND_API_KEY and CONTACT_TO in Vercel; see api/contact.js).
   ga4: Google Analytics 4 measurement ID, e.g. "G-XXXXXXXXXX" (leave empty for no analytics). */
window.SITE_CONFIG = {
  amazonPaperback: "",
  amazonKindle: "",
  newsletterEndpoint: "/api/subscribe",
  contactEndpoint: "/api/contact",
  ga4: ""
};
