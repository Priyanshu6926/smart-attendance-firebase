// ============================================================
// js/assignments.js  –  Assignments Logic (Student + Admin)
// Admin: post/edit/delete, view submissions
// Student: view assignments, mark as submitted
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs, setDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const assignList   = document.getElementById('assignments-list');
const assignAlert  = document.getElementById('assign-alert');
const assignSub    = document.getElementById('assign-subtitle');
const modalOverlay = document.getElementById('assign-modal');
const modalAlert   = document.getElementById('assign-modal-alert');
const saveBtn      = document.getElementById('assign-save-btn');

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let allAssigns  = [];
let mySubmits   = {};   // { assignId: submissionData }
let allStudents = {};   // { uid: { name, email } }
let filterMode  = 'all';
let editingId   = null;
let unsubAssign = null;

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';
  if (currentRole === 'admin') {
    adminBtnWrap.classList.remove('hidden');
    assignSub.textContent = 'Post assignments and track student submissions.';
    await loadAllStudents();
  } else {
    assignSub.textContent = 'Your pending and completed assignments.';
    await loadMySubmissions();
  }
  document.getElementById('a-due').value = new Date(Date.now() + 7*86400000).toLocaleDateString('en-CA');
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeAssignments();
});

async function loadAllStudents() {
  const snap = await getDocs(query(collection(db, 'users'), where('role','==','student')));
  snap.forEach(d => { allStudents[d.id] = { name: d.data().name, email: d.data().email }; });
}

async function loadMySubmissions() {
  const q = query(collection(db, 'submissions'), where('userId','==', currentUser.uid));
  const snap = await getDocs(q);
  snap.forEach(d => { mySubmits[d.data().assignmentId] = { id: d.id, ...d.data() }; });
}

// ── Live assignments listener ──────────────────────────────────
function subscribeAssignments() {
  const q = query(collection(db, 'assignments'), orderBy('dueDate','asc'));
  unsubAssign = onSnapshot(q, snap => {
    allAssigns = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAssignments();
    renderStats();
  }, () => {
    onSnapshot(collection(db, 'assignments'), snap => {
      allAssigns = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b) => (a.dueDate||'').localeCompare(b.dueDate||''));
      renderAssignments(); renderStats();
    });
  });
}

// ── Stats ─────────────────────────────────────────────────────
function renderStats() {
  const statsEl = document.getElementById('stats-row-assign');
  const today = todayStr();
  if (currentRole === 'student') {
    const total     = allAssigns.length;
    const submitted = allAssigns.filter(a => mySubmits[a.id]).length;
    const overdue   = allAssigns.filter(a => !mySubmits[a.id] && a.dueDate < today).length;
    statsEl.innerHTML = `
      <span class="badge badge-primary">${total} Total</span>
      <span class="badge badge-success">${submitted} Submitted</span>
      ${overdue > 0 ? `<span class="badge badge-danger">${overdue} Overdue</span>` : ''}`;
  } else {
    statsEl.innerHTML = `<span class="badge badge-primary">${allAssigns.length} Posted</span>`;
  }
}

