// ============================================================
// js/profile.js  –  Profile Page Logic
// Shared between student and admin roles
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut, updateProfile }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, updateDoc, collection, query, where,
  orderBy, limit, getDocs, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader    = document.getElementById('global-loader');
const app       = document.getElementById('app');
const backLink  = document.getElementById('back-link');
const logoutBtn = document.getElementById('logout-btn');
const editAlert = document.getElementById('edit-alert');

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }

  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }

  currentUser = { ...snap.data(), uid: user.uid, authUser: user };
  currentRole = currentUser.role;

  // Set back link destination
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';
  logoutBtn.addEventListener('click', async () => {
    await signOut(auth);
    window.location.href = 'login.html';
  });

  initProfile();
});

// ── Init ──────────────────────────────────────────────────────
async function initProfile() {
  loader.classList.add('hidden');
  app.classList.remove('hidden');

  // Avatar & name
  const initials = (currentUser.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  document.getElementById('profile-avatar').textContent  = initials;
  document.getElementById('profile-name').textContent    = currentUser.name || '—';
  document.getElementById('profile-email').textContent   = currentUser.email || '—';
  document.getElementById('edit-name').value             = currentUser.name  || '';

  // New academic fields
  if (currentUser.branch) {
    document.getElementById('info-branch').textContent = currentUser.branch;
    document.getElementById('edit-branch').value = currentUser.branch;
  } else { document.getElementById('info-branch-row')?.classList.add('hidden'); }
  if (currentUser.year) {
    document.getElementById('info-year').textContent = currentUser.year;
    document.getElementById('edit-year').value = currentUser.year;
  } else { document.getElementById('info-year-row')?.classList.add('hidden'); }
  if (currentUser.bio)   document.getElementById('edit-bio').value   = currentUser.bio;
  if (currentUser.phone) document.getElementById('edit-phone').value = currentUser.phone;

  // Role badge
  const roleBadge = document.getElementById('profile-role-badge');
  roleBadge.innerHTML = currentRole === 'admin'
    ? '<span class="badge badge-warning">🛡️ Admin</span>'
    : '<span class="badge badge-primary">🎓 Student</span>';

  // Details
  document.getElementById('info-role').textContent = currentRole === 'admin' ? 'Admin (Faculty)' : 'Student';

  const rollRow = document.getElementById('info-roll-row');
  if (currentRole === 'student' && currentUser.rollNumber) {
    document.getElementById('info-roll').textContent = currentUser.rollNumber;
  } else {
    rollRow.classList.add('hidden');
  }

  // Joined date
  if (currentUser.createdAt) {
    const joined = new Date(currentUser.createdAt);
    document.getElementById('info-joined').textContent =
      joined.toLocaleDateString('en-IN', { year:'numeric', month:'long', day:'numeric' });
  }

  // Attendance stats (students only)
  const statsCard = document.getElementById('stats-card');
  if (currentRole === 'student') {
    await loadStudentStats();
  } else {
    statsCard.classList.add('hidden');
  }

  // Recent activity
  await loadRecentActivity();
}

// ── Student Attendance Stats ──────────────────────────────────
async function loadStudentStats() {
  try {
    const q = query(collection(db, 'attendance'), where('userId', '==', currentUser.uid));
    const snap = await getDocs(q);
    const records = snap.docs.map(d => d.data());

    const total   = records.length;
    const present = records.filter(r => r.status === 'Present').length;
    const pct     = total === 0 ? 0 : Math.round((present / total) * 100);

    document.getElementById('ps-total').textContent   = total;
    document.getElementById('ps-present').textContent = present;
    document.getElementById('ps-pct').textContent     = `${pct}%`;
    document.getElementById('ps-pct-label').textContent = `${pct}%`;

    const fill = document.getElementById('ps-progress');
    fill.style.width = `${pct}%`;
    fill.style.background = pct >= 75
      ? 'linear-gradient(90deg, var(--success), #34d399)'
      : pct >= 50
        ? 'linear-gradient(90deg, var(--warning), #fbbf24)'
        : 'linear-gradient(90deg, var(--danger), #f87171)';
  } catch (err) {
    console.warn('Stats load error:', err.message);
  }
}

// ── Recent Activity ───────────────────────────────────────────
async function loadRecentActivity() {
  const container = document.getElementById('activity-list');
  try {
    let q;
    if (currentRole === 'student') {
      q = query(
        collection(db, 'attendance'),
        where('userId', '==', currentUser.uid),
        orderBy('timestamp', 'desc'),
        limit(8)
      );
    } else {
      // Admin: show last 8 attendance records they created/updated
      q = query(
        collection(db, 'attendance'),
        orderBy('timestamp', 'desc'),
        limit(8)
      );
    }

    const snap = await getDocs(q);
    if (snap.empty) {
      container.innerHTML = '<p class="text-muted text-center" style="padding:1rem;">No recent activity.</p>';
      return;
    }

    container.innerHTML = snap.docs.map(d => {
      const r   = d.data();
      const dot = r.status === 'Present' ? 'present' : 'absent';
      const who = currentRole === 'admin'
        ? `${escHtml(r.userName || '—')} — ` : '';
      return `
        <div class="activity-item">
          <div class="activity-dot ${dot}"></div>
          <div class="activity-info">
            <div class="activity-title">${who}${escHtml(r.subject || 'Unknown')}</div>
            <div class="activity-sub">
              <span class="badge ${r.status === 'Present' ? 'badge-success' : 'badge-danger'}" style="font-size:.68rem;">${r.status}</span>
              &nbsp;${formatDateDisplay(r.date)}
            </div>
            <div class="activity-time">${formatTimestamp(r.timestamp)}</div>
          </div>
        </div>`;
    }).join('');
  } catch (err) {
    container.innerHTML = `<p class="text-muted text-center" style="padding:1rem;">Could not load activity.</p>`;
    console.warn('Activity load error:', err.message);
  }
}

// ── Save Profile (all fields) ─────────────────────────────────
async function saveProfile() {
  const name   = document.getElementById('edit-name').value.trim();
  const branch = document.getElementById('edit-branch').value.trim();
  const year   = document.getElementById('edit-year').value;
  const bio    = document.getElementById('edit-bio').value.trim();
  const phone  = document.getElementById('edit-phone').value.trim();

  if (!name) {
    editAlert.innerHTML = '<div class="alert alert-error">⚠️ Name cannot be empty.</div>';
    return;
  }

  const btn = document.getElementById('save-profile-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="loader"></span> Saving…';
  editAlert.innerHTML = '';

  try {
    const updates = { name };
    if (branch) updates.branch = branch;
    if (year)   updates.year   = year;
    if (bio)    updates.bio    = bio;
    if (phone)  updates.phone  = phone;

    await updateDoc(doc(db, 'users', currentUser.uid), updates);
    if (currentUser.authUser) await updateProfile(currentUser.authUser, { displayName: name });

    // Update in-memory + UI
    Object.assign(currentUser, updates);
    document.getElementById('profile-name').textContent = name;
    const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    document.getElementById('profile-avatar').textContent = initials;
    if (branch) { document.getElementById('info-branch').textContent = branch; document.getElementById('info-branch-row')?.classList.remove('hidden'); }
    if (year)   { document.getElementById('info-year').textContent   = year;   document.getElementById('info-year-row')?.classList.remove('hidden'); }

    showToast('Profile updated! ✅', 'success');
    editAlert.innerHTML = '<div class="alert alert-success">✅ Profile saved successfully.</div>';
    setTimeout(() => { editAlert.innerHTML = ''; }, 3000);
  } catch (err) {
    editAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
    showToast('Failed to save profile.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Changes';
  }
}

// ── Public API ────────────────────────────────────────────────
window.profileApp = { saveProfile };

// ── Utility ───────────────────────────────────────────────────
function formatDateDisplay(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', month:'short', day:'numeric', year:'numeric' });
}
function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-IN', { dateStyle:'short', timeStyle:'short' });
}
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
