/**
 * Public-site Firebase Reviews (Cloud Firestore).
 * Collection: "reviews" (status: "pending" | "approved" | "rejected")
 * Reports collection: "reviewReports"
 *
 * Reads approved reviews from Firestore (with localStorage SWR cache for fast paint)
 * and supports submitting new reviews (status: "pending"), Like, Share, and Report.
 */
import {
  getFirestore,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  doc,
  updateDoc,
  increment,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { app } from "./firebase-rtdb.js";

const firestoreDb = getFirestore(app);
const REVIEWS_CACHE_KEY = "ses_firestore_reviews_v1";
const LIKED_KEY = "ses_liked_reviews_v1";
const RATE_LIMIT_MS = 30000;
const RATE_KEY = "ses_last_review_submit";
const PAGE_SIZE = 6;

function $(id) {
  return document.getElementById(id);
}

function isRateLimited() {
  try {
    const last = Number(sessionStorage.getItem(RATE_KEY) || 0);
    return last && Date.now() - last < RATE_LIMIT_MS;
  } catch (_) {
    return false;
  }
}

function markSubmitted() {
  try {
    sessionStorage.setItem(RATE_KEY, String(Date.now()));
  } catch (_) { /* ignore */ }
}

function getLikedIds() {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function addLikedId(id) {
  try {
    const list = getLikedIds();
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem(LIKED_KEY, JSON.stringify(list));
    }
  } catch (_) { /* ignore */ }
}

function isHoneypotFilled(form) {
  const hp = form.querySelector('input[name="website_url"], input.hp-field');
  return !!(hp && String(hp.value || "").trim());
}

function setFormStatus(el, type, text) {
  if (!el) return;
  el.textContent = text;
  el.className = "form-status-alert " + (type || "");
  el.setAttribute("role", "alert");
  el.style.display = text ? "block" : "none";
  if (type === "success") {
    el.style.color = "#4ade80";
    el.style.background = "rgba(21, 128, 61, 0.16)";
    el.style.border = "1px solid rgba(74, 222, 128, 0.35)";
  } else if (type === "error") {
    el.style.color = "#ff6b6b";
    el.style.background = "rgba(255, 80, 80, 0.12)";
    el.style.border = "1px solid rgba(255, 80, 80, 0.35)";
  }
  if (text) {
    try { el.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (_) { /* ignore */ }
  }
}

function ensureStatusBox(form) {
  let box = $("formAlertBox") || (form.parentElement && form.parentElement.querySelector(".form-status-alert"));
  if (!box) {
    box = document.createElement("div");
    box.className = "form-status-alert";
    box.style.display = "none";
    form.parentElement.insertBefore(box, form);
  }
  return box;
}

function ensureHoneypot(form) {
  if (form.querySelector('input[name="website_url"]')) return;
  const wrap = document.createElement("div");
  wrap.setAttribute("aria-hidden", "true");
  wrap.style.cssText = "position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden;";
  const input = document.createElement("input");
  input.type = "text";
  input.name = "website_url";
  input.className = "hp-field";
  input.tabIndex = -1;
  input.autocomplete = "off";
  wrap.appendChild(input);
  form.appendChild(wrap);
}

function setSubmitting(btn, busy, label) {
  if (!btn) return;
  if (busy) {
    btn.dataset.prevLabel = btn.innerHTML;
    btn.disabled = true;
    btn.style.opacity = "0.7";
    btn.style.pointerEvents = "none";
    const span = btn.querySelector("span");
    if (span) span.textContent = label || "Sending…";
    else btn.textContent = label || "Sending…";
  } else {
    btn.disabled = false;
    btn.style.opacity = "";
    btn.style.pointerEvents = "";
    if (btn.dataset.prevLabel) {
      btn.innerHTML = btn.dataset.prevLabel;
      delete btn.dataset.prevLabel;
    }
  }
}

function toMillis(val) {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (val.seconds) return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatDate(ms) {
  if (!ms) return "";
  try {
    return new Date(ms).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  } catch (_) {
    return "";
  }
}

function starsText(rating) {
  const n = Math.min(5, Math.max(0, Number(rating) || 0));
  return "★".repeat(n) + "☆".repeat(5 - n);
}

function readCachedReviews() {
  try {
    const raw = localStorage.getItem(REVIEWS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function writeCachedReviews(rows) {
  try {
    localStorage.setItem(REVIEWS_CACHE_KEY, JSON.stringify(rows));
  } catch (_) { /* ignore */ }
}

let approvedFetchPromise = null;
async function fetchApprovedReviews() {
  if (!approvedFetchPromise) {
    approvedFetchPromise = (async () => {
      try {
        const q = query(collection(firestoreDb, "reviews"), where("status", "==", "approved"));
        const snap = await getDocs(q);
        const rows = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          rows.push({
            id: d.id,
            name: data.name || "Client",
            company: data.company || "",
            role: data.role || "",
            project: data.project || "",
            rating: Number(data.rating) || 5,
            review: data.review || data.message || "",
            likes: Number(data.likes) || 0,
            reports: Number(data.reports) || 0,
            createdAtMs: toMillis(data.createdAt)
          });
        });
        rows.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        writeCachedReviews(rows);
        return rows;
      } finally {
        approvedFetchPromise = null;
      }
    })();
  }
  return approvedFetchPromise;
}

function loadApprovedReviews(onData, onError) {
  const cached = readCachedReviews();
  const cachedJson = cached ? JSON.stringify(cached) : null;
  if (cached && cached.length) {
    onData(cached);
  }
  fetchApprovedReviews()
    .then((fresh) => {
      if (!cached || JSON.stringify(fresh) !== cachedJson) {
        onData(fresh);
      }
    })
    .catch((err) => {
      if (!cached && typeof onError === "function") {
        onError(err);
      }
    });
}

function emptyState(container, text) {
  const empty = document.createElement("div");
  empty.className = "no-leads-placeholder";
  empty.style.cssText = "text-align:center; grid-column:1/-1; padding:30px 0; color:#9aa6b2; font-size:0.95rem;";
  empty.textContent = text;
  container.appendChild(empty);
}

function renderReviewCard(container, review, options) {
  options = options || {};
  const card = document.createElement("div");
  card.className = options.home ? "review-card tilt-3d" : "review-card";
  card.id = "review-" + review.id;

  const name = String(review.name || "Client");
  const message = String(review.review || review.message || "");
  const rating = Number(review.rating) || 5;
  const initial = name.charAt(0).toUpperCase();
  const roleParts = [review.role, review.company].filter(Boolean).join(" · ");

  const header = document.createElement("div");
  header.className = "review-card-header";

  const avatar = document.createElement("div");
  avatar.className = "reviewer-avatar";
  avatar.textContent = initial;

  const info = document.createElement("div");
  info.className = "reviewer-info";
  const h3 = document.createElement("h3");
  h3.textContent = name;
  info.appendChild(h3);

  if (roleParts) {
    const roleEl = document.createElement("div");
    roleEl.className = "role-company";
    roleEl.textContent = roleParts;
    info.appendChild(roleEl);
  }

  header.appendChild(avatar);
  header.appendChild(info);
  card.appendChild(header);

  const ratingRow = document.createElement("div");
  ratingRow.className = "review-rating-row";
  const stars = document.createElement("div");
  stars.className = "card-stars";
  stars.textContent = starsText(rating);
  stars.style.color = "#ffd700";
  stars.style.letterSpacing = "2px";
  ratingRow.appendChild(stars);

  if (review.project) {
    const tag = document.createElement("span");
    tag.className = "card-project-tag";
    tag.textContent = review.project;
    ratingRow.appendChild(tag);
  }
  card.appendChild(ratingRow);

  const body = document.createElement("div");
  body.className = "review-card-body";
  const p = document.createElement("p");
  p.textContent = message ? '"' + message + '"' : "";
  body.appendChild(p);
  card.appendChild(body);

  if (!options.home) {
    const footer = document.createElement("div");
    footer.className = "review-card-footer";

    const dateSpan = document.createElement("span");
    dateSpan.textContent = formatDate(review.createdAtMs) || "Verified Client";

    const actions = document.createElement("div");
    actions.className = "review-actions-row";

    const likedIds = getLikedIds();
    const isLiked = likedIds.includes(review.id);

    const likeBtn = document.createElement("button");
    likeBtn.type = "button";
    likeBtn.className = "review-action-btn" + (isLiked ? " liked" : "");
    likeBtn.setAttribute("aria-label", "Like review");
    likeBtn.innerHTML = `<i class="fas fa-thumbs-up" aria-hidden="true"></i> <span class="like-count">${Number(review.likes) || 0}</span>`;
    likeBtn.addEventListener("click", async () => {
      if (getLikedIds().includes(review.id)) return;
      addLikedId(review.id);
      likeBtn.classList.add("liked");
      const countEl = likeBtn.querySelector(".like-count");
      const nextCount = (Number(review.likes) || 0) + 1;
      review.likes = nextCount;
      if (countEl) countEl.textContent = String(nextCount);
      try {
        await updateDoc(doc(firestoreDb, "reviews", review.id), {
          likes: increment(1)
        });
      } catch (err) {
        console.warn("Like update failed:", err && err.message ? err.message : err);
      }
    });

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.className = "review-action-btn";
    shareBtn.setAttribute("aria-label", "Share review");
    shareBtn.innerHTML = `<i class="fas fa-share-nodes" aria-hidden="true"></i> <span>Share</span>`;
    shareBtn.addEventListener("click", async () => {
      const shareUrl = `${window.location.origin}/reviews#review-${review.id}`;
      const shareData = {
        title: `SkyEagle Studio Review by ${name}`,
        text: `"${message}" — ${name}`,
        url: shareUrl
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
          return;
        } catch (_) { /* fallback to clipboard */ }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        const span = shareBtn.querySelector("span");
        if (span) {
          span.textContent = "Copied!";
          setTimeout(() => { span.textContent = "Share"; }, 2000);
        }
      } catch (_) {
        window.prompt("Copy review link:", shareUrl);
      }
    });

    const reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.className = "review-action-btn";
    reportBtn.setAttribute("aria-label", "Report review");
    reportBtn.innerHTML = `<i class="fas fa-flag" aria-hidden="true"></i> <span>Report</span>`;
    reportBtn.addEventListener("click", () => {
      const modal = $("reportReviewModal");
      const idInput = $("reportReviewId");
      if (idInput) idInput.value = review.id;
      if (modal) modal.classList.add("active");
    });

    actions.appendChild(likeBtn);
    actions.appendChild(shareBtn);
    actions.appendChild(reportBtn);
    footer.appendChild(dateSpan);
    footer.appendChild(actions);
    card.appendChild(footer);
  }

  container.appendChild(card);
}

/* ---------- Submit Review Form -> Firestore "reviews" (status: "pending") ---------- */
function initReviewForm() {
  const form = $("clientReviewForm") || $("reviewForm");
  if (!form || form.dataset.firestoreBound === "true") return;
  form.dataset.firestoreBound = "true";
  ensureHoneypot(form);
  const status = ensureStatusBox(form);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const name = ($("reviewName") && $("reviewName").value || "").trim();
    const email = ($("reviewEmail") && $("reviewEmail").value || "").trim();
    const company = ($("reviewCompany") && $("reviewCompany").value || "").trim();
    const role = ($("reviewRole") && $("reviewRole").value || "").trim();
    const project = ($("reviewProject") && $("reviewProject").value || "").trim();
    const projectSlug = ($("reviewProjectSlug") && $("reviewProjectSlug").value || "").trim();
    const rating = parseInt(($("reviewRatingInput") && $("reviewRatingInput").value) || "5", 10);
    const message = ($("reviewText") && $("reviewText").value || "").trim();
    const btn = form.querySelector('button[type="submit"]');

    setFormStatus(status, "", "");

    if (isHoneypotFilled(form)) {
      setFormStatus(status, "success", "Thank you! Your review has been submitted and is pending admin approval.");
      form.reset();
      return;
    }

    if (!name || !message) {
      setFormStatus(status, "error", "Please enter your name and review description.");
      return;
    }
    if (!rating || rating < 1 || rating > 5) {
      setFormStatus(status, "error", "Please select a star rating from 1 to 5.");
      return;
    }
    if (isRateLimited()) {
      setFormStatus(status, "error", "Please wait a few seconds before submitting another review.");
      return;
    }

    setSubmitting(btn, true, "Submitting…");
    try {
      await addDoc(collection(firestoreDb, "reviews"), {
        name,
        email,
        company,
        role,
        project,
        projectSlug,
        rating,
        review: message,
        status: "pending",
        likes: 0,
        reports: 0,
        createdAt: serverTimestamp()
      });
      markSubmitted();
      setFormStatus(status, "success", "Thank you! Your review has been submitted with status 'pending' and will appear once approved by an admin.");
      form.reset();
      ensureHoneypot(form);
      const ratingInput = $("reviewRatingInput");
      if (ratingInput) ratingInput.value = "5";
      document.querySelectorAll("#starsSelector .fa-star").forEach((s) => s.classList.add("active"));
    } catch (err) {
      console.error("Review submission error:", err);
      setFormStatus(status, "error", "Could not submit review right now. Please try again shortly.");
    } finally {
      setSubmitting(btn, false);
    }
  }, true);
}

/* ---------- Report Review Modal ---------- */
function initReportModal() {
  window.closeReportModal = function () {
    const modal = $("reportReviewModal");
    if (modal) modal.classList.remove("active");
  };

  const reportForm = $("submitReportForm");
  if (!reportForm || reportForm.dataset.firestoreBound === "true") return;
  reportForm.dataset.firestoreBound = "true";

  reportForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const reviewId = ($("reportReviewId") && $("reportReviewId").value || "").trim();
    const reason = ($("reportReason") && $("reportReason").value || "other").trim();
    const message = ($("reportMessage") && $("reportMessage").value || "").trim();
    const btn = reportForm.querySelector('button[type="submit"]');
    if (!reviewId) return;

    setSubmitting(btn, true, "Sending…");
    try {
      await addDoc(collection(firestoreDb, "reviewReports"), {
        reviewId,
        reason,
        message,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(firestoreDb, "reviews", reviewId), {
        reports: increment(1)
      });
      reportForm.reset();
      window.closeReportModal();
      alert("Thank you. This review has been reported to our moderation team.");
    } catch (err) {
      console.error("Report failed:", err);
      alert("Could not submit report right now. Please try again.");
    } finally {
      setSubmitting(btn, false);
    }
  });
}

