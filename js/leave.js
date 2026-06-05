// ============================================================
// js/leave.js  –  Leave Management Logic (Admin + Student)
//
// Student: apply for leave, view history, leave balance
// Admin:   see all applications, approve/reject with remarks,
//          export CSV, filter by student/status/type
// Collection: leaves
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── Constants ─────────────────────────────────────────────────
const LEAVE_QUOTA = { 'Sick Leave': 10, 'Personal Leave': 5, 'Family Emergency': 3, 'Event / Competition': 4, 'Other': 3 };
const TOTAL_QUOTA = 15;   // total leave days per semester

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let allLeaves   = [];
let tabMode     = 'all';
let unsubLeaves = null;

// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const app           = document.getElementById('app');
const backLink      = document.getElementById('back-link');
const navUser       = document.getElementById('nav-user');
const leaveList     = document.getElementById('leave-list');
const adminStatsRow = document.getElementById('admin-stats-row');
const modalOverlay  = document.getElementById('leave-modal');
const modalAlert    = document.getElementById('leave-modal-alert');
const saveBtn       = document.getElementById('leave-save-btn');

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';

  if (currentRole === 'student') {
    document.getElementById('student-btn-wrap').classList.remove('hidden');
    document.getElementById('student-tabs').classList.remove('hidden');
    document.getElementById('balance-section').classList.remove('hidden');
    document.getElementById('admin-filter-card').classList.add('hidden');
    document.getElementById('leave-subtitle').textContent = 'Your leave applications and balance.';
    // Set default dates
    const today = new Date().toLocaleDateString('en-CA');
    document.getElementById('l-from').value = today;
    document.getElementById('l-to').value   = today;
  } else {
    document.getElementById('leave-export-wrap').classList.remove('hidden');
    document.getElementById('leave-subtitle').textContent = 'Review and manage student leave applications.';
  }

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeLeaves();
});

// ── Live listener ─────────────────────────────────────────────
function subscribeLeaves() {
  let q;
  if (currentRole === 'admin') {
    q = query(collection(db, 'leaves'), orderBy('appliedAt', 'desc'));
  } else {
    q = query(collection(db, 'leaves'), where('studentId', '==', currentUser.uid), orderBy('appliedAt', 'desc'));
  }

  unsubLeaves = onSnapshot(q, snap => {
    allLeaves = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    applyFilters();
    renderStats();
    if (currentRole === 'student') renderBalance();
  }, () => {
    const q2 = currentRole === 'admin'
      ? collection(db, 'leaves')
      : query(collection(db, 'leaves'), where('studentId', '==', currentUser.uid));
    onSnapshot(q2, snap => {
      allLeaves = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.appliedAt?.seconds || 0) - (a.appliedAt?.seconds || 0));
      applyFilters(); renderStats();
      if (currentRole === 'student') renderBalance();
    });
  });
}

// ── Leave Balance (Student) ───────────────────────────────────
function renderBalance() {
  const approved = allLeaves.filter(l => l.status === 'Approved');
  const usedDays = approved.reduce((s, l) => s + (l.days || 1), 0);
  const remaining = Math.max(0, TOTAL_QUOTA - usedDays);

  document.getElementById('balance-grid').innerHTML = [
    { label: 'Total Quota', val: TOTAL_QUOTA,    color: 'var(--text-primary)' },
    { label: 'Used Days',   val: usedDays,        color: 'var(--warning)' },
    { label: 'Remaining',   val: remaining,       color: remaining > 5 ? 'var(--success)' : 'var(--danger)' },
    { label: 'Pending',     val: allLeaves.filter(l => l.status === 'Pending').length, color: 'var(--primary-light)' },
  ].map(s => `
    <div class="balance-card">
      <div class="balance-val" style="color:${s.color}">${s.val}</div>
      <div class="balance-label">${s.label}</div>
    </div>`).join('');
}

// ── Admin Stats ───────────────────────────────────────────────
function renderStats() {
  if (currentRole !== 'admin') { adminStatsRow.classList.add('hidden'); return; }
  const pending  = allLeaves.filter(l => l.status === 'Pending').length;
  const approved = allLeaves.filter(l => l.status === 'Approved').length;
  const rejected = allLeaves.filter(l => l.status === 'Rejected').length;
  adminStatsRow.innerHTML = [
    { label: 'Total',    val: allLeaves.length, color: 'var(--text-primary)' },
    { label: 'Pending',  val: pending,          color: 'var(--warning)' },
    { label: 'Approved', val: approved,         color: 'var(--success)' },
    { label: 'Rejected', val: rejected,         color: 'var(--danger)' },
  ].map(s => `
    <div class="fee-stat-card">
      <div class="fee-stat-value" style="color:${s.color}">${s.val}</div>
      <div class="fee-stat-label">${s.label}</div>
    </div>`).join('');
}

