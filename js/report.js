// ============================================================
// js/report.js  –  Report Card Logic (Student + Admin)
// Combines attendance % per subject + marks per exam
// Generates pass/fail result, overall grade, printable view
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const app           = document.getElementById('app');
const navUserLabel  = document.getElementById('nav-user-label');
const backNavLink   = document.getElementById('back-nav-link');
const reportSubtitle= document.getElementById('report-subtitle');
const studentSelWrap= document.getElementById('student-selector-wrap');
const studentSel    = document.getElementById('student-selector');

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;

// Grade scale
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

function calcGrade(pct) {
  return GRADE_SCALE.find(g => pct >= g.min)?.grade || 'F';
}

function gradeColor(grade) {
  const map = {
    'O':'badge-success','A+':'badge-success','A':'badge-primary',
    'B+':'badge-primary','B':'badge-primary',
    'C':'badge-warning','D':'badge-warning','F':'badge-danger'
  };
  return map[grade] || 'badge-danger';
}

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }

  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }

  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUserLabel.textContent = currentUser.name;
  backNavLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  initPage();
});

// ── Init ──────────────────────────────────────────────────────
async function initPage() {
  const now = new Date();
  document.getElementById('report-date').textContent = now.toLocaleDateString('en-IN', { dateStyle: 'long' });
  document.getElementById('r-generated-at').textContent = `Generated: ${now.toLocaleString('en-IN')}`;
  document.getElementById('r-year').textContent = `${now.getFullYear() - 1}–${now.getFullYear()}`;

  if (currentRole === 'admin') {
    // Admin: show student dropdown
    studentSelWrap.classList.remove('hidden');
    reportSubtitle.textContent = 'Select a student to view their report card.';
    await populateStudentSelector();
  } else {
    // Student: auto-load own report
    reportSubtitle.textContent = `Report Card for ${currentUser.name}`;
    await loadReport(currentUser.uid);
  }
}