// ── Render Assignments ─────────────────────────────────────────
function renderAssignments() {
  const today = todayStr();

  const filtered = allAssigns.filter(a => {
    if (filterMode === 'all')       return true;
    const submitted = !!mySubmits[a.id];
    const overdue   = !submitted && a.dueDate < today;
    if (filterMode === 'submitted') return submitted;
    if (filterMode === 'overdue')   return overdue;
    if (filterMode === 'pending')   return !submitted && !overdue;
    return true;
  });

  if (filtered.length === 0) {
    assignList.innerHTML = `
      <div class="card" style="text-align:center;padding:3rem;">
        <div style="font-size:2rem;margin-bottom:.75rem;">📭</div>
        <div style="font-weight:700;">No assignments found</div>
        <p class="text-muted text-sm mt-1">${currentRole==='admin' ? 'Post a new assignment to get started.' : 'You\'re all caught up!'}</p>
      </div>`;
    return;
  }

  assignList.innerHTML = `<div style="display:flex;flex-direction:column;gap:1rem;">` +
    filtered.map(a => {
      const submitted = mySubmits[a.id];
      const overdue   = !submitted && a.dueDate < today;
      const daysLeft  = daysDiff(a.dueDate);
      const status    = submitted ? 'submitted' : overdue ? 'overdue' : 'pending';

      const dueCls = submitted ? 'due-ok' : overdue ? 'due-overdue' : daysLeft <= 2 ? 'due-soon' : 'due-ok';
      const dueLabel = submitted
        ? '✅ Submitted'
        : overdue
          ? '❌ Overdue'
          : daysLeft === 0 ? '⚠️ Due Today'
          : daysLeft === 1 ? '⚠️ Due Tomorrow'
          : `📅 ${daysLeft} days left`;

      const subCount = a.submissionCount || 0;

      return `
        <div class="assignment-card status-${status}">
          <div class="assignment-meta">
            <span class="badge badge-primary" style="font-size:.7rem;">${escHtml(a.subject)}</span>
            <span>Due: ${formatDate(a.dueDate)}</span>
            ${a.maxMarks ? `<span>· ${a.maxMarks} marks</span>` : ''}
            ${currentRole==='admin' ? `<span>· ${subCount} submission${subCount!==1?'s':''}</span>` : ''}
          </div>
          <div class="assignment-title">${escHtml(a.title)}</div>
          ${a.description ? `<div class="assignment-desc">${escHtml(a.description)}</div>` : ''}
          <div class="assignment-footer">
            <span class="due-countdown ${dueCls}">${dueLabel}</span>
            <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
              ${currentRole === 'student' && !submitted && !overdue
                ? `<button class="btn btn-success btn-sm" onclick="window.assignApp.submitAssignment('${a.id}')">✔ Mark as Submitted</button>`
                : ''}
              ${currentRole === 'student' && submitted
                ? `<span class="text-muted text-xs">Submitted ${formatDate(submitted.submittedAt?.toDate?.() || new Date())}</span>`
                : ''}
              ${currentRole === 'admin'
                ? `<button class="btn btn-outline btn-sm" onclick="window.assignApp.viewSubmissions('${a.id}')">👁 Submissions</button>
                   <button class="action-btn action-btn-edit" onclick="window.assignApp.openModal('${a.id}')">✏️</button>
                   <button class="action-btn action-btn-delete" onclick="window.assignApp.deleteAssignment('${a.id}')">🗑️</button>`
                : ''}
            </div>
          </div>
        </div>`;
    }).join('') + '</div>';
}

// ── Submit Assignment (Student) ────────────────────────────────
async function submitAssignment(assignId) {
  if (mySubmits[assignId]) { showToast('Already submitted!', 'warning'); return; }
  const assign = allAssigns.find(a => a.id === assignId);
  try {
    const subDocId = `${currentUser.uid}_${assignId}`;
    await setDoc(doc(db, 'submissions', subDocId), {
      assignmentId: assignId,
      userId:       currentUser.uid,
      userName:     currentUser.name,
      userEmail:    currentUser.email,
      submittedAt:  Timestamp.now()
    });
    // Increment submission count on assignment doc
    await updateDoc(doc(db, 'assignments', assignId), {
      submissionCount: (assign.submissionCount || 0) + 1
    });
    mySubmits[assignId] = { assignmentId: assignId, submittedAt: Timestamp.now() };
    renderAssignments(); renderStats();
    showToast(`"${assign.title}" marked as submitted!`, 'success');
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
  }
}