/* ---------- Approved Reviews List (reviews.html) ---------- */
function initApprovedReviewsList() {
  const wrapper = $("reviewsWrapper");
  if (!wrapper || wrapper.dataset.firestoreBound === "true") return;
  wrapper.dataset.firestoreBound = "true";

  const avgEl = $("avgRatingVal");
  const totalEl = $("totalReviewsVal");
  const starsEl = $("avgRatingStars");
  const loadMoreWrapper = $("loadMoreBtnWrapper");
  const loadMoreBtn = $("loadMoreReviewsBtn");

  let allReviews = [];
  let visibleCount = PAGE_SIZE;

  function paint(list) {
    allReviews = list;
    wrapper.textContent = "";

    if (!list.length) {
      emptyState(wrapper, "No approved reviews yet. Be the first to share your experience below!");
      if (totalEl) totalEl.textContent = "0";
      if (avgEl) avgEl.textContent = "0.0";
      if (starsEl) starsEl.textContent = "☆☆☆☆☆";
      if (loadMoreWrapper) loadMoreWrapper.style.display = "none";
      return;
    }

    if (totalEl) totalEl.textContent = String(list.length);
    if (avgEl) {
      const avg = list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / list.length;
      avgEl.textContent = avg.toFixed(1);
      if (starsEl) starsEl.textContent = starsText(Math.round(avg));
    }

    const sortSelect = $("reviewSortSelect");
    const rule = sortSelect ? sortSelect.value : "newest";
    const sorted = list.slice();
    if (rule === "highest") {
      sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.createdAtMs || 0) - (a.createdAtMs || 0));
    } else if (rule === "lowest") {
      sorted.sort((a, b) => (a.rating || 0) - (b.rating || 0) || (b.createdAtMs || 0) - (a.createdAtMs || 0));
    } else {
      sorted.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    }

    sorted.slice(0, visibleCount).forEach((r) => renderReviewCard(wrapper, r, { home: false }));

    if (loadMoreWrapper) {
      loadMoreWrapper.style.display = sorted.length > visibleCount ? "block" : "none";
    }
  }

  loadApprovedReviews(
    (list) => paint(list),
    (err) => {
      console.error("Approved reviews load failed:", err && err.message ? err.message : err);
      wrapper.textContent = "";
      emptyState(wrapper, "Reviews could not be loaded right now.");
    }
  );

  const sortSelect = $("reviewSortSelect");
  if (sortSelect && !sortSelect.dataset.firestoreBound) {
    sortSelect.dataset.firestoreBound = "true";
    sortSelect.addEventListener("change", () => {
      visibleCount = PAGE_SIZE;
      paint(allReviews);
    });
  }

  if (loadMoreBtn && !loadMoreBtn.dataset.firestoreBound) {
    loadMoreBtn.dataset.firestoreBound = "true";
    loadMoreBtn.addEventListener("click", () => {
      visibleCount += PAGE_SIZE;
      paint(allReviews);
    });
  }
}

/* ---------- Home Reviews Preview (index.html) ---------- */
function initHomeReviews() {
  const home = $("homeReviewsWrapper");
  if (!home || home.dataset.firestoreBound === "true") return;
  home.dataset.firestoreBound = "true";

  loadApprovedReviews(
    (rows) => {
      const list = rows.slice(0, 3);
      home.textContent = "";
      if (!list.length) {
        emptyState(home, "No approved reviews yet. Be the first to share your feedback!");
        return;
      }
      list.forEach((r) => renderReviewCard(home, r, { home: true }));
    },
    (err) => {
      console.error("Home reviews load failed:", err && err.message ? err.message : err);
      home.textContent = "";
      emptyState(home, "Reviews could not be loaded right now.");
    }
  );
}

function boot() {
  initReviewForm();
  initReportModal();
  initApprovedReviewsList();
  initHomeReviews();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}

window.__SKY_RTDB_FORMS__ = true;
window.__SKY_FIRESTORE_REVIEWS__ = true;
