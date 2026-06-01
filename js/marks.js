// ============================================================
// js/marks.js  –  Marks Management Logic (Admin only)
// Features: Batch entry per subject+exam, grade auto-calc,
//           real-time Firestore listener, filter/search
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, getDocs, setDoc, deleteDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader         = document.getElementById('global-loader');
const app            = document.getElementById('app');
const adminNameLabel = document.getElementById('admin-name-label');
const marksTbody     = document.getElementById('marks-tbody');
const marksCount     = document.getElementById('marks-count');
const marksAlert     = document.getElementById('marks-alert');
const modalOverlay   = document.getElementById('marks-modal');
const modalAlert     = document.getElementById('marks-modal-alert');
const entryRows      = document.getElementById('marks-entry-rows');
const saveBtn        = document.getElementById('marks-save-btn');

// ── State ─────────────────────────────────────────────────────
let currentAdmin = null;
let allStudents  = {};      // { uid: { name, email, rollNumber } }
let allMarks     = [];      // all marks documents
let modalSubject = '';
let modalExam    = '';
let unsubMarks   = null;
let unsubStudents= null;

// Grade config (percentage-based)
const GRADE_SCALE = [
  { min: 90, grade: 'O',  label: 'Outstanding' },
  { min: 80, grade: 'A+', label: 'Excellent' },
  { min: 70, grade: 'A',  label: 'Very Good' },
  { min: 60, grade: 'B+', label: 'Good' },
  { min: 50, grade: 'B',  label: 'Above Average' },
  { min: 40, grade: 'C',  label: 'Average' },
  { min: 33, grade: 'D',  label: 'Pass' },
  { min: 0,  grade: 'F',  label: 'Fail' },
];

function calcGrade(obtained, max) {
  if (!obtained || !max || max === 0) return '—';
  const pct = (obtained / max) * 100;
  return GRADE_SCALE.find(g => pct >= g.min)?.grade || 'F';
}

function gradeColor(grade) {
  const map = { 'O':'grade-O','A+':'grade-A','A':'grade-A','B+':'grade-B','B':'grade-B','C':'grade-C','D':'grade-D','F':'grade-F' };
  return map[grade] || 'grade-F';
}

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists() || snap.data().role !== 'admin') {
    await signOut(auth); window.location.href = 'login.html'; return;
  }
  currentAdmin = { uid: user.uid, ...snap.data() };
  adminNameLabel.textContent = `👋 ${currentAdmin.name}`;
  initPage();
});

function initPage() {
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeStudents();
  subscribeMarks();
}

// ── Listeners ─────────────────────────────────────────────────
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
  });
}

function subscribeMarks() {
  const q = query(collection(db, 'marks'), orderBy('createdAt', 'desc'));
  unsubMarks = onSnapshot(q, snap => {
    allMarks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    applyFilters();
  }, err => {
    // If index not ready yet, fall back to unordered
    const q2 = query(collection(db, 'marks'));
    unsubMarks = onSnapshot(q2, snap2 => {
      allMarks = snap2.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      applyFilters();
    });
  });
}

// ── Filters ───────────────────────────────────────────────────
function applyFilters() {
  const search  = (document.getElementById('marks-search')?.value    || '').toLowerCase().trim();
  const subjectF= (document.getElementById('marks-subject-f')?.value || '').toLowerCase().trim();
  const examF   =  document.getElementById('marks-exam-f')?.value    || '';

  const filtered = allMarks.filter(m => {
    const name = (m.studentName || allStudents[m.studentId]?.name || '').toLowerCase();
    return (!search   || name.includes(search))
        && (!subjectF || (m.subject||'').toLowerCase().includes(subjectF))
        && (!examF    || m.examType === examF);
  });

  renderTable(filtered);
  marksCount.textContent = `${filtered.length} record${filtered.length !== 1 ? 's' : ''}`;
}

function clearFilters() {
  document.getElementById('marks-search').value    = '';
  document.getElementById('marks-subject-f').value = '';
  document.getElementById('marks-exam-f').value    = '';
  applyFilters();
}

