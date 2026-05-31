// ============================================================
// js/admin.js  –  Admin Dashboard Logic (v3)
// Fixes: live students listener, multi-subject CRUD, session
//        with subject+any-date, corrected finally block.
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, query, where, orderBy,
  onSnapshot, getDocs, addDoc, updateDoc, deleteDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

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
let allStudents  = {};      // { uid: { name, email } }
let currentAdmin = null;
let editingDocId = null;    // null = Create mode
let currentMode  = 'create';// track mode for finally block
let unsubAttendance = null;
let unsubStudents   = null;
let unsubSession    = null;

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
  // Set default session date to today
  document.getElementById('session-date').value = todayString();
  subscribeStudents();   // live listener
  subscribeSession();
  subscribeAttendance();
}

// ═══════════════════════════════════════════════════════
//  LIVE STUDENTS LISTENER
// ═══════════════════════════════════════════════════════
function subscribeStudents() {
  // Simple query — no orderBy so no composite index is needed
  const q = query(collection(db, 'users'), where('role', '==', 'student'));
  unsubStudents = onSnapshot(q, snap => {
    allStudents = {};
    snap.forEach(d => { allStudents[d.id] = { name: d.data().name, email: d.data().email }; });
    // Sort client-side by name
    allStudents = Object.fromEntries(
      Object.entries(allStudents).sort((a, b) => a[1].name.localeCompare(b[1].name))
    );
    statStudents.textContent = snap.size;
    populateStudentDropdown();
    renderStudentsTab();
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
  });
}

// ── Stats ─────────────────────────────────────────────────────
function updateStats() {
  const today = todayString();
  // Count unique student-day combos for "Present Today"
  const todayPresent = new Set(
    allRecords.filter(r => r.date === today && r.status === 'Present').map(r => r.userId)
  ).size;

  statToday.textContent    = todayPresent;
  statTotalRec.textContent = allRecords.length;

  // Per-student attendance % (based on unique subject-date combos for each student)
  const pcts = Object.keys(allStudents).map(uid => {
    const mine = allRecords.filter(r => r.userId === uid);
    if (mine.length === 0) return null;
    const present = mine.filter(r => r.status === 'Present').length;
    return Math.round((present / mine.length) * 100);
  }).filter(p => p !== null);

  const avg = pcts.length === 0 ? 0 : Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
  statAvgPct.textContent = `${avg}%`;
}

// ── Filter / Search ───────────────────────────────────────────
function applyFilters() {
  const search     = (document.getElementById('search-input')?.value || '').toLowerCase().trim();
  const subjectFil = (document.getElementById('subject-filter')?.value || '').toLowerCase().trim();
  const dateFilter = document.getElementById('date-filter')?.value || '';

  const filtered = allRecords.filter(r => {
    const name    = (r.userName || allStudents[r.userId]?.name || '').toLowerCase();
    const subject = (r.subject || '').toLowerCase();
    return (!search     || name.includes(search))
        && (!subjectFil || subject.includes(subjectFil))
        && (!dateFilter  || r.date === dateFilter);
  });

  renderRecordsTable(filtered);
  recordsCount.textContent = `${filtered.length} record${filtered.length !== 1 ? 's' : ''}`;
}

// ═══════════════════════════════════════════════════════
//  MODAL: CREATE / EDIT
// ═══════════════════════════════════════════════════════
function openCreateModal() {
  editingDocId = null;
  currentMode  = 'create';
  modalTitle.textContent    = '➕ Create Attendance Record';
  modalSaveBtn.textContent  = 'Create';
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
  editingDocId = docId;
  currentMode  = 'edit';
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
  const isEdit  = currentMode === 'edit';   // capture BEFORE any async work

  if (!date)    { showModalAlert('Please select a date.', 'error');    return; }
  if (!subject) { showModalAlert('Please enter a subject name.', 'error'); return; }

  modalSaveBtn.disabled = true;
  modalSaveBtn.innerHTML = '<span class="loader"></span> Saving…';

  try {
    if (isEdit) {
      // ── UPDATE ─────────────────────────────────────
      await updateDoc(doc(db, 'attendance', editingDocId), {
        subject,
        date,
        status,
        updatedAt: Timestamp.now(),
        updatedBy: currentAdmin.uid
      });
      showAlert(document.getElementById('records-alert'), '✅ Record updated successfully.', 'success');

    } else {
      // ── CREATE ─────────────────────────────────────
      const studentId = document.getElementById('modal-student').value;
      if (!studentId) { showModalAlert('Please select a student.', 'error'); return; }

      // Duplicate check: same student + date + subject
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
        subject,
        date,
        status,
        timestamp: Timestamp.now(),
        createdBy: currentAdmin.uid
      });
      showAlert(document.getElementById('records-alert'), '✅ Record created successfully.', 'success');
    }

    closeModal();
  } catch (err) {
    console.error('saveAttendance error:', err);
    showModalAlert(`Error: ${err.message}`, 'error');
  } finally {
    modalSaveBtn.disabled = false;
    modalSaveBtn.textContent = isEdit ? 'Update' : 'Create'; // use captured var, not editingDocId
  }
}

