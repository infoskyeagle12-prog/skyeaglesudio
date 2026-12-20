/**
 * SkyEagle Studio — Contact form handler (ES module)
 * - Client-side validation with clear inline errors
 * - Honeypot spam protection
 * - Saves submission to Firebase Realtime Database (/queries)
 * - Sends email via /api/contact (Resend / Nodemailer serverless function)
 * - Success / error UI states
 * - Prefills project type from ?interest= URL param
 */
import { db, ref, push } from './firebase-rtdb.js';

const $ = (id) => document.getElementById(id);

const form = $('#contactForm');
if (!form) {
  // Mark so firebase-public.js skips its own contact binding (no form on this page)
  window.__SKY_CONTACT_HANDLED__ = true;
} else {
  window.__SKY_CONTACT_HANDLED__ = true;
  initContactForm();
}

const RATE_KEY = 'ses_last_contact_submit';
const RATE_LIMIT_MS = 30000;

function isRateLimited() {
  try {
    const last = Number(sessionStorage.getItem(RATE_KEY) || 0);
    return last && Date.now() - last < RATE_LIMIT_MS;
  } catch (_) { return false; }
}
function markSubmitted() {
  try { sessionStorage.setItem(RATE_KEY, String(Date.now())); } catch (_) { /* ignore */ }
}
function isHoneypotFilled(frm) {
  const hp = frm.querySelector('input[name="website_url"]');
  return !!(hp && String(hp.value || '').trim());
}
function isValidEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
function isValidPhone(v) { const d = (v || '').replace(/\D/g, ''); return d.length >= 6; }

function setFormStatus(el, type, text) {
  if (!el) return;
  el.textContent = text;
  el.className = 'form-status-alert ' + (type || '');
  el.setAttribute('role', 'alert');
  el.style.display = text ? 'block' : 'none';
  if (type === 'success') {
    el.style.color = '#15803d';
    el.style.background = 'rgba(21, 128, 61, 0.12)';
    el.style.border = '1px solid rgba(21, 128, 61, 0.35)';
  } else if (type === 'error') {
    el.style.color = '#ff6b6b';
    el.style.background = 'rgba(255, 80, 80, 0.1)';
    el.style.border = '1px solid rgba(255, 80, 80, 0.3)';
  } else {
    el.style.color = ''; el.style.background = ''; el.style.border = '';
  }
  el.style.padding = text ? '12px 14px' : '';
  el.style.borderRadius = '8px';
  el.style.marginBottom = text ? '16px' : '';
  el.style.fontSize = '0.9rem';
  el.style.lineHeight = '1.5';
  if (text) {
    try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { /* ignore */ }
  }
}

