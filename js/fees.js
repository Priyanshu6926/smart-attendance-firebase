// ============================================================
// js/fees.js  –  Fee Management Logic (Admin + Student)
// Admin: record/edit/delete fee payments, export CSV, stats
// Student: view own fee status, payment history, overdue alert
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const feeList      = document.getElementById('fee-list');
const feeCount     = document.getElementById('fee-count');
const feeStats     = document.getElementById('fee-stats');
const feeAlert     = document.getElementById('fee-alert');
const modalOverlay = document.getElementById('fee-modal');
const modalAlert   = document.getElementById('fee-modal-alert');
const saveBtn      = document.getElementById('fee-save-btn');

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let allFees     = [];
let allStudents = {};
let editingId   = null;
let unsubFees   = null;

const STATUS_CONFIG = {
  Paid:    { icon:'✅', cls:'badge-success', cardCls:'fee-paid',    color:'var(--success)' },
  Pending: { icon:'⏳', cls:'badge-warning', cardCls:'fee-pending', color:'var(--warning)' },
  Partial: { icon:'🔵', cls:'badge-primary', cardCls:'fee-partial', color:'var(--primary-light)' },
  Overdue: { icon:'❌', cls:'badge-danger',  cardCls:'fee-overdue', color:'var(--danger)' },
};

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
    document.getElementById('export-btn-wrap').classList.remove('hidden');
    document.getElementById('fee-subtitle').textContent = 'Record and track student fee payments.';
    await loadStudents();
    populateStudentSelect();
  } else {
    document.getElementById('fee-subtitle').textContent = 'Your fee status and payment history.';
    // Hide admin-only controls
    document.getElementById('fee-search').closest('.card').classList.add('hidden');
  }

  // Set default due date = 30 days from now
  document.getElementById('f-due').value = new Date(Date.now() + 30*86400000).toLocaleDateString('en-CA');

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeFees();
});

async function loadStudents() {
  const snap = await getDocs(query(collection(db, 'users'), where('role','==','student')));
  snap.forEach(d => { allStudents[d.id] = { name: d.data().name, email: d.data().email, rollNumber: d.data().rollNumber || '—' }; });
}

function populateStudentSelect() {
  const sel = document.getElementById('f-student');
  sel.innerHTML = '<option value="">— Select Student —</option>' +
    Object.entries(allStudents)
      .sort((a,b) => a[1].name.localeCompare(b[1].name))
      .map(([uid,s]) => `<option value="${uid}">${escHtml(s.name)} (${escHtml(s.rollNumber)})</option>`)
      .join('');
}

// ── Live listener ─────────────────────────────────────────────
function subscribeFees() {
  let q;
  if (currentRole === 'admin') {
    q = query(collection(db, 'fees'), orderBy('createdAt', 'desc'));
  } else {
    q = query(collection(db, 'fees'), where('studentId','==', currentUser.uid), orderBy('createdAt','desc'));
  }
  unsubFees = onSnapshot(q, snap => {
    allFees = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    applyFilters();
    renderStats();
  }, () => {
    // Fallback without index
    const q2 = currentRole === 'admin'
      ? collection(db, 'fees')
      : query(collection(db, 'fees'), where('studentId','==', currentUser.uid));
    onSnapshot(q2, snap => {
      allFees = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b) => (b.createdAt?.seconds||0) - (a.createdAt?.seconds||0));
      applyFilters(); renderStats();
    });
  });
}

// ── Stats (Admin) ─────────────────────────────────────────────
function renderStats() {
  if (currentRole !== 'admin') { feeStats.classList.add('hidden'); return; }

  const totalAmt    = allFees.reduce((s,f) => s + (f.totalAmount||0), 0);
  const collectedAmt= allFees.reduce((s,f) => s + (f.amountPaid||0), 0);
  const pendingAmt  = totalAmt - collectedAmt;
  const overdueCount= allFees.filter(f => f.status === 'Overdue').length;

  feeStats.innerHTML = [
    { label:'Total Billed', value:`₹${fmt(totalAmt)}`, color:'var(--text-primary)' },
    { label:'Collected',    value:`₹${fmt(collectedAmt)}`, color:'var(--success)' },
    { label:'Pending Dues', value:`₹${fmt(pendingAmt)}`, color:'var(--warning)' },
    { label:'Overdue',      value:overdueCount, color:'var(--danger)' },
  ].map(s => `
    <div class="fee-stat-card">
      <div class="fee-stat-value" style="color:${s.color}">${s.value}</div>
      <div class="fee-stat-label">${s.label}</div>
    </div>`).join('');
}