// ── Filters ───────────────────────────────────────────────────
function applyFilters() {
  const search  = (document.getElementById('l-search')?.value   || '').toLowerCase().trim();
  const statusF = document.getElementById('l-status-f')?.value  || '';
  const typeF   = document.getElementById('l-type-f')?.value    || '';

  let filtered = allLeaves.filter(l => {
    const name = (l.studentName || '').toLowerCase();
    return (!search  || name.includes(search))
        && (!statusF || l.status    === statusF)
        && (!typeF   || l.leaveType === typeF);
  });

  if (currentRole === 'student' && tabMode !== 'all') {
    filtered = filtered.filter(l => l.status.toLowerCase() === tabMode);
  }

  renderLeaves(filtered);
}

function setTab(t) {
  tabMode = t;
  document.querySelectorAll('.leave-tab').forEach((tab, i) =>
    tab.classList.toggle('active', ['all','pending','approved','rejected'][i] === t));
  applyFilters();
}

// ── Render leave cards ─────────────────────────────────────────
function renderLeaves(records) {
  if (records.length === 0) {
    leaveList.innerHTML = `<div class="card" style="text-align:center;padding:3rem;">
      <div style="font-size:2rem;margin-bottom:.75rem;">🌴</div>
      <div style="font-weight:700;">${currentRole === 'admin' ? 'No leave applications found' : 'No leave applications yet'}</div>
      <p class="text-muted text-sm mt-1">${currentRole === 'student' ? 'Click "+ Apply Leave" to submit one.' : 'Check back later.'}</p>
    </div>`;
    return;
  }

  leaveList.innerHTML = records.map(l => {
    const statusCls = { Pending: 'leave-pending', Approved: 'leave-approved', Rejected: 'leave-rejected' }[l.status] || 'leave-pending';
    const badgeCls  = { Pending: 'status-pending', Approved: 'status-approved', Rejected: 'status-rejected' }[l.status] || 'status-pending';
    const statusIcon= { Pending: '⏳', Approved: '✅', Rejected: '❌' }[l.status] || '⏳';
    const timeAgo   = formatTimeAgo(l.appliedAt?.toDate?.() || new Date());
    const days      = l.days || countDays(l.fromDate, l.toDate);

    return `
      <div class="leave-card ${statusCls}">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem;flex-wrap:wrap;margin-bottom:.75rem;">
          <div>
            ${currentRole === 'admin' ? `<div style="font-weight:800;font-size:.95rem;margin-bottom:.2rem;">${escHtml(l.studentName || '—')}</div>` : ''}
            <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;">
              <span class="leave-type-chip">${escHtml(l.leaveType)}</span>
              <span class="status-badge ${badgeCls}">${statusIcon} ${l.status}</span>
              <span style="font-size:.75rem;color:var(--text-muted);">📅 ${days} day${days !== 1 ? 's' : ''}</span>
            </div>
          </div>
          <div class="text-muted text-xs">${timeAgo}</div>
        </div>

        <div class="leave-dates" style="margin-bottom:.75rem;">
          <span>${formatDate(l.fromDate)}</span>
          <span class="arrow">→</span>
          <span>${formatDate(l.toDate)}</span>
        </div>

        ${l.reason ? `<div style="font-size:.85rem;color:var(--text-muted);line-height:1.6;margin-bottom:.75rem;">💬 ${escHtml(l.reason)}</div>` : ''}

        ${l.adminRemark ? `
          <div style="font-size:.8rem;padding:.5rem .875rem;background:var(--bg-card2);border-radius:var(--radius-xs);border:1px solid var(--border);margin-bottom:.75rem;">
            📝 Admin: ${escHtml(l.adminRemark)}
          </div>` : ''}

        <!-- Student: cancel if pending -->
        ${currentRole === 'student' && l.status === 'Pending' ? `
          <div style="text-align:right;">
            <button class="btn btn-outline btn-sm" onclick="window.leaveApp.cancelLeave('${l.id}')">✕ Cancel Application</button>
          </div>` : ''}

        <!-- Admin: approve / reject -->
        ${currentRole === 'admin' && l.status === 'Pending' ? `
          <div class="admin-action-row" style="margin:-1.25rem -1.5rem;margin-top:.875rem;">
            <input type="text" class="admin-remark-input" id="remark-${l.id}" placeholder="Remark (optional)…" />
            <button class="btn btn-success btn-sm" onclick="window.leaveApp.decide('${l.id}','Approved')">✅ Approve</button>
            <button class="btn btn-danger btn-sm"  onclick="window.leaveApp.decide('${l.id}','Rejected')">❌ Reject</button>
          </div>` : ''}
      </div>`;
  }).join('');
}