// ── View Submissions (Admin) ───────────────────────────────────
async function viewSubmissions(assignId) {
  const assign = allAssigns.find(a => a.id === assignId);
  document.getElementById('sub-modal-title').textContent = `📊 Submissions — ${assign?.title}`;

  const q    = query(collection(db, 'submissions'), where('assignmentId','==', assignId));
  const snap = await getDocs(q);
  const subs = snap.docs.map(d => d.data());
  const submittedUids = new Set(subs.map(s => s.userId));
  const notSubmitted  = Object.entries(allStudents).filter(([uid]) => !submittedUids.has(uid));

  const body = document.getElementById('sub-modal-body');
  body.innerHTML = `
    <div class="flex-between mb-2">
      <span class="badge badge-success">${subs.length} submitted</span>
      <span class="badge badge-danger">${notSubmitted.length} not submitted</span>
    </div>
    ${subs.length > 0 ? `
      <div class="section-title" style="font-size:.8rem;margin-bottom:.5rem;">✅ Submitted</div>
      ${subs.map(s => `
        <div class="submission-item">
          <div style="flex:1;font-size:.875rem;font-weight:600;">${escHtml(s.userName||'—')}</div>
          <div class="text-muted text-xs">${formatDate(s.submittedAt?.toDate?.() || new Date())}</div>
        </div>`).join('')}` : ''}
    ${notSubmitted.length > 0 ? `
      <div class="section-title" style="font-size:.8rem;margin-top:1rem;margin-bottom:.5rem;">❌ Not Submitted</div>
      ${notSubmitted.map(([,s]) => `
        <div class="submission-item" style="opacity:.6;">
          <div style="flex:1;font-size:.875rem;">${escHtml(s.name)}</div>
          <span class="badge badge-danger" style="font-size:.7rem;">Missing</span>
        </div>`).join('')}` : ''}`;
  document.getElementById('submissions-modal').classList.remove('hidden');
}
function closeSubModal() { document.getElementById('submissions-modal').classList.add('hidden'); }

// ── Modal (Admin) ─────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const a = id ? allAssigns.find(x => x.id === id) : null;
  document.getElementById('assign-modal-title').textContent = id ? '✏️ Edit Assignment' : '📋 New Assignment';
  document.getElementById('a-title').value   = a?.title       || '';
  document.getElementById('a-subject').value = a?.subject     || '';
  document.getElementById('a-due').value     = a?.dueDate     || new Date(Date.now()+7*86400000).toLocaleDateString('en-CA');
  document.getElementById('a-desc').value    = a?.description || '';
  document.getElementById('a-marks').value   = a?.maxMarks    || '';
  saveBtn.textContent = id ? 'Update' : 'Post Assignment';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveAssignment() {
  const title   = document.getElementById('a-title').value.trim();
  const subject = document.getElementById('a-subject').value.trim();
  const due     = document.getElementById('a-due').value;
  const desc    = document.getElementById('a-desc').value.trim();
  const marks   = parseInt(document.getElementById('a-marks').value) || null;

  if (!title)   { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Title required.</div>'; return; }
  if (!subject) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Subject required.</div>'; return; }
  if (!due)     { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Due date required.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = { title, subject, dueDate: due, description: desc,
    ...(marks ? { maxMarks: marks } : {}),
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'assignments', editingId), data);
      showToast('Assignment updated.', 'success');
    } else {
      await addDoc(collection(db, 'assignments'), { ...data,
        createdAt: Timestamp.now(), createdBy: currentUser.uid, submissionCount: 0 });
      showToast('Assignment posted!', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Post Assignment';
  }
}

async function deleteAssignment(id) {
  const a = allAssigns.find(x => x.id === id);
  if (!confirm(`Delete assignment "${a?.title}"?`)) return;
  try { await deleteDoc(doc(db, 'assignments', id)); showToast('Assignment deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Public API ────────────────────────────────────────────────
window.assignApp = {
  setFilter(f) {
    filterMode = f;
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p.dataset.filter === f));
    renderAssignments();
  },
  openModal, closeModal, saveAssignment, deleteAssignment,
  submitAssignment, viewSubmissions, closeSubModal,
  async logout() { if (unsubAssign) unsubAssign(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function todayStr() { return new Date().toLocaleDateString('en-CA'); }
function daysDiff(dateStr) {
  const today = new Date(); today.setHours(0,0,0,0);
  const due   = new Date(dateStr + 'T00:00:00');
  return Math.ceil((due - today) / 86400000);
}
function formatDate(val) {
  if (!val) return '—';
  const d = typeof val === 'string' ? new Date(val + 'T00:00:00') : val;
  return d.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