// ── Filters ───────────────────────────────────────────────────
function applyFilters() {
  const search  = (document.getElementById('fee-search')?.value  || '').toLowerCase().trim();
  const statusF = document.getElementById('fee-status-f')?.value || '';
  const typeF   = document.getElementById('fee-type-f')?.value   || '';

  const filtered = allFees.filter(f => {
    const name = (f.studentName || allStudents[f.studentId]?.name || '').toLowerCase();
    return (!search  || name.includes(search))
        && (!statusF || f.status   === statusF)
        && (!typeF   || f.feeType  === typeF);
  });

  feeCount.textContent = `${filtered.length} record${filtered.length !== 1 ? 's' : ''}`;
  renderFees(filtered);
}

function clearFilters() {
  document.getElementById('fee-search').value   = '';
  document.getElementById('fee-status-f').value = '';
  document.getElementById('fee-type-f').value   = '';
  applyFilters();
}

// ── Render ────────────────────────────────────────────────────
function renderFees(records) {
  if (records.length === 0) {
    feeList.innerHTML = `<div class="card" style="text-align:center;padding:3rem;">
      <div style="font-size:2rem;margin-bottom:.75rem;">🎉</div>
      <div style="font-weight:700;">${currentRole==='admin' ? 'No fee records found' : 'No fee records yet'}</div>
      <p class="text-muted text-sm mt-1">${currentRole==='admin' ? 'Use "+ Record Payment" to add one.' : 'Contact admin if you have a query.'}</p>
    </div>`;
    return;
  }

  feeList.innerHTML = records.map(f => {
    const cfg      = STATUS_CONFIG[f.status] || STATUS_CONFIG.Pending;
    const pct      = f.totalAmount ? Math.min(100, Math.round((f.amountPaid||0) / f.totalAmount * 100)) : 0;
    const remaining= Math.max(0, (f.totalAmount||0) - (f.amountPaid||0));
    const name     = f.studentName || allStudents[f.studentId]?.name || '—';
    const roll     = allStudents[f.studentId]?.rollNumber || '—';
    const initials = name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();

    return `
      <div class="fee-student-card ${cfg.cardCls}">
        <div class="fee-avatar">${initials}</div>
        <div style="flex:1;min-width:0;">
          ${currentRole === 'admin' ? `<div style="font-weight:700;font-size:.9rem;">${escHtml(name)} <span class="text-muted text-xs">(${escHtml(roll)})</span></div>` : ''}
          <div class="flex-between mt-1" style="flex-wrap:wrap;gap:.5rem;">
            <span style="font-size:.82rem;color:var(--text-muted);">${escHtml(f.feeType||'—')} · ${escHtml(f.semester||'—')}</span>
            <span class="badge ${cfg.cls}" style="font-size:.72rem;">${cfg.icon} ${f.status}</span>
          </div>
          <div style="margin:.6rem 0;">
            <div class="flex-between text-xs mb-1" style="color:var(--text-muted);">
              <span>₹${fmt(f.amountPaid||0)} paid of ₹${fmt(f.totalAmount||0)}</span>
              <span style="font-weight:700;color:${cfg.color};">${pct}%</span>
            </div>
            <div class="progress-bar-wrapper">
              <div class="progress-bar-fill" style="width:${pct}%;background:${cfg.color};"></div>
            </div>
            ${remaining > 0 ? `<div class="text-xs" style="color:var(--text-dim);margin-top:.2rem;">Remaining: ₹${fmt(remaining)}</div>` : ''}
          </div>
          <div class="text-xs text-muted">
            Due: ${formatDate(f.dueDate)}
            ${f.remarks ? ` · 📝 ${escHtml(f.remarks)}` : ''}
          </div>
        </div>
        ${currentRole === 'admin' ? `
          <div style="display:flex;flex-direction:column;gap:.35rem;flex-shrink:0;">
            <button class="action-btn action-btn-edit"   onclick="window.feeApp.openModal('${f.id}')">✏️</button>
            <button class="action-btn action-btn-delete" onclick="window.feeApp.deleteFee('${f.id}')">🗑️</button>
          </div>` : ''}
      </div>`;
  }).join('');
}