// ── Render Table ──────────────────────────────────────────────
function renderTable(records) {
  if (records.length === 0) {
    marksTbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:2rem;">No marks records found.</td></tr>`;
    return;
  }
  marksTbody.innerHTML = records.map((m, i) => {
    const grade = calcGrade(m.marksObtained, m.maxMarks);
    const pct   = m.maxMarks ? Math.round((m.marksObtained / m.maxMarks) * 100) : 0;
    return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escHtml(m.studentName || allStudents[m.studentId]?.name || '—')}</strong></td>
        <td class="text-muted text-sm">${escHtml(allStudents[m.studentId]?.rollNumber || '—')}</td>
        <td>${escHtml(m.subject || '—')}</td>
        <td><span class="badge badge-primary" style="font-size:.72rem;">${escHtml(m.examType || '—')}</span></td>
        <td>
          <span style="font-weight:700;">${m.marksObtained}</span>
          <span class="text-muted text-sm">/${m.maxMarks}</span>
          <span class="text-muted text-xs">(${pct}%)</span>
        </td>
        <td><span class="grade-badge ${gradeColor(grade)}">${grade}</span></td>
        <td>
          <button class="action-btn action-btn-delete" onclick="window.marksApp.deleteRecord('${m.id}')">🗑️</button>
        </td>
      </tr>`;
  }).join('');
}

// ── Entry Modal ───────────────────────────────────────────────
function openEntryModal(subject = '', examType = '') {
  modalSubject = subject;
  modalExam    = examType;
  modalAlert.innerHTML = '';

  document.getElementById('marks-modal-title').textContent    = '📝 Enter Marks';
  document.getElementById('marks-modal-subtitle').textContent = '';

  // Build form content
  const studentList = Object.entries(allStudents);
  if (studentList.length === 0) {
    showToast('No students registered yet.', 'warning');
    return;
  }

  entryRows.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.75rem;margin-bottom:1rem;">
      <div class="form-group" style="margin:0;">
        <label>Subject *</label>
        <input type="text" id="modal-subject-input" value="${escHtml(subject)}" placeholder="e.g. Mathematics" />
      </div>
      <div class="form-group" style="margin:0;">
        <label>Exam Type *</label>
        <select id="modal-exam-input">
          <option value="">Select type</option>
          ${['Mid-Term','End-Term','Quiz','Assignment','Practical']
            .map(e => `<option value="${e}" ${examType===e?'selected':''}>${e}</option>`).join('')}
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <label>Max Marks *</label>
        <input type="number" id="modal-max-marks" value="100" min="1" max="1000" placeholder="100" oninput="window.marksApp.updateAllGrades()" />
      </div>
    </div>
    <div style="display:grid;grid-template-columns:2fr 1.5fr 1fr 1fr;gap:.75rem;padding:.5rem 0;border-bottom:1px solid var(--border);margin-bottom:.25rem;">
      <span class="text-muted text-sm font-semibold">Student</span>
      <span class="text-muted text-sm font-semibold">Marks Obtained</span>
      <span class="text-muted text-sm font-semibold">Max</span>
      <span class="text-muted text-sm font-semibold">Grade</span>
    </div>
    ${studentList.map(([uid, s]) => `
      <div class="marks-input-row" data-uid="${uid}">
        <div>
          <div class="student-label">${escHtml(s.name)}</div>
          <div class="student-roll">${escHtml(s.rollNumber)}</div>
        </div>
        <input type="number" class="marks-obtained-input" data-uid="${uid}"
          min="0" placeholder="—" oninput="window.marksApp.updateGrade('${uid}')" />
        <div class="text-muted text-sm" id="max-display-${uid}">100</div>
        <div id="grade-display-${uid}" class="grade-badge">—</div>
      </div>`).join('')}
  `;

  modalOverlay.classList.remove('hidden');
}

function closeModal() {
  modalOverlay.classList.add('hidden');
}

// Live grade update per row
function updateGrade(uid) {
  const max     = parseInt(document.getElementById('modal-max-marks')?.value) || 100;
  const input   = document.querySelector(`.marks-obtained-input[data-uid="${uid}"]`);
  const obtained = parseInt(input?.value);
  const gradeEl = document.getElementById(`grade-display-${uid}`);
  const maxDisp = document.getElementById(`max-display-${uid}`);
  if (maxDisp) maxDisp.textContent = max;

  if (!gradeEl) return;
  if (isNaN(obtained)) { gradeEl.textContent = '—'; gradeEl.className = 'grade-badge'; return; }

  const grade = calcGrade(obtained, max);
  gradeEl.textContent = grade;
  gradeEl.className   = `grade-badge ${gradeColor(grade)}`;
}

function updateAllGrades() {
  const max = parseInt(document.getElementById('modal-max-marks')?.value) || 100;
  document.querySelectorAll('.marks-obtained-input').forEach(input => {
    const uid = input.dataset.uid;
    const maxDisp = document.getElementById(`max-display-${uid}`);
    if (maxDisp) maxDisp.textContent = max;
    updateGrade(uid);
  });
}

// ── Save All Marks ────────────────────────────────────────────
async function saveAllMarks() {
  const subject  = document.getElementById('modal-subject-input')?.value.trim();
  const examType = document.getElementById('modal-exam-input')?.value;
  const maxMarks = parseInt(document.getElementById('modal-max-marks')?.value);

  if (!subject)  { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Please enter a subject.</div>'; return; }
  if (!examType) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Please select an exam type.</div>'; return; }
  if (!maxMarks || maxMarks < 1) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Enter valid max marks.</div>'; return; }

  const inputs = document.querySelectorAll('.marks-obtained-input');
  const entries = [];
  inputs.forEach(input => {
    const uid     = input.dataset.uid;
    const val     = input.value.trim();
    if (val === '' || val === undefined) return; // skip blank
    const obtained = parseInt(val);
    if (isNaN(obtained) || obtained < 0 || obtained > maxMarks) return;
    entries.push({ uid, obtained });
  });

  if (entries.length === 0) {
    modalAlert.innerHTML = '<div class="alert alert-warning">⚠️ No marks entered. Fill in at least one student.</div>';
    return;
  }

  saveBtn.disabled = true;
  saveBtn.innerHTML = `<span class="loader"></span> Saving ${entries.length} records…`;
  modalAlert.innerHTML = '';

  try {
    const saves = entries.map(({ uid, obtained }) => {
      const student = allStudents[uid];
      const docId   = `${uid}_${subject}_${examType}`.replace(/[^a-zA-Z0-9_]/g, '_');
      return setDoc(doc(db, 'marks', docId), {
        studentId:    uid,
        studentName:  student.name,
        studentEmail: student.email,
        subject,
        examType,
        marksObtained: obtained,
        maxMarks,
        grade:        calcGrade(obtained, maxMarks),
        percentage:   Math.round((obtained / maxMarks) * 100),
        enteredBy:    currentAdmin.uid,
        createdAt:    Timestamp.now(),
        updatedAt:    Timestamp.now()
      });
    });

    await Promise.all(saves);
    closeModal();
    showAlert(marksAlert, `✅ Marks saved for ${entries.length} student${entries.length !== 1 ? 's' : ''}.`, 'success');
    showToast(`Marks saved for ${entries.length} students — ${subject} (${examType})`, 'success');
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
    showToast('Failed to save marks.', 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = '💾 Save All Marks';
  }
}

// ── Delete ────────────────────────────────────────────────────
async function deleteRecord(id) {
  if (!confirm('Delete this marks record?')) return;
  try {
    await deleteDoc(doc(db, 'marks', id));
    showAlert(marksAlert, '🗑️ Marks record deleted.', 'success');
    showToast('Marks record deleted.', 'success');
  } catch (err) {
    showAlert(marksAlert, `❌ ${err.message}`, 'error');
  }
}

// ── Public API ────────────────────────────────────────────────
window.marksApp = {
  applyFilters, clearFilters,
  openEntryModal, closeModal,
  updateGrade, updateAllGrades,
  saveAllMarks, deleteRecord,
  async logout() {
    if (unsubMarks)    unsubMarks();
    if (unsubStudents) unsubStudents();
    await signOut(auth);
    window.location.href = 'login.html';
  }
};

// ── Utility ───────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function showAlert(el, msg, type) {
  if (!el) return;
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 5000);
}
