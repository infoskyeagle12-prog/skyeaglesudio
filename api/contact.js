/**
 * SkyEagle Studio — /api/contact
 * Vercel serverless function.
 * Receives contact inquiry JSON, sends an email (Resend primary, Nodemailer SMTP fallback),
 * and returns a JSON response.
 *
 * Environment variables to set in Vercel:
 *   RESEND_API_KEY   (recommended) — from https://resend.com
 *   RESEND_FROM      e.g. "SkyEagle Studio <onboarding@resend.dev>"
 *   CONTACT_TO       e.g. "infoskyeagle12@gmail.com"
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS  (optional Nodemailer fallback)
 */
export default async function handler(req, res) {
  // CORS for the frontend origin
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const {
    name,
    email,
    phone,
    company,
    service,
    budget,
    message,
    website_url,
    source = 'website',
    createdAt = new Date().toISOString()
  } = req.body || {};

  // Honeypot: if a bot filled the hidden field, pretend success and do nothing.
  if (website_url && String(website_url).trim()) {
    res.status(200).json({ ok: true, message: 'Inquiry sent' });
    return;
  }

  // Basic server-side validation
  if (!name || !email || !phone || !service || !budget || !message) {
    res.status(400).json({ ok: false, error: 'Missing required fields' });
    return;
  }

  // Length caps (also prevents header/mail-bomb abuse)
  const tooLong =
    String(name).length > 120 ||
    String(email).length > 200 ||
    String(phone).length > 40 ||
    String(company || '').length > 160 ||
    String(service).length > 80 ||
    String(budget).length > 80 ||
    String(message).length > 5000;
  if (tooLong) {
    res.status(400).json({ ok: false, error: 'One or more fields are too long' });
    return;
  }

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(email)) {
    res.status(400).json({ ok: false, error: 'Invalid email address' });
    return;
  }

  // Strip CR/LF so nothing can inject extra mail headers
  const oneLine = (v) => String(v || '').replace(/[\r\n]+/g, ' ').trim();
  const safeName = oneLine(name);
  const safeEmail = oneLine(email);
  const safePhone = oneLine(phone);
  const safeCompany = oneLine(company);
  const safeService = oneLine(service).slice(0, 80);
  const safeBudget = oneLine(budget);
  const safeSource = oneLine(source);
  const safeMessage = String(message).replace(/\r\n/g, '\n').trim();

  const to = process.env.CONTACT_TO || 'infoskyeagle12@gmail.com';
  const from = process.env.RESEND_FROM || 'SkyEagle Studio <onboarding@resend.dev>';
  const subject = `New project inquiry from SkyEagle Studio — ${safeService}`;

  const textBody = `New inquiry from SkyEagle Studio website

Name: ${safeName}
Email: ${safeEmail}
Phone/WhatsApp: ${safePhone}
Company: ${safeCompany || '(not provided)'}
Project type: ${safeService}
Budget: ${safeBudget}
Source: ${safeSource}
Submitted at: ${createdAt}

Project details & scope:
${safeMessage}

---
Reply directly to: ${safeEmail}`;

  const htmlBody = `
    <div style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #111;">
      <h2 style="color:#00f0ff; margin-bottom: 12px;">New project inquiry</h2>
      <p style="margin: 0 0 16px 0;">SkyEagle Studio website contact form</p>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Name</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeName)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Email</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeEmail)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Phone / WhatsApp</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safePhone)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Company</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeCompany || '(not provided)')}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Project type</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeService)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Budget</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeBudget)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Source</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(safeSource)}</td></tr>
        <tr><td style="padding:6px 8px; border-bottom:1px solid #eee; font-weight:600; color:#00f0ff;">Submitted at</td><td style="padding:6px 8px; border-bottom:1px solid #eee;">${escapeHtml(createdAt)}</td></tr>
      </table>
      <div style="font-weight:600; color:#00f0ff; margin-bottom:6px;">Project details &amp; scope:</div>
      <div style="background:#f5f5f5; padding:14px; border-radius:8px; white-space: pre-wrap; font-family: inherit;">${escapeHtml(safeMessage)}</div>
      <p style="margin-top:20px; font-size:0.9rem; color:#666;">Reply directly to: <a href="mailto:${escapeHtml(safeEmail)}">${escapeHtml(safeEmail)}</a></p>
    </div>
  `;

  let sent = false;
  let sendError = null;

  // --- Primary: Resend ---
  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text: textBody,
          html: htmlBody,
          reply_to: safeEmail
        })
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.ok) {
        sent = true;
      } else {
        sendError = new Error('Resend: ' + (json.error && json.error.message ? json.error.message : resp.status));
      }
    } catch (err) {
      sendError = err;
    }
  }

  // --- Fallback: Nodemailer SMTP ---
  if (!sent && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      // Dynamic import to avoid hard dependency when unused
      const { createTransport } = await import('nodemailer');
      const transport = createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: (process.env.SMTP_SECURE === 'true'),
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });
      await transport.sendMail({
        from,
        to,
        subject,
        text: textBody,
        html: htmlBody,
        replyTo: safeEmail
      });
      sent = true;
    } catch (err) {
      sendError = err;
    }
  }

  if (sent) {
    res.status(200).json({ ok: true, message: 'Inquiry sent' });
  } else {
    console.error('Contact email failed:', sendError && sendError.message ? sendError.message : sendError);
    res.status(502).json({ ok: false, error: 'Email delivery failed. Please try WhatsApp.' });
  }
}

function escapeHtml(unsafe) {
  if (unsafe == null) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
