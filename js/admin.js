// ============================================================
// js/admin.js  –  Admin Dashboard Logic v2.0
// New: CSV export, Analytics charts (Chart.js), student detail
//      modal, send-notification, status filter, toast system
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, query, where, orderBy,
  onSnapshot, getDocs, addDoc, updateDoc, deleteDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader          = document.getElementById('global-loader');
const app             = document.getElementById('app');
const recordsTbody    = document.getElementById('records-tbody');
const studentsTbody   = document.getElementById('students-tbody');
const recordsCount    = document.getElementById('records-count');
const adminNameLabel  = document.getElementById('admin-name-label');
const modalOverlay    = document.getElementById('attendance-modal');
const modalAlert      = document.getElementById('modal-alert');
const modalTitle      = document.getElementById('modal-title');
const modalSaveBtn    = document.getElementById('modal-save-btn');
const studentSelectEl = document.getElementById('modal-student');
const studentSelectGrp= document.getElementById('student-select-group');

// Session UI
const sessionBadge    = document.getElementById('session-badge');
const sessionDot      = document.getElementById('session-dot');
const sessionLabel    = document.getElementById('session-label');
const sessionMeta     = document.getElementById('session-meta');
const sessionStartForm= document.getElementById('session-start-form');
const sessionStopRow  = document.getElementById('session-stop-row');
const btnStart        = document.getElementById('btn-start-session');
const btnStop         = document.getElementById('btn-stop-session');

// Stats
const statStudents  = document.getElementById('stat-students');
const statToday     = document.getElementById('stat-today');
const statTotalRec  = document.getElementById('stat-total-records');
const statAvgPct    = document.getElementById('stat-avg-pct');

// ── State ─────────────────────────────────────────────────────
let allRecords   = [];
let allStudents  = {};      // { uid: { name, email, rollNumber } }
let currentAdmin = null;
let editingDocId = null;
let currentMode  = 'create';
let unsubAttendance = null;
let unsubStudents   = null;
let unsubSession    = null;
let chartSubject = null;
let chartWeekly  = null;

// Notification modal state
let notifTargetUid   = null;
let notifTargetName  = null;

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists() || snap.data().role !== 'admin') {
    await signOut(auth); window.location.href = 'login.html'; return;
  }
  currentAdmin = { uid: user.uid, ...snap.data() };
  adminNameLabel.textContent = `👋 ${currentAdmin.name}`;
  initDashboard();
});

// ── Init ──────────────────────────────────────────────────────
function initDashboard() {
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  document.getElementById('session-date').value = todayString();
  subscribeStudents();
  subscribeSession();
  subscribeAttendance();
}

// ═══════════════════════════════════════════════════════
//  LIVE STUDENTS LISTENER
// ═══════════════════════════════════════════════════════
function subscribeStudents() {
  const q = query(collection(db, 'users'), where('role', '==', 'student'));
  unsubStudents = onSnapshot(q, snap => {
    allStudents = {};
    snap.forEach(d => {
      allStudents[d.id] = {
        name:       d.data().name,
        email:      d.data().email,
        rollNumber: d.data().rollNumber || '—'
      };
    });
    allStudents = Object.fromEntries(
      Object.entries(allStudents).sort((a, b) => a[1].name.localeCompare(b[1].name))
    );
    statStudents.textContent = snap.size;
    populateStudentDropdown();
    renderStudentsTab();
    renderAnalytics();
  });
}

function populateStudentDropdown() {
  const opts = Object.entries(allStudents)
    .map(([uid, s]) => `<option value="${uid}">${escHtml(s.name)} — ${escHtml(s.email)}</option>`)
    .join('');
  studentSelectEl.innerHTML = opts || '<option value="">No students registered yet</option>';
}

// ═══════════════════════════════════════════════════════
//  SESSION CONTROL
// ═══════════════════════════════════════════════════════
const SESSION_DOC = doc(db, 'settings', 'attendanceSession');

