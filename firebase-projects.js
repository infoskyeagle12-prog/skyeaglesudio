/**
 * Lazy Firestore merge for the public project lists.
 *
 * Imported on demand (scroll / first interaction) so the initial page load
 * never waits on the Firebase SDK. Any failure resolves to the local
 * projects-data.js list, which is always the source of truth for rendering.
 */
import {
  getFirestore,
  collection,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { app } from "./firebase-rtdb.js";

const KEEP_LOCAL_KEYS = [
  "liveUrl", "imageUrl", "imageUrl2", "imageUrls",
  "challenge", "problem", "solution", "outcome",
  "clientName", "description", "technologies", "techStack",
  "name", "industry", "type", "category"
];

const STORY_KEYS = ["challenge", "problem", "solution", "outcome"];
const FEE_PATTERN = /PKR|\$\d|\d{1,3}k\b/i;
const PROJECTS_CACHE_KEY = "ses_portfolio_projects_v1";
const PROJECTS_CACHE_TTL_MS = 2 * 60 * 1000;

function readCachedDocs() {
  try {
    const raw = localStorage.getItem(PROJECTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.docs)) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function writeCachedDocs(docs) {
  try {
    localStorage.setItem(PROJECTS_CACHE_KEY, JSON.stringify({ ts: Date.now(), docs }));
  } catch (_) { /* ignore */ }
}

function applyDocsToLocal(localProjects, docs) {
  const local = Array.isArray(localProjects) ? localProjects : [];
  const bySlug = {};

  local.forEach((project) => {
    if (project && project.slug) bySlug[project.slug] = Object.assign({}, project);
  });

  docs.forEach(({ id, data }) => {
    const d = data || {};
    const slug = d.slug || id;

    if (d.published === false || d.hidden === true) {
      delete bySlug[slug];
      return;
    }

    const localProject = bySlug[slug] || {};
    const merged = Object.assign({}, localProject, d, {
      slug: slug,
      firestoreId: id
    });

    // Never let empty Firestore fields wipe richer local case-study data.
    KEEP_LOCAL_KEYS.forEach((key) => {
      const remoteEmpty = merged[key] === "" || merged[key] == null
        || (Array.isArray(merged[key]) && !merged[key].length);
      const localHasValue = localProject[key] !== undefined && localProject[key] !== ""
        && !(Array.isArray(localProject[key]) && !localProject[key].length);
      if (remoteEmpty && localHasValue) merged[key] = localProject[key];
    });

    // Prefer local story copy when remote still contains old fee/PKR amounts.
    STORY_KEYS.forEach((key) => {
      const remote = d[key];
      const localValue = localProject[key];
      if (localValue && remote && FEE_PATTERN.test(String(remote))) {
        merged[key] = localValue;
      } else if (merged[key] && typeof window.stripProjectPrices === "function") {
        merged[key] = window.stripProjectPrices(merged[key]);
      }
    });

    // Never surface project prices from Firestore on the public site.
    delete merged.price;
    delete merged.priceWhy;
    bySlug[slug] = merged;
  });

  const mergedList = Object.values(bySlug);
  window.projectsData = mergedList;
  return mergedList;
}

async function fetchRemoteDocs() {
  const db = getFirestore(app);
  const snapshot = await getDocs(collection(db, "portfolioProjects"));
  const docs = [];
  snapshot.forEach((doc) => {
    docs.push({ id: doc.id, data: doc.data() || {} });
  });
  writeCachedDocs(docs);
  return docs;
}

export async function mergeRemoteProjects(localProjects) {
  const local = Array.isArray(localProjects) ? localProjects : [];
  const cached = readCachedDocs();

  if (cached) {
    const merged = applyDocsToLocal(local, cached.docs);
    if (Date.now() - (cached.ts || 0) > PROJECTS_CACHE_TTL_MS) {
      fetchRemoteDocs()
        .then((docs) => applyDocsToLocal(local, docs))
        .catch(() => {});
    }
    return merged;
  }

  try {
    const docs = await fetchRemoteDocs();
    return applyDocsToLocal(local, docs);
  } catch (err) {
    return local;
  }
}