// ── Student: Apply Leave ──────────────────────────────────────
function calcDays() {
  const from = document.getElementById('l-from').value;
  const to   = document.getElementById('l-to').value;
  const preview = document.getElementById('days-preview-wrap');
  if (from && to) {
    const days = countDays(from, to);
    if (days >= 0) {
      document.getElementById('days-preview-text').textContent = `📅 ${days} day${days !== 1 ? 's' : ''} leave`;
      preview.classList.remove('hidden');
      return;
    }
  }
  preview.classList.add('hidden');
}

async function submitLeave() {
  const leaveType = document.getElementById('l-type').value;
  const from      = document.getElementById('l-from').value;
  const to        = document.getElementById('l-to').value;
  const reason    = document.getElementById('l-reason').value.trim();

  if (!from || !to) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Select from and to dates.</div>'; return; }
  if (new Date(from) > new Date(to)) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ From date must be before to date.</div>'; return; }

  const days = countDays(from, to);

  // Check balance
  const approvedDays = allLeaves.filter(l => l.status === 'Approved').reduce((s,l) => s+(l.days||1), 0);
  if (approvedDays + days > TOTAL_QUOTA) {
    modalAlert.innerHTML = `<div class="alert alert-error">⚠️ Only ${TOTAL_QUOTA - approvedDays} leave days remaining.</div>`;
    return;
  }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  try {
    await addDoc(collection(db, 'leaves'), {
      studentId:   currentUser.uid,
      studentName: currentUser.name,
      studentEmail:currentUser.email,
      leaveType, fromDate: from, toDate: to, days, reason,
      status:     'Pending',
      appliedAt:  Timestamp.now()
    });
    closeModal();
    showToast('Leave application submitted! ✅', 'success');
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = 'Submit Application';
  }
}

// ── Admin: Approve / Reject ───────────────────────────────────
async function decide(leaveId, status) {
  const remark = document.getElementById(`remark-${leaveId}`)?.value.trim() || '';
  const leave  = allLeaves.find(l => l.id === leaveId);
  if (!confirm(`${status} leave application from ${leave?.studentName}?`)) return;
  try {
    await updateDoc(doc(db, 'leaves', leaveId), {
      status,
      adminRemark:   remark,
      decidedAt:     Timestamp.now(),
      decidedBy:     currentUser.uid,
      decidedByName: currentUser.name
    });
    showToast(`Leave ${status.toLowerCase()} for ${leave?.studentName}.`, status === 'Approved' ? 'success' : 'warning');
  } catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

async function cancelLeave(id) {
  if (!confirm('Cancel this leave application?')) return;
  try { await deleteDoc(doc(db, 'leaves', id)); showToast('Application cancelled.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── CSV Export (Admin) ────────────────────────────────────────
function exportCSV() {
  const headers = ['Student','Type','From','To','Days','Reason','Status','Admin Remark','Applied On'];
  const rows = allLeaves.map(l => [
    l.studentName, l.leaveType, l.fromDate, l.toDate,
    l.days || countDays(l.fromDate, l.toDate),
    l.reason, l.status, l.adminRemark || '',
    l.appliedAt?.toDate?.()?.toLocaleDateString('en-CA') || '—'
  ]);
  const csv = [headers, ...rows].map(r => r.map(c => `"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a   = document.createElement('a');
  a.href    = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download= `leave-records-${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  showToast('CSV exported!', 'success');
}

// ── Modal ─────────────────────────────────────────────────────
function openModal()  { modalAlert.innerHTML = ''; calcDays(); modalOverlay.classList.remove('hidden'); }
function closeModal() { modalOverlay.classList.add('hidden'); }

// ── Public API ─────────────────────────────────────────────────
window.leaveApp = {
  applyFilters, setTab, calcDays,
  openModal, closeModal, submitLeave,
  decide, cancelLeave, exportCSV,
  async logout() { if (unsubLeaves) unsubLeaves(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function countDays(from, to) {
  if (!from || !to) return 1;
  const d = Math.round((new Date(to+'T00:00:00') - new Date(from+'T00:00:00')) / 86400000);
  return Math.max(1, d + 1);
}
function formatDate(s) {
  if (!s) return '—';
  return new Date(s+'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function formatTimeAgo(date) {
  const diff = Date.now() - date.getTime();
  if (diff < 60000)    return 'just now';
  if (diff < 3600000)  return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff/3600000)}h ago`;
  return `${Math.floor(diff/86400000)}d ago`;
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