function subscribeSession() {
  unsubSession = onSnapshot(SESSION_DOC, snap => {
    const data = snap.exists() ? snap.data() : null;
    renderSessionUI(data?.isOpen === true, data);
  });
}

function renderSessionUI(isOpen, data) {
  if (isOpen) {
    sessionBadge.className   = 'session-indicator session-open';
    sessionDot.className     = 'session-dot open';
    sessionLabel.textContent = 'Open';
    sessionMeta.textContent  = `Subject: ${data.subject || '—'}  |  Date: ${formatDateDisplay(data.date)}`;
    sessionStartForm.classList.add('hidden');
    sessionStopRow.classList.remove('hidden');
  } else {
    sessionBadge.className   = 'session-indicator session-closed';
    sessionDot.className     = 'session-dot closed';
    sessionLabel.textContent = 'Closed';
    sessionMeta.textContent  = 'Start a new session to allow students to mark attendance.';
    sessionStartForm.classList.remove('hidden');
    sessionStopRow.classList.add('hidden');
  }
}

// ── Real-time attendance listener ─────────────────────────────
function subscribeAttendance() {
  const q = query(collection(db, 'attendance'), orderBy('date', 'desc'));
  unsubAttendance = onSnapshot(q, snap => {
    allRecords = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    updateStats();
    applyFilters();
    renderStudentsTab();
    renderAnalytics();
  });
}

// ── Stats ─────────────────────────────────────────────────────
function updateStats() {
  const today = todayString();
  const todayPresent = new Set(
    allRecords.filter(r => r.date === today && r.status === 'Present').map(r => r.userId)
  ).size;

  statToday.textContent    = todayPresent;
  statTotalRec.textContent = allRecords.length;

  const pcts = Object.keys(allStudents).map(uid => {
    const mine = allRecords.filter(r => r.userId === uid);
    if (mine.length === 0) return null;
    return Math.round((mine.filter(r => r.status === 'Present').length / mine.length) * 100);
  }).filter(p => p !== null);

  const avg = pcts.length === 0 ? 0 : Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
  statAvgPct.textContent = `${avg}%`;
}

// ── Filter / Search ───────────────────────────────────────────
function applyFilters() {
  const search     = (document.getElementById('search-input')?.value    || '').toLowerCase().trim();
  const subjectFil = (document.getElementById('subject-filter')?.value  || '').toLowerCase().trim();
  const dateFilter = document.getElementById('date-filter')?.value      || '';
  const statusFil  = document.getElementById('status-filter')?.value    || '';

  const filtered = allRecords.filter(r => {
    const name    = (r.userName || allStudents[r.userId]?.name || '').toLowerCase();
    const subject = (r.subject || '').toLowerCase();
    return (!search     || name.includes(search))
        && (!subjectFil || subject.includes(subjectFil))
        && (!dateFilter  || r.date === dateFilter)
        && (!statusFil   || r.status === statusFil);
  });

  renderRecordsTable(filtered);
  recordsCount.textContent = `${filtered.length} record${filtered.length !== 1 ? 's' : ''}`;
}

// ── CSV Export ────────────────────────────────────────────────
function exportCSV() {
  if (allRecords.length === 0) { showToast('No records to export.', 'warning'); return; }

  const headers = ['#', 'Student Name', 'Email', 'Roll No', 'Subject', 'Date', 'Status', 'Timestamp'];
  const rows = allRecords.map((r, i) => [
    i + 1,
    csvEsc(r.userName || allStudents[r.userId]?.name || ''),
    csvEsc(r.userEmail || allStudents[r.userId]?.email || ''),
    csvEsc(allStudents[r.userId]?.rollNumber || '—'),
    csvEsc(r.subject || ''),
    r.date || '',
    r.status || '',
    r.timestamp ? (r.timestamp.toDate ? r.timestamp.toDate().toISOString() : r.timestamp) : ''
  ]);

  const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `attendance_${todayString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${allRecords.length} records as CSV.`, 'success');
}