// ── Populate student dropdown (admin) ─────────────────────────
async function populateStudentSelector() {
  const q    = query(collection(db, 'users'), where('role', '==', 'student'));
  const snap = await getDocs(q);
  const sorted = snap.docs
    .map(d => ({ uid: d.id, ...d.data() }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  studentSel.innerHTML = '<option value="">— Select Student —</option>' +
    sorted.map(s => `<option value="${s.uid}">${escHtml(s.name)} — ${escHtml(s.rollNumber || s.email)}</option>`).join('');
}

// ── Load Report ───────────────────────────────────────────────
async function loadReport(uid) {
  if (!uid) return;

  reportSubtitle.textContent = 'Generating report…';

  try {
    // 1. Fetch student profile
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (!userSnap.exists()) { showToast('Student not found.', 'error'); return; }
    const student  = { uid, ...userSnap.data() };

    // 2. Fetch attendance records
    const attQ    = query(collection(db, 'attendance'), where('userId', '==', uid));
    const attSnap = await getDocs(attQ);
    const attRecs = attSnap.docs.map(d => d.data());

    // 3. Fetch marks records
    const mrkQ    = query(collection(db, 'marks'), where('studentId', '==', uid));
    const mrkSnap = await getDocs(mrkQ);
    const mrkRecs = mrkSnap.docs.map(d => d.data());

    renderReport(student, attRecs, mrkRecs);
    reportSubtitle.textContent = `Report Card — ${student.name}`;
  } catch (err) {
    showToast(`Error loading report: ${err.message}`, 'error');
    console.error(err);
  }
}

// ── Render Report ─────────────────────────────────────────────
function renderReport(student, attRecs, mrkRecs) {
  // ── Student info ──
  document.getElementById('r-name').textContent  = student.name  || '—';
  document.getElementById('r-roll').textContent  = student.rollNumber || '—';
  document.getElementById('r-email').textContent = student.email || '—';

  // ── Attendance per subject ──
  const attBySubject = {};
  attRecs.forEach(r => {
    const sub = r.subject || 'Unknown';
    if (!attBySubject[sub]) attBySubject[sub] = { total: 0, present: 0 };
    attBySubject[sub].total++;
    if (r.status === 'Present') attBySubject[sub].present++;
  });

  const attSubjects = Object.keys(attBySubject).sort();
  const totalPresent = attRecs.filter(r => r.status === 'Present').length;
  const totalClasses = attRecs.length;
  const overallAttPct = totalClasses === 0 ? 0 : Math.round((totalPresent / totalClasses) * 100);

  document.getElementById('attendance-table-body').innerHTML = attSubjects.length === 0
    ? `<tr><td colspan="6" class="text-center text-muted" style="padding:1.5rem;">No attendance records yet.</td></tr>`
    : attSubjects.map(sub => {
        const s   = attBySubject[sub];
        const pct = Math.round((s.present / s.total) * 100);
        const ok  = pct >= 75;
        return `
          <tr>
            <td><strong>${escHtml(sub)}</strong></td>
            <td>${s.total}</td>
            <td>${s.present}</td>
            <td>${s.total - s.present}</td>
            <td>
              <div class="flex-between text-sm">
                <span style="font-weight:700;${ok ? 'color:var(--success)' : 'color:var(--danger)'}">${pct}%</span>
              </div>
              <div class="progress-bar-wrapper mt-1">
                <div class="progress-bar-fill" style="width:${pct}%;background:${ok ? 'var(--success)' : 'var(--danger)'}"></div>
              </div>
            </td>
            <td><span class="badge ${ok ? 'badge-success' : 'badge-danger'}">${ok ? '✅ Good' : '⚠️ Low'}</span></td>
          </tr>`;
      }).join('');

  // ── Marks per subject/exam ──
  const mrkBySubject = {};
  mrkRecs.forEach(m => {
    if (!mrkBySubject[m.subject]) mrkBySubject[m.subject] = [];
    mrkBySubject[m.subject].push(m);
  });

  let totalObtained = 0, totalMax = 0;
  const mrkRows = mrkRecs.length === 0
    ? `<tr><td colspan="6" class="text-center text-muted" style="padding:1.5rem;">No marks recorded yet.</td></tr>`
    : mrkRecs
        .sort((a, b) => (a.subject || '').localeCompare(b.subject || '') || (a.examType || '').localeCompare(b.examType || ''))
        .map(m => {
          totalObtained += (m.marksObtained || 0);
          totalMax      += (m.maxMarks || 0);
          const pct   = m.maxMarks ? Math.round((m.marksObtained / m.maxMarks) * 100) : 0;
          const grade = calcGrade(pct);
          return `
            <tr>
              <td><strong>${escHtml(m.subject || '—')}</strong></td>
              <td><span class="badge badge-primary" style="font-size:.72rem;">${escHtml(m.examType || '—')}</span></td>
              <td style="font-weight:700;">${m.marksObtained}</td>
              <td>${m.maxMarks}</td>
              <td>${pct}%</td>
              <td><span class="badge ${gradeColor(grade)}">${grade}</span></td>
            </tr>`;
        }).join('');

  document.getElementById('marks-table-body').innerHTML = mrkRows;

  // ── Summary ──
  const overallMarksPct = totalMax === 0 ? 0 : Math.round((totalObtained / totalMax) * 100);
  const overallGrade    = totalMax === 0 ? '—' : calcGrade(overallMarksPct);
  const subjectCount    = new Set([...attSubjects, ...Object.keys(mrkBySubject)]).size;

  document.getElementById('r-attendance-pct').textContent  = `${overallAttPct}%`;
  document.getElementById('r-total-marks-pct').textContent = totalMax === 0 ? 'N/A' : `${overallMarksPct}%`;
  document.getElementById('r-subjects-count').textContent  = subjectCount;
  document.getElementById('r-overall-grade').textContent   = overallGrade;

  // Pass/Fail: attendance >= 75% AND marks grade not F
  const hasFail = mrkRecs.some(m => calcGrade(m.maxMarks ? Math.round((m.marksObtained/m.maxMarks)*100) : 0) === 'F');
  const hasLowAtt = attSubjects.some(sub => {
    const s = attBySubject[sub];
    return Math.round((s.present / s.total) * 100) < 75;
  });
  const passed = !hasFail && !hasLowAtt && (totalClasses > 0 || mrkRecs.length > 0);

  document.getElementById('result-badge-wrap').innerHTML = `
    <span class="result-badge ${passed ? 'result-pass' : 'result-fail'}">
      ${passed ? '✅ PASS' : '⚠️ NEEDS ATTENTION'}
    </span>`;
}

// ── Public API ────────────────────────────────────────────────
window.reportApp = {
  loadReport,
  async logout() {
    await signOut(auth);
    window.location.href = 'login.html';
  }
};

// ── Utility ───────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