// ── Partial calc preview ──────────────────────────────────────
function calcPartial() {
  const total = parseFloat(document.getElementById('f-total').value) || 0;
  const paid  = parseFloat(document.getElementById('f-paid').value)  || 0;
  const preview = document.getElementById('partial-preview');
  if (total > 0 && paid >= 0) {
    const pct = Math.min(100, Math.round((paid/total)*100));
    document.getElementById('partial-pct').textContent  = `${pct}%`;
    document.getElementById('partial-bar').style.width  = `${pct}%`;
    document.getElementById('partial-remaining').textContent = fmt(Math.max(0, total - paid));
    preview.classList.remove('hidden');
    // Auto-set status
    const sel = document.getElementById('f-status');
    if (paid >= total)    sel.value = 'Paid';
    else if (paid > 0)    sel.value = 'Partial';
    else                  sel.value = 'Pending';
  } else {
    preview.classList.add('hidden');
  }
}

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const f = id ? allFees.find(x => x.id === id) : null;
  document.getElementById('fee-modal-title').textContent = id ? '✏️ Edit Fee Record' : '💰 Record Fee Payment';
  document.getElementById('f-student').value  = f?.studentId  || '';
  document.getElementById('f-type').value     = f?.feeType    || 'Tuition Fee';
  document.getElementById('f-semester').value = f?.semester   || '';
  document.getElementById('f-total').value    = f?.totalAmount|| '';
  document.getElementById('f-paid').value     = f?.amountPaid || '';
  document.getElementById('f-status').value   = f?.status     || 'Pending';
  document.getElementById('f-due').value      = f?.dueDate    || new Date(Date.now()+30*86400000).toLocaleDateString('en-CA');
  document.getElementById('f-remarks').value  = f?.remarks    || '';
  document.getElementById('student-select-wrap').style.display = id ? 'none' : '';
  saveBtn.textContent = id ? 'Update' : 'Save Record';
  modalAlert.innerHTML = '';
  document.getElementById('partial-preview').classList.add('hidden');
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveFee() {
  const studentId  = editingId ? allFees.find(x=>x.id===editingId)?.studentId : document.getElementById('f-student').value;
  const feeType    = document.getElementById('f-type').value;
  const semester   = document.getElementById('f-semester').value.trim();
  const totalAmount= parseFloat(document.getElementById('f-total').value) || 0;
  const amountPaid = parseFloat(document.getElementById('f-paid').value)  || 0;
  const status     = document.getElementById('f-status').value;
  const dueDate    = document.getElementById('f-due').value;
  const remarks    = document.getElementById('f-remarks').value.trim();

  if (!studentId) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Select a student.</div>'; return; }
  if (!semester)  { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Enter semester/year.</div>'; return; }
  if (totalAmount <= 0) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Enter total amount.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const student = allStudents[studentId] || {};
  const data = {
    studentId, feeType, semester, totalAmount, amountPaid, status, dueDate, remarks,
    studentName:  student.name  || '—',
    studentEmail: student.email || '—',
    updatedAt:    Timestamp.now(),
    updatedBy:    currentUser.uid
  };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'fees', editingId), data);
      showToast('Fee record updated.', 'success');
    } else {
      await addDoc(collection(db, 'fees'), { ...data, createdAt: Timestamp.now(), createdBy: currentUser.uid });
      showToast('Fee record saved.', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Save Record';
  }
}

async function deleteFee(id) {
  const f = allFees.find(x => x.id === id);
  if (!confirm(`Delete fee record for "${f?.studentName || '—'}"?`)) return;
  try { await deleteDoc(doc(db, 'fees', id)); showToast('Fee record deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── CSV Export ────────────────────────────────────────────────
function exportCSV() {
  const headers = ['Student','Roll No','Fee Type','Semester','Total (₹)','Paid (₹)','Remaining (₹)','Status','Due Date','Remarks'];
  const rows = allFees.map(f => [
    f.studentName || allStudents[f.studentId]?.name || '—',
    allStudents[f.studentId]?.rollNumber || '—',
    f.feeType, f.semester,
    f.totalAmount, f.amountPaid,
    Math.max(0,(f.totalAmount||0)-(f.amountPaid||0)),
    f.status, f.dueDate, f.remarks||''
  ]);
  const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const a   = document.createElement('a');
  a.href    = URL.createObjectURL(new Blob([csv], { type:'text/csv' }));
  a.download= `fee-records-${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  showToast('CSV exported!', 'success');
}

// ── Public API ────────────────────────────────────────────────
window.feeApp = {
  applyFilters, clearFilters, calcPartial,
  openModal, closeModal, saveFee, deleteFee, exportCSV,
  async logout() { if (unsubFees) unsubFees(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function fmt(n) { return Number(n).toLocaleString('en-IN'); }
function formatDate(s) {
  if (!s) return '—';
  return new Date(s+'T00:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