async function deleteRecord(docId) {
  const rec  = allRecords.find(r => r.id === docId);
  const name = rec?.userName || allStudents[rec?.userId]?.name || 'this record';
  if (!confirm(`Delete attendance for "${name}" — ${rec?.subject || 'N/A'} on ${rec?.date}?`)) return;
  try {
    await deleteDoc(doc(db, 'attendance', docId));
    showAlert(document.getElementById('records-alert'), '🗑️ Record deleted.', 'success');
  } catch (err) {
    showAlert(document.getElementById('records-alert'), `❌ Delete failed: ${err.message}`, 'error');
  }
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  editingDocId = null;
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
        <td class="text-muted" style="font-size:.8rem;">${formatTimestamp(r.timestamp)}</td>
        <td style="white-space:nowrap;">
          <button class="action-btn action-btn-edit"   onclick="window.adminApp.openEditModal('${r.id}')">✏️ Edit</button>
          <button class="action-btn action-btn-delete" onclick="window.adminApp.deleteRecord('${r.id}')">🗑️ Del</button>
        </td>
      </tr>`;
  }).join('');
}

// ── Render students tab ───────────────────────────────────────
function renderStudentsTab() {
  if (Object.keys(allStudents).length === 0) {
    studentsTbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:2rem;">No students registered yet.</td></tr>`;
    return;
  }
  studentsTbody.innerHTML = Object.entries(allStudents).map(([uid, info], i) => {
    const mine    = allRecords.filter(r => r.userId === uid);
    const present = mine.filter(r => r.status === 'Present').length;
    const pct     = mine.length === 0 ? 0 : Math.round((present / mine.length) * 100);
    const col = pct >= 75 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--danger)';
    const lbl = mine.length === 0 ? '—' : pct >= 75 ? '✅ Good' : pct >= 50 ? '⚠️ Low' : '❌ Poor';
    return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escHtml(info.name)}</strong></td>
        <td class="text-muted">${escHtml(info.email)}</td>
        <td>${mine.length}</td>
        <td>${present}</td>
        <td>
          <div style="min-width:130px;">
            <div style="display:flex;justify-content:space-between;font-size:.8rem;margin-bottom:.25rem;">
              <span>${pct}%</span><span class="text-muted" style="font-size:.75rem;">${lbl}</span>
            </div>
            <div class="progress-bar-wrapper">
              <div class="progress-bar-fill" style="width:${pct}%;background:${col}"></div>
            </div>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════
//  PUBLIC API (called from HTML onclick attributes)
// ═══════════════════════════════════════════════════════
window.adminApp = {
  applyFilters,
  clearFilters() {
    document.getElementById('search-input').value   = '';
    document.getElementById('subject-filter').value = '';
    document.getElementById('date-filter').value    = '';
    applyFilters();
  },
  switchTab(tab) {
    document.getElementById('panel-records') .classList.toggle('hidden', tab !== 'records');
    document.getElementById('panel-students').classList.toggle('hidden', tab !== 'students');
    document.getElementById('tab-records')  .classList.toggle('active', tab === 'records');
    document.getElementById('tab-students') .classList.toggle('active', tab === 'students');
  },
  openCreateModal,
  openEditModal,
  deleteRecord,
  saveAttendance,
  closeModal,

  // ── Session: Start ────────────────────────────────────
  async startSession() {
    const subject = document.getElementById('session-subject').value.trim();
    const date    = document.getElementById('session-date').value;
    if (!subject) { alert('Please enter a subject name before starting the session.'); return; }
    if (!date)    { alert('Please select a date for the session.'); return; }

    btnStart.disabled = true;
    btnStart.innerHTML = '<span class="loader"></span>';
    try {
      await setDoc(SESSION_DOC, {
        isOpen:    true,
        subject,
        date,
        startedBy: currentAdmin.uid,
        startedAt: Timestamp.now(),
        stoppedAt: null
      });
    } catch (err) {
      alert('Failed to start session: ' + err.message);
    } finally {
      btnStart.disabled = false;
      btnStart.innerHTML = '▶ Start';
    }
  },

  // ── Session: Stop ─────────────────────────────────────
  async stopSession() {
    if (!confirm('Stop the attendance session? Students will no longer be able to mark attendance.')) return;
    btnStop.disabled = true;
    btnStop.innerHTML = '<span class="loader"></span> Stopping…';
    try {
      await updateDoc(SESSION_DOC, {
        isOpen:    false,
        stoppedBy: currentAdmin.uid,
        stoppedAt: Timestamp.now()
      });
    } catch (err) {
      alert('Failed to stop session: ' + err.message);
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
  }
};

// ── Utility ───────────────────────────────────────────────────
function todayString() {
  return new Date().toLocaleDateString('en-CA');
}
function formatDateDisplay(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { weekday:'short', year:'numeric', month:'short', day:'numeric' });
}
function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-IN', { dateStyle:'short', timeStyle:'short' });
}
function escHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function showAlert(el, msg, type) {
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 5000);
}
function showModalAlert(msg, type) {
  modalAlert.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  // re-enable save btn (still in modal)
  modalSaveBtn.disabled = false;
  modalSaveBtn.textContent = currentMode === 'edit' ? 'Update' : 'Create';
}
function clearModalAlert() { modalAlert.innerHTML = ''; }
