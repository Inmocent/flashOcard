# FLashCard — Step-by-Step Setup Guide (Managed AI Proxy + Signup Webhook)

Use this guide whenever you are ready to connect **free automatic AI photo scanning** (`eng - spell - kz` & 2-column pages) for multiple users without anyone needing their own API key.

---

## Part 1: Get Your Free AI Keys ($0)

1. **Google Gemini Free Tier Key (Primary Vision Model)**
   - Go to https://aistudio.google.com/apikey
   - Sign in with your Google account and click **Create API key** (no billing/credit card required for the free tier).
   - Copy the key (`AIza...`).

2. **OpenRouter Free Key (Automatic Backup via `openrouter/free`)**
   - Go to https://openrouter.ai/keys
   - Create a free account and click **Create Key** (`sk-or-...`).
   - Used automatically by the worker if Gemini hits a rate limit (`429`) or is temporarily busy.

---

## Part 2: Deploy the Free Cloudflare Worker Proxy (Option A)

Cloudflare Workers Free Plan gives **100,000 requests/day** at **$0**.

1. **Create a free Cloudflare account** at https://dash.cloudflare.com/sign-up

2. **Log in from your project folder (`FLashCard/proxy`):**
   ```powershell
   cd proxy
   npx wrangler login
   ```
   *(A browser tab opens — click Allow.)*

3. **Upload your secret API keys safely to Cloudflare:**
   ```powershell
   npx wrangler secret put GEMINI_API_KEY
   # paste your AIza... key when prompted

   npx wrangler secret put OPENROUTER_API_KEY
   # paste your sk-or-... key when prompted (optional fallback)
   ```

4. *(Optional — Private Invite-Only Access)* **Restrict who can scan:**
   ```powershell
   npx wrangler secret put ALLOWED_EMAILS
   # enter comma-separated emails, e.g.:
   # ermek@gmail.com,friend1@gmail.com,friend2@gmail.com
   ```
   *(Skip this step if you want anyone who creates an account in the app to scan immediately.)*

5. **Deploy the Worker:**
   ```powershell
   npx wrangler deploy
   ```
   Wrangler prints your live URL, for example:
   `https://flashcard-ai-proxy.<your-subdomain>.workers.dev`

6. **Verify the Worker is online:**
   Open `https://flashcard-ai-proxy.<your-subdomain>.workers.dev` in your browser.
   You should see:
   ```json
   {
     "ok": true,
     "service": "flashcard-ai-proxy",
     "geminiConfigured": true,
     "openRouterConfigured": true
   }
   ```

---

## Part 3: Add Optional Signup Notification Webhook (Option B)

Whenever a new user registers in `AuthScreen` (Name + Email + Password), the app sends a `POST` request with:
```json
{
  "event": "flashcard_user_signup",
  "name": "Friend Name",
  "email": "friend@example.com",
  "createdAt": "2026-12-05T18:00:00.000Z"
}
```

### Easy $0 Webhook Options
- **Google Apps Script (Free, emails you or logs to Google Sheets):**
  1. Go to https://script.google.com → **New project**.
  2. Paste:
     ```javascript
     function doPost(e) {
       const data = JSON.parse(e.postData.contents);
       MailApp.sendEmail(
         Session.getActiveUser().getEmail(),
         'New FLashCard User Signup',
         `Name: ${data.name}\nEmail: ${data.email}\nTime: ${data.createdAt}`
       );
       return ContentService.createTextOutput(JSON.stringify({ ok: true }))
         .setMimeType(ContentService.MimeType.JSON);
     }
     ```
  3. Click **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*) and copy the `/exec` URL.
- **Or** use a webhook trigger URL from **n8n** / **Make.com** / **Pipedream** connected to Telegram or Discord.

---

## Part 4: Connect Both URLs to Your App

1. Copy `.env.example` to `.env` in the root folder (`FLashCard/.env`):
   ```env
   EXPO_PUBLIC_AI_PROXY_URL=https://flashcard-ai-proxy.<your-subdomain>.workers.dev
   EXPO_PUBLIC_ACCESS_WEBHOOK_URL=https://script.google.com/macros/s/YOUR_ID/exec
   ```
2. Restart Expo (`npx expo start --web` or `npm start`).
3. **Test end-to-end:**
   - Open the app → Create an account (`Name + Email + Password`).
   - Check that your webhook received the signup notification.
   - Go to **Scan photo into a new deck** → confirm the banner says **Managed Cloud AI Ready (Zero Setup)** → upload a photo of an `eng - spell - kz` page and check the Pre-Save Report.

*(You can also paste or update the Proxy URL directly inside the app under **Settings → Free AI Photo Scanner → Owner Proxy → Verify AI Connection**.)*

---

## Part 5: Scaling Later (When You Grow Beyond Friends)

- **Approve new users:** Update `ALLOWED_EMAILS` with `npx wrangler secret put ALLOWED_EMAILS` — no app rebuild needed.
- **Prevent quota abuse:** Add Cloudflare KV or D1 per-email daily scan counters inside `proxy/cloudflare-worker.js`.
- **Higher traffic:** Upgrade the server's `GEMINI_API_KEY` to pay-as-you-go or add credits on OpenRouter — users never touch settings or reinstall the app.