function initContactForm() {
  const status = $('#contactStatus');
  const btn = $('#contactSubmitBtn');

  const fields = {
    name: $('#formName'),
    email: $('#formEmail'),
    phone: $('#formPhone'),
    company: $('#formCompany'),
    projectType: $('#formProjectType'),
    budget: $('#formBudget'),
    description: $('#formDescription')
  };
  const errors = {
    name: $('#err-formName'),
    email: $('#err-formEmail'),
    phone: $('#err-formPhone'),
    projectType: $('#err-formProjectType'),
    budget: $('#err-formBudget'),
    description: $('#err-formDescription')
  };

  // ---- Prefill interest from ?interest=ai etc. ----
  (function prefillInterest() {
    try {
      const params = new URLSearchParams(window.location.search);
      const interest = params.get('interest');
      if (!interest || !fields.projectType) return;
      const map = {
        ai: 'AI Product', website: 'Website', web: 'Website', saas: 'SaaS',
        software: 'Software', mobile: 'Mobile App', app: 'Mobile App',
        seo: 'SEO', ecommerce: 'E-Commerce'
      };
      const target = map[String(interest).toLowerCase()] || interest;
      for (const opt of fields.projectType.options) {
        if (opt.value === target) { fields.projectType.value = target; break; }
      }
    } catch (_) { /* ignore */ }
  })();

  function clearErrors() {
    Object.values(errors).forEach((el) => { if (el) el.textContent = ''; });
    Object.values(fields).forEach((el) => {
      if (!el) return;
      el.classList.remove('input-error');
      el.removeAttribute('aria-invalid');
    });
    firstInvalid = null;
    if (status) { status.style.display = 'none'; status.textContent = ''; status.className = 'form-status-alert'; }
  }

  let firstInvalid = null;
  function showFieldError(name, msg) {
    const el = errors[name];
    const input = fields[name];
    if (el) el.textContent = msg;
    if (input) {
      input.classList.add('input-error');
      input.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = input;
    }
  }

  function validate() {
    clearErrors();
    let ok = true;
    const name = (fields.name.value || '').trim();
    const email = (fields.email.value || '').trim();
    const phone = (fields.phone.value || '').trim();
    const projectType = fields.projectType.value;
    const budget = fields.budget.value;
    const description = (fields.description.value || '').trim();

    if (!name) { showFieldError('name', 'Please enter your full name.'); ok = false; }
    if (!email) { showFieldError('email', 'Please enter a valid email address.'); ok = false; }
    else if (!isValidEmail(email)) { showFieldError('email', 'Please enter a valid email address.'); ok = false; }
    if (!phone) { showFieldError('phone', 'Please enter your WhatsApp / phone number.'); ok = false; }
    else if (!isValidPhone(phone)) { showFieldError('phone', 'Please enter a valid phone number.'); ok = false; }
    if (!projectType) { showFieldError('projectType', 'Please select a project type.'); ok = false; }
    if (!budget) { showFieldError('budget', 'Please select a budget range.'); ok = false; }
    if (!description) { showFieldError('description', 'Please describe your project details & scope.'); ok = false; }
    if (!ok && firstInvalid) firstInvalid.focus();
    return ok;
  }

  function setSubmitting(busy) {
    if (!btn) return;
    if (busy) {
      btn.dataset.prevLabel = btn.innerHTML;
      btn.disabled = true;
      btn.style.opacity = '0.7';
      btn.style.pointerEvents = 'none';
      const span = btn.querySelector('span');
      if (span) span.textContent = 'Sending…';
    } else {
      btn.disabled = false;
      btn.style.opacity = '';
      btn.style.pointerEvents = '';
      if (btn.dataset.prevLabel) {
        btn.innerHTML = btn.dataset.prevLabel;
        delete btn.dataset.prevLabel;
      }
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    if (honeypotFilled(form)) {
      setFormStatus(status, 'success', 'Thank you! We will be in touch shortly.');
      form.reset();
      return;
    }
    if (!validate()) return;
    if (isRateLimited()) {
      setFormStatus(status, 'error', 'Please wait a few seconds before sending another inquiry.');
      return;
    }

    const payload = {
      name: fields.name.value.trim(),
      email: fields.email.value.trim(),
      phone: fields.phone.value.trim(),
      company: (fields.company.value || '').trim(),
      service: fields.projectType.value,
      budget: fields.budget.value,
      message: fields.description.value.trim(),
      website_url: (form.querySelector('input[name="website_url"]') || {}).value || '',
      source: 'website',
      createdAt: Date.now()
    };

    const rtdbPayload = {
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      message: (payload.company ? 'Company: ' + payload.company + '\n' : '') + payload.message,
      read: false,
      createdAt: payload.createdAt,
      service: payload.service
    };

    setSubmitting(true);
    setFormStatus(status, '', '');

    let emailOk = false;
    let emailErr = null;

    // 1) Save to database (Realtime Database /queries)
    const savedToDb = push(ref(db, 'queries'), rtdbPayload)
      .then(() => true)
      .catch((err) => {
        console.warn('RTDB save failed:', err && err.message ? err.message : err);
        return false; // Non-fatal — still attempt email
      });
    await savedToDb;

    // 2) Send email via serverless function
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        emailOk = true;
      } else {
        emailErr = new Error(data.error || 'Email delivery failed');
      }
    } catch (err) {
      emailErr = err;
    }

    if (emailOk) {
      markSubmitted();
      setFormStatus(status, 'success', 'Inquiry sent! We will contact you soon.');
      form.reset();
    } else {
      const stored = await savedToDb;
      setFormStatus(
        status,
        'error',
        stored
          ? 'Your inquiry was saved, but the email notification failed. Please message us on WhatsApp or email infoskyeagle12@gmail.com to be sure.'
          : 'We could not send your inquiry automatically. Please message us on WhatsApp or email infoskyeagle12@gmail.com.'
      );
      console.error('Contact email failed:', emailErr && emailErr.message ? emailErr.message : emailErr);
    }
    setSubmitting(false);
  }, true);

  // Clear field error on user input/change
  const fieldKeys = Object.keys(fields);
  const keyOf = (el) => fieldKeys.find((k) => fields[k] === el);
  Object.values(fields).forEach((el) => {
    if (!el) return;
    const reset = () => {
      el.classList.remove('input-error');
      el.removeAttribute('aria-invalid');
      const key = keyOf(el);
      if (key && errors[key]) errors[key].textContent = '';
    };
    el.addEventListener('input', reset);
    el.addEventListener('change', reset);
  });
}