function csvEsc(val) {
  val = String(val);
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

// ═══════════════════════════════════════════════════════
//  MODAL: CREATE / EDIT
// ═══════════════════════════════════════════════════════
function openCreateModal() {
  editingDocId = null; currentMode = 'create';
  modalTitle.textContent   = '➕ Create Attendance Record';
  modalSaveBtn.textContent = 'Create';
  studentSelectGrp.classList.remove('hidden');
  document.getElementById('modal-subject').value = '';
  document.getElementById('modal-date').value    = todayString();
  document.getElementById('modal-status').value  = 'Present';
  clearModalAlert();
  modalOverlay.classList.remove('hidden');
}

function openEditModal(docId) {
  const rec = allRecords.find(r => r.id === docId);
  if (!rec) return;
  editingDocId = docId; currentMode = 'edit';
  modalTitle.textContent    = '✏️ Edit Attendance Record';
  modalSaveBtn.textContent  = 'Update';
  studentSelectGrp.classList.add('hidden');
  document.getElementById('modal-subject').value = rec.subject || '';
  document.getElementById('modal-date').value    = rec.date;
  document.getElementById('modal-status').value  = rec.status;
  clearModalAlert();
  modalOverlay.classList.remove('hidden');
}

async function saveAttendance() {
  clearModalAlert();
  const date    = document.getElementById('modal-date').value;
  const subject = document.getElementById('modal-subject').value.trim();
  const status  = document.getElementById('modal-status').value;
  const isEdit  = currentMode === 'edit';

  if (!date)    { showModalAlert('Please select a date.', 'error');    return; }
  if (!subject) { showModalAlert('Please enter a subject name.', 'error'); return; }

  modalSaveBtn.disabled = true;
  modalSaveBtn.innerHTML = '<span class="loader"></span> Saving…';

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'attendance', editingDocId), {
        subject, date, status,
        updatedAt: Timestamp.now(),
        updatedBy: currentAdmin.uid
      });
      showAlert(document.getElementById('records-alert'), '✅ Record updated.', 'success');
      showToast('Attendance record updated.', 'success');
    } else {
      const studentId = document.getElementById('modal-student').value;
      if (!studentId) { showModalAlert('Please select a student.', 'error'); return; }

      const dup = await getDocs(query(
        collection(db, 'attendance'),
        where('userId',  '==', studentId),
        where('date',    '==', date),
        where('subject', '==', subject)
      ));
      if (!dup.empty) {
        showModalAlert(`${allStudents[studentId]?.name} already has a "${subject}" record on ${formatDateDisplay(date)}.`, 'error');
        return;
      }

      const student = allStudents[studentId];
      await addDoc(collection(db, 'attendance'), {
        userId:    studentId,
        userName:  student.name,
        userEmail: student.email,
        subject, date, status,
        timestamp: Timestamp.now(),
        createdBy: currentAdmin.uid
      });
      showAlert(document.getElementById('records-alert'), '✅ Record created.', 'success');
      showToast('Attendance record created.', 'success');
    }
    closeModal();
  } catch (err) {
    console.error('saveAttendance error:', err);
    showModalAlert(`Error: ${err.message}`, 'error');
  } finally {
    modalSaveBtn.disabled = false;
    modalSaveBtn.textContent = isEdit ? 'Update' : 'Create';
  }
}

async function deleteRecord(docId) {
  const rec  = allRecords.find(r => r.id === docId);
  const name = rec?.userName || allStudents[rec?.userId]?.name || 'this record';
  if (!confirm(`Delete attendance for "${name}" — ${rec?.subject || 'N/A'} on ${rec?.date}?`)) return;
  try {
    await deleteDoc(doc(db, 'attendance', docId));
    showAlert(document.getElementById('records-alert'), '🗑️ Record deleted.', 'success');
    showToast('Record deleted.', 'success');
  } catch (err) {
    showAlert(document.getElementById('records-alert'), `❌ Delete failed: ${err.message}`, 'error');
    showToast('Failed to delete record.', 'error');
  }
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  editingDocId = null;
}

// ── Student Detail Modal ──────────────────────────────────────
function openStudentModal(uid) {
  const student = allStudents[uid];
  if (!student) return;

  const records = allRecords.filter(r => r.userId === uid);
  const present = records.filter(r => r.status === 'Present').length;
  const pct     = records.length === 0 ? 0 : Math.round((present / records.length) * 100);

  document.getElementById('student-modal-title').textContent = `👤 ${student.name}`;

  const recentRecords = records.slice(0, 10);
  document.getElementById('student-modal-body').innerHTML = `
    <div class="profile-header" style="margin-bottom:1rem;">
      <div class="profile-avatar">${student.name.charAt(0).toUpperCase()}</div>
      <div>
        <div style="font-weight:700;font-size:1.1rem;">${escHtml(student.name)}</div>
        <div class="text-muted text-sm">${escHtml(student.email)}</div>
        <div class="text-muted text-sm">Roll: ${escHtml(student.rollNumber)}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem;margin-bottom:1.25rem;">
      <div class="stat-card" style="padding:.875rem;"><div class="stat-value" style="font-size:1.5rem;">${records.length}</div><div class="stat-label">Total</div></div>
      <div class="stat-card" style="padding:.875rem;"><div class="stat-value" style="font-size:1.5rem;">${present}</div><div class="stat-label">Present</div></div>
      <div class="stat-card" style="padding:.875rem;"><div class="stat-value" style="font-size:1.5rem;${pct < 75 ? 'background:linear-gradient(135deg,var(--danger),#f87171);' : ''}">${pct}%</div><div class="stat-label">Attendance</div></div>
    </div>

    ${pct < 75 && records.length > 0 ? `
      <div class="alert alert-warning mb-2">⚠️ Attendance is below 75% requirement.</div>
    ` : ''}

    <div class="section-title" style="font-size:.9rem;">Recent Records</div>
    <div class="table-wrapper">
      <table>
        <thead><tr><th>Subject</th><th>Date</th><th>Status</th></tr></thead>
        <tbody>
          ${recentRecords.length === 0
            ? '<tr><td colspan="3" class="text-center text-muted" style="padding:1rem;">No records.</td></tr>'
            : recentRecords.map(r => `
              <tr>
                <td>${escHtml(r.subject || '—')}</td>
                <td>${formatDateDisplay(r.date)}</td>
                <td><span class="badge ${r.status === 'Present' ? 'badge-success' : 'badge-danger'}">${r.status}</span></td>
              </tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div class="modal-actions" style="margin-top:1rem;">
      <button class="btn btn-warning btn-sm" onclick="window.adminApp.openNotifModal('${uid}', '${escHtml(student.name)}')">🔔 Send Notification</button>
      <button class="btn btn-outline btn-sm" onclick="window.adminApp.closeStudentModal()">Close</button>
    </div>
  `;
  document.getElementById('student-modal').classList.remove('hidden');
}

function closeStudentModal() {
  document.getElementById('student-modal').classList.add('hidden');
}

// ── Notification Modal ────────────────────────────────────────
function openNotifModal(uid, name) {
  notifTargetUid  = uid;
  notifTargetName = name;
  document.getElementById('notif-target-label').value = name;
  document.getElementById('notif-title-input').value  = '';
  document.getElementById('notif-msg-input').value    = '';
  document.getElementById('notif-modal-alert').innerHTML = '';
  document.getElementById('notif-modal').classList.remove('hidden');
  closeStudentModal();
}

function closeNotifModal() {
  document.getElementById('notif-modal').classList.add('hidden');
  notifTargetUid = null;
}

async function sendNotification() {
  const title   = document.getElementById('notif-title-input').value.trim();
  const message = document.getElementById('notif-msg-input').value.trim();
  const alertEl = document.getElementById('notif-modal-alert');

  if (!title || !message) {
    alertEl.innerHTML = '<div class="alert alert-error">⚠️ Please fill in both title and message.</div>';
    return;
  }
  const btn = document.getElementById('notif-send-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="loader"></span> Sending…';

  try {
    await addDoc(collection(db, 'notifications'), {
      targetUid:  notifTargetUid,
      title,
      message,
      read:       false,
      sentBy:     currentAdmin.uid,
      sentByName: currentAdmin.name,
      createdAt:  Timestamp.now()
    });
    closeNotifModal();
    showToast(`Notification sent to ${notifTargetName}.`, 'success');
  } catch (err) {
    alertEl.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Send 🔔';
  }
}

// ── Render records table ──────────────────────────────────────
function renderRecordsTable(records) {
  if (records.length === 0) {
    recordsTbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding:2rem;">No records found.</td></tr>`;
    return;
  }
  recordsTbody.innerHTML = records.map((r, i) => {
    const name = escHtml(r.userName || allStudents[r.userId]?.name || `(${r.userId?.slice(0,6)})`);
    const sub  = escHtml(r.subject || '—');
    return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${name}</strong></td>
        <td>${sub}</td>
        <td>${formatDateDisplay(r.date)}</td>
        <td><span class="badge ${r.status === 'Present' ? 'badge-success' : 'badge-danger'}">${r.status}</span></td>
        <td class="text-muted text-sm">${formatTimestamp(r.timestamp)}</td>
        <td style="white-space:nowrap;">
          <button class="action-btn action-btn-edit"   onclick="window.adminApp.openEditModal('${r.id}')">✏️ Edit</button>
          <button class="action-btn action-btn-delete" onclick="window.adminApp.deleteRecord('${r.id}')">🗑️</button>
        </td>
      </tr>`;
  }).join('');
}

// ── Render students tab ───────────────────────────────────────
function renderStudentsTab() {
  if (Object.keys(allStudents).length === 0) {
    studentsTbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:2rem;">No students registered yet.</td></tr>`;
    return;
  }
  studentsTbody.innerHTML = Object.entries(allStudents).map(([uid, info], i) => {
    const mine    = allRecords.filter(r => r.userId === uid);
    const present = mine.filter(r => r.status === 'Present').length;
    const pct     = mine.length === 0 ? 0 : Math.round((present / mine.length) * 100);
    const col     = pct >= 75 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--danger)';
    const lbl     = mine.length === 0 ? '—' : pct >= 75 ? '✅ Good' : pct >= 50 ? '⚠️ Low' : '❌ Poor';
    return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escHtml(info.name)}</strong></td>
        <td class="text-muted text-sm">${escHtml(info.email)}</td>
        <td class="text-muted text-sm">${escHtml(info.rollNumber)}</td>
        <td>${mine.length}</td>
        <td>${present}</td>
        <td>
          <div style="min-width:120px;">
            <div class="flex-between text-sm mb-1">
              <span>${pct}%</span>
              <span class="text-muted text-xs">${lbl}</span>
            </div>
            <div class="progress-bar-wrapper">
              <div class="progress-bar-fill" style="width:${pct}%;background:${col}"></div>
            </div>
          </div>
        </td>
        <td style="white-space:nowrap;">
          <button class="action-btn action-btn-view" onclick="window.adminApp.openStudentModal('${uid}')">👁 View</button>
          <button class="action-btn action-btn-edit" onclick="window.adminApp.openNotifModal('${uid}','${escHtml(info.name)}')">🔔</button>
        </td>
      </tr>`;
  }).join('');
}

// ── Analytics: Charts & Top Attendees ─────────────────────────
function renderAnalytics() {
  // Only render if analytics tab is active (Chart.js is loaded)
  if (typeof Chart === 'undefined') return;

  renderSubjectChart();
  renderWeeklyChart();
  renderTopAttendees();
}

function renderSubjectChart() {
  const ctx = document.getElementById('chart-subject');
  if (!ctx) return;

  // Group by subject
  const subjects = {};
  allRecords.forEach(r => {
    const sub = r.subject || 'Unknown';
    if (!subjects[sub]) subjects[sub] = { present: 0, total: 0 };
    subjects[sub].total++;
    if (r.status === 'Present') subjects[sub].present++;
  });

  const labels = Object.keys(subjects);
  const data   = labels.map(s => subjects[s].total === 0 ? 0 : Math.round((subjects[s].present / subjects[s].total) * 100));

  if (chartSubject) chartSubject.destroy();
  chartSubject = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Attendance %',
        data,
        backgroundColor: data.map(v => v >= 75
          ? 'rgba(16,185,129,.7)'
          : v >= 50 ? 'rgba(245,158,11,.7)' : 'rgba(239,68,68,.7)'),
        borderColor: data.map(v => v >= 75
          ? 'rgba(16,185,129,1)' : v >= 50 ? 'rgba(245,158,11,1)' : 'rgba(239,68,68,1)'),
        borderWidth: 1,
        borderRadius: 6,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: ctx => `${ctx.raw}%` } }
      },
      scales: {
        y: { min: 0, max: 100, ticks: { color: '#94a3b8', callback: v => v + '%' }, grid: { color: 'rgba(255,255,255,.05)' } },
        x: { ticks: { color: '#94a3b8' }, grid: { display: false } }
      }
    }
  });
}

function renderWeeklyChart() {
  const ctx = document.getElementById('chart-weekly');
  if (!ctx) return;

  // Last 7 days
  const days = [];
  const presentCounts = [];
  const absentCounts  = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toLocaleDateString('en-CA');
    const label   = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    days.push(label);
    const dayRecs = allRecords.filter(r => r.date === dateStr);
    presentCounts.push(dayRecs.filter(r => r.status === 'Present').length);
    absentCounts .push(dayRecs.filter(r => r.status === 'Absent') .length);
  }

  if (chartWeekly) chartWeekly.destroy();
  chartWeekly = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: days,
      datasets: [
        { label: 'Present', data: presentCounts, backgroundColor: 'rgba(16,185,129,.7)', borderColor: 'rgba(16,185,129,1)', borderWidth: 1, borderRadius: 6 },
        { label: 'Absent',  data: absentCounts,  backgroundColor: 'rgba(239,68,68,.6)',  borderColor: 'rgba(239,68,68,1)',  borderWidth: 1, borderRadius: 6 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend: { labels: { color: '#94a3b8', font: { size: 12 } } } },
      scales: {
        y: { ticks: { color: '#94a3b8', stepSize: 1 }, grid: { color: 'rgba(255,255,255,.05)' } },
        x: { ticks: { color: '#94a3b8' }, grid: { display: false } }
      }
    }
  });
}

function renderTopAttendees() {
  const container = document.getElementById('top-attendees-list');
  if (!container) return;

  const ranked = Object.entries(allStudents)
    .map(([uid, info]) => {
      const mine    = allRecords.filter(r => r.userId === uid);
      const present = mine.filter(r => r.status === 'Present').length;
      const pct     = mine.length === 0 ? 0 : Math.round((present / mine.length) * 100);
      return { uid, name: info.name, email: info.email, pct, total: mine.length };
    })
    .filter(s => s.total > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 10);

  if (ranked.length === 0) {
    container.innerHTML = '<p class="text-muted text-center" style="padding:1.5rem;">No data yet.</p>';
    return;
  }

  const rankCls = ['gold', 'silver', 'bronze'];
  container.innerHTML = ranked.map((s, i) => `
    <div class="top-list-item">
      <div class="top-rank ${rankCls[i] || ''}">${i + 1}</div>
      <div style="flex:1;">
        <div style="font-weight:600;font-size:.875rem;">${escHtml(s.name)}</div>
        <div class="text-muted text-xs">${escHtml(s.email)}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-weight:700;font-size:.9rem;color:${s.pct >= 75 ? 'var(--success)' : s.pct >= 50 ? 'var(--warning)' : 'var(--danger)'}">${s.pct}%</div>
        <div class="text-xs text-muted">${s.total} classes</div>
      </div>
    </div>`).join('');
}

// ═══════════════════════════════════════════════════════
//  PUBLIC API
// ═══════════════════════════════════════════════════════
window.adminApp = {
  applyFilters,
  clearFilters() {
    document.getElementById('search-input').value   = '';
    document.getElementById('subject-filter').value = '';
    document.getElementById('date-filter').value    = '';
    document.getElementById('status-filter').value  = '';
    applyFilters();
  },
  switchTab(tab) {
    ['records','students','analytics'].forEach(t => {
      document.getElementById(`panel-${t}`)?.classList.toggle('hidden', t !== tab);
      document.getElementById(`tab-${t}`)  ?.classList.toggle('active', t === tab);
    });
    // Render charts when analytics tab is activated
    if (tab === 'analytics') renderAnalytics();
  },
  openCreateModal, openEditModal, deleteRecord, saveAttendance, closeModal,
  openStudentModal, closeStudentModal,
  openNotifModal, closeNotifModal, sendNotification,
  exportCSV,

  async startSession() {
    const subject = document.getElementById('session-subject').value.trim();
    const date    = document.getElementById('session-date').value;
    if (!subject) { showToast('Please enter a subject before starting.', 'warning'); return; }
    if (!date)    { showToast('Please select a date.', 'warning'); return; }

    btnStart.disabled = true;
    btnStart.innerHTML = '<span class="loader"></span>';
    try {
      await setDoc(SESSION_DOC, {
        isOpen: true, subject, date,
        startedBy: currentAdmin.uid, startedAt: Timestamp.now(), stoppedAt: null
      });
      showToast(`Session started: ${subject}`, 'success');
    } catch (err) {
      showToast('Failed to start session: ' + err.message, 'error');
    } finally {
      btnStart.disabled = false;
      btnStart.innerHTML = '▶ Start';
    }
  },

  async stopSession() {
    if (!confirm('Stop the attendance session? Students will no longer be able to mark.')) return;
    btnStop.disabled = true;
    btnStop.innerHTML = '<span class="loader"></span> Stopping…';
    try {
      await updateDoc(SESSION_DOC, {
        isOpen: false, stoppedBy: currentAdmin.uid, stoppedAt: Timestamp.now()
      });
      showToast('Attendance session closed.', 'info');
    } catch (err) {
      showToast('Failed to stop session: ' + err.message, 'error');
    } finally {
      btnStop.disabled = false;
      btnStop.innerHTML = '⏹ Stop Attendance';
    }
  },

  async logout() {
    if (unsubAttendance) unsubAttendance();
    if (unsubStudents)   unsubStudents();
    if (unsubSession)    unsubSession();
    await signOut(auth);
    window.location.href = 'login.html';
  },

  openMenu() {
    document.getElementById('nav-menu').classList.add('open');
    document.getElementById('nav-overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  closeMenu() {
    document.getElementById('nav-menu').classList.remove('open');
    document.getElementById('nav-overlay').classList.remove('open');
    document.body.style.overflow = '';
  }
};

// ── Utility ───────────────────────────────────────────────────
function todayString() { return new Date().toLocaleDateString('en-CA'); }
function formatDateDisplay(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', year:'numeric', month:'short', day:'numeric' });
}
function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-IN', { dateStyle:'short', timeStyle:'short' });
}
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function showAlert(el, msg, type) {
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 5000);
}
function showModalAlert(msg, type) {
  modalAlert.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  modalSaveBtn.disabled = false;
  modalSaveBtn.textContent = currentMode === 'edit' ? 'Update' : 'Create';
}
function clearModalAlert() { modalAlert.innerHTML = ''; }
