// ============================================================
// js/library.js  –  Library Book Tracker Logic
// Admin: add/edit/delete books, issue/return books
// Student: browse books, check availability, see own issued books
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;
let allBooks     = [];
let allIssues    = [];      // all active issues
let allStudents  = {};
let tabMode      = 'all';
let issuingBookId= null;
let editingBookId= null;
let unsubBooks   = null;
let unsubIssues  = null;

const BOOK_COLORS = ['book-color-0','book-color-1','book-color-2','book-color-3','book-color-4','book-color-5','book-color-6'];
const BOOK_EMOJIS = ['📘','📗','📕','📙','📓','📔','📒'];

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const booksGrid    = document.getElementById('books-grid');
const libStatsRow  = document.getElementById('lib-stats-row');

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
    document.getElementById('lib-subtitle').textContent = 'Manage books, issue copies and track returns.';
    await loadStudents();
    populateStudentSelect();
  } else {
    document.getElementById('my-books-tab').textContent = '📗 My Borrowed';
    document.getElementById('lib-subtitle').textContent = 'Browse available books and check your borrowed books.';
  }

  // Default issue due date = 14 days from now
  document.getElementById('i-due').value = new Date(Date.now()+14*86400000).toLocaleDateString('en-CA');

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeBooks();
  subscribeIssues();
});

async function loadStudents() {
  const snap = await getDocs(query(collection(db, 'users'), where('role','==','student')));
  snap.forEach(d => { allStudents[d.id] = { name: d.data().name, email: d.data().email, rollNumber: d.data().rollNumber||'—' }; });
}

function populateStudentSelect() {
  const sel = document.getElementById('i-student');
  sel.innerHTML = '<option value="">— Select Student —</option>' +
    Object.entries(allStudents)
      .sort((a,b) => a[1].name.localeCompare(b[1].name))
      .map(([uid,s]) => `<option value="${uid}">${escHtml(s.name)} (${escHtml(s.rollNumber)})</option>`)
      .join('');
}

// ── Live listeners ────────────────────────────────────────────
function subscribeBooks() {
  const q = query(collection(db, 'books'), orderBy('createdAt','desc'));
  unsubBooks = onSnapshot(q, snap => {
    allBooks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderBooks(); renderStats();
  }, () => {
    onSnapshot(collection(db, 'books'), snap => {
      allBooks = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b) => (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
      renderBooks(); renderStats();
    });
  });
}

function subscribeIssues() {
  const q = query(collection(db, 'bookIssues'), where('returned','==', false));
  unsubIssues = onSnapshot(q, snap => {
    allIssues = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderBooks(); renderStats();
  }, () => {
    onSnapshot(collection(db, 'bookIssues'), snap => {
      allIssues = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => !i.returned);
      renderBooks(); renderStats();
    });
  });
}

// ── Stats ─────────────────────────────────────────────────────
function renderStats() {
  const totalBooks  = allBooks.reduce((s,b) => s + (b.totalCopies||1), 0);
  const issuedCount = allIssues.length;
  const available   = Math.max(0, totalBooks - issuedCount);
  const today       = new Date(); today.setHours(0,0,0,0);
  const overdue     = allIssues.filter(i => i.dueDate && new Date(i.dueDate+'T00:00:00') < today).length;

  libStatsRow.innerHTML = [
    { label:'Total Books',  value: totalBooks,   color:'var(--text-primary)' },
    { label:'Available',    value: available,    color:'var(--success)' },
    { label:'Issued Out',   value: issuedCount,  color:'var(--warning)' },
    { label:'Overdue',      value: overdue,      color:'var(--danger)' },
  ].map(s => `
    <div style="text-align:center;padding:.625rem 1rem;background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius-sm);">
      <div style="font-size:1.3rem;font-weight:900;color:${s.color};">${s.value}</div>
      <div class="text-muted text-xs">${s.label}</div>
    </div>`).join('');
}

// ── Render books grid ─────────────────────────────────────────
function renderBooks() {
  const search = (document.getElementById('lib-search')?.value||'').toLowerCase().trim();
  const today  = new Date(); today.setHours(0,0,0,0);

  let filtered = allBooks.filter(b => {
    if (tabMode === 'available') {
      const issued = allIssues.filter(i => i.bookId === b.id).length;
      return issued < (b.totalCopies||1);
    }
    if (tabMode === 'issued') {
      const issued = allIssues.filter(i => i.bookId === b.id).length;
      return issued >= (b.totalCopies||1);
    }
    if (tabMode === 'mine') {
      return allIssues.some(i => i.bookId === b.id && i.userId === currentUser.uid);
    }
    return true;
  });

  if (search) {
    filtered = filtered.filter(b =>
      (b.title||'').toLowerCase().includes(search) ||
      (b.author||'').toLowerCase().includes(search) ||
      (b.subject||'').toLowerCase().includes(search)
    );
  }

  if (filtered.length === 0) {
    booksGrid.innerHTML = `<div class="card" style="text-align:center;padding:3rem;grid-column:1/-1;">
      <div style="font-size:2rem;margin-bottom:.75rem;">📚</div>
      <div style="font-weight:700;">No books found</div>
      <p class="text-muted text-sm mt-1">${currentRole==='admin'?'Click "+ Add Book" to add one.':'No books in this category.'}</p>
    </div>`;
    return;
  }

  booksGrid.innerHTML = filtered.map((b, idx) => {
    const colorCls = BOOK_COLORS[idx % BOOK_COLORS.length];
    const emoji    = BOOK_EMOJIS[idx % BOOK_EMOJIS.length];
    const issued   = allIssues.filter(i => i.bookId === b.id).length;
    const available= Math.max(0, (b.totalCopies||1) - issued);
    const myIssue  = allIssues.find(i => i.bookId === b.id && i.userId === currentUser.uid);

    let availCls, availLabel;
    if (available === 0)      { availCls = 'avail-issued';    availLabel = '📤 All Copies Issued'; }
    else if (available <= 2)  { availCls = 'avail-limited';   availLabel = `⚠️ Only ${available} left`; }
    else                      { availCls = 'avail-available'; availLabel = `✅ ${available} Available`; }

    const isOverdue = myIssue && myIssue.dueDate && new Date(myIssue.dueDate+'T00:00:00') < today;

    return `
      <div class="book-card">
        <div class="book-card-inner">
          <div class="book-cover ${colorCls}">${emoji}</div>
          <div class="book-info">
            <div class="book-title">${escHtml(b.title)}</div>
            <div class="book-author">by ${escHtml(b.author||'Unknown')}</div>
            <div class="book-meta">
              ${b.subject ? `<span class="badge badge-primary" style="font-size:.68rem;">${escHtml(b.subject)}</span>` : ''}
              <span class="avail-badge ${availCls}">${availLabel}</span>
            </div>
            ${b.isbn ? `<div class="text-muted text-xs mt-1">ISBN: ${escHtml(b.isbn)}</div>` : ''}
            ${b.description ? `<div class="text-muted text-xs mt-1">${escHtml(b.description.slice(0,80))}${b.description.length>80?'…':''}</div>` : ''}
          </div>
        </div>

        ${myIssue ? `
          <div style="margin-top:.75rem;padding:.625rem .875rem;background:${isOverdue?'rgba(239,68,68,.08)':'rgba(16,185,129,.07)'};border:1px solid ${isOverdue?'rgba(239,68,68,.25)':'rgba(16,185,129,.2)'};border-radius:var(--radius-xs);font-size:.78rem;">
            📗 Borrowed by you · Due: ${formatDate(myIssue.dueDate)}
            ${isOverdue ? '<span class="badge badge-danger" style="font-size:.65rem;margin-left:.3rem;">OVERDUE</span>' : ''}
          </div>` : ''}

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:.875rem;flex-wrap:wrap;gap:.4rem;">
          <span class="text-muted text-xs">${b.totalCopies||1} total · ${issued} issued</span>
          <div style="display:flex;gap:.4rem;flex-wrap:wrap;">
            ${currentRole === 'admin' ? `
              <button class="btn btn-outline btn-sm" onclick="window.libApp.openIssuesView('${b.id}')">📋 Issues</button>
              <button class="btn btn-success btn-sm" onclick="window.libApp.openIssueModal('${b.id}')" ${available===0?'disabled':''}>📤 Issue</button>
              <button class="action-btn action-btn-edit"   onclick="window.libApp.openBookModal('${b.id}')">✏️</button>
              <button class="action-btn action-btn-delete" onclick="window.libApp.deleteBook('${b.id}')">🗑️</button>` : ''}
          </div>
        </div>
      </div>`;
  }).join('');
}

// ── Add/Edit Book Modal ────────────────────────────────────────
function openBookModal(id = null) {
  editingBookId = id;
  const b = id ? allBooks.find(x => x.id === id) : null;
  document.getElementById('book-modal-title').textContent = id ? '✏️ Edit Book' : '📚 Add Book';
  document.getElementById('b-title').value   = b?.title       || '';
  document.getElementById('b-author').value  = b?.author      || '';
  document.getElementById('b-subject').value = b?.subject     || '';
  document.getElementById('b-total').value   = b?.totalCopies || 1;
  document.getElementById('b-isbn').value    = b?.isbn        || '';
  document.getElementById('b-desc').value    = b?.description || '';
  document.getElementById('book-save-btn').textContent = id ? 'Update' : 'Add Book';
  document.getElementById('book-modal-alert').innerHTML = '';
  document.getElementById('book-modal').classList.remove('hidden');
}
function closeBookModal() { document.getElementById('book-modal').classList.add('hidden'); editingBookId = null; }

async function saveBook() {
  const title   = document.getElementById('b-title').value.trim();
  const author  = document.getElementById('b-author').value.trim();
  const subject = document.getElementById('b-subject').value.trim();
  const total   = parseInt(document.getElementById('b-total').value) || 1;
  const isbn    = document.getElementById('b-isbn').value.trim();
  const desc    = document.getElementById('b-desc').value.trim();
  const alertEl = document.getElementById('book-modal-alert');
  const btn     = document.getElementById('book-save-btn');

  if (!title)  { alertEl.innerHTML = '<div class="alert alert-error">⚠️ Title required.</div>'; return; }
  if (!author) { alertEl.innerHTML = '<div class="alert alert-error">⚠️ Author required.</div>'; return; }

  btn.disabled = true; btn.innerHTML = '<span class="loader"></span>';
  const data = { title, author, subject, totalCopies: total, isbn, description: desc,
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };
  try {
    if (editingBookId) {
      await updateDoc(doc(db, 'books', editingBookId), data);
      showToast('Book updated.', 'success');
    } else {
      await addDoc(collection(db, 'books'), { ...data, createdAt: Timestamp.now(), createdBy: currentUser.uid });
      showToast('Book added!', 'success');
    }
    closeBookModal();
  } catch (err) { alertEl.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`; }
  finally { btn.disabled = false; btn.textContent = editingBookId ? 'Update' : 'Add Book'; }
}

async function deleteBook(id) {
  const b = allBooks.find(x => x.id === id);
  if (!confirm(`Delete "${b?.title}"?`)) return;
  try { await deleteDoc(doc(db, 'books', id)); showToast('Book deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Issue Book Modal ──────────────────────────────────────────
function openIssueModal(bookId) {
  issuingBookId = bookId;
  const b = allBooks.find(x => x.id === bookId);
  document.getElementById('issue-modal-title').textContent = `📤 Issue: ${b?.title}`;
  document.getElementById('i-student').value = '';
  document.getElementById('i-due').value     = new Date(Date.now()+14*86400000).toLocaleDateString('en-CA');
  document.getElementById('issue-modal-alert').innerHTML = '';
  document.getElementById('issue-save-btn').textContent = 'Issue';
  document.getElementById('issue-modal').classList.remove('hidden');
}
function closeIssueModal() { document.getElementById('issue-modal').classList.add('hidden'); issuingBookId = null; }

async function issueBook() {
  const studentId = document.getElementById('i-student').value;
  const dueDate   = document.getElementById('i-due').value;
  const alertEl   = document.getElementById('issue-modal-alert');
  const btn       = document.getElementById('issue-save-btn');
  const book      = allBooks.find(x => x.id === issuingBookId);

  if (!studentId) { alertEl.innerHTML = '<div class="alert alert-error">⚠️ Select a student.</div>'; return; }
  if (!dueDate)   { alertEl.innerHTML = '<div class="alert alert-error">⚠️ Set a due date.</div>'; return; }

  // Check already issued to this student
  if (allIssues.some(i => i.bookId === issuingBookId && i.userId === studentId)) {
    alertEl.innerHTML = '<div class="alert alert-error">⚠️ This student already has this book.</div>'; return;
  }

  btn.disabled = true; btn.innerHTML = '<span class="loader"></span>';
  const student = allStudents[studentId] || {};
  try {
    await addDoc(collection(db, 'bookIssues'), {
      bookId:      issuingBookId,
      bookTitle:   book?.title || '—',
      userId:      studentId,
      userName:    student.name  || '—',
      userEmail:   student.email || '—',
      dueDate,     returned: false,
      issuedAt:    Timestamp.now(),
      issuedBy:    currentUser.uid
    });
    closeIssueModal();
    showToast(`"${book?.title}" issued to ${student.name}. Due: ${formatDate(dueDate)}`, 'success');
  } catch (err) { alertEl.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`; }
  finally { btn.disabled = false; btn.textContent = 'Issue'; }
}

// ── View Issues ───────────────────────────────────────────────
async function openIssuesView(bookId) {
  const book   = allBooks.find(x => x.id === bookId);
  const issues = allIssues.filter(i => i.bookId === bookId);
  const today  = new Date(); today.setHours(0,0,0,0);

  document.getElementById('issues-view-title').textContent = `📋 Issued — ${book?.title}`;

  const body = document.getElementById('issues-view-body');
  body.innerHTML = issues.length === 0
    ? '<p class="text-muted text-center" style="padding:2rem;">All copies available — none issued.</p>'
    : issues.map(iss => {
        const isOverdue = iss.dueDate && new Date(iss.dueDate+'T00:00:00') < today;
        return `
          <div class="issue-record ${isOverdue?'overdue-highlight':''}">
            <div style="flex:1;">
              <div style="font-weight:600;font-size:.875rem;">${escHtml(iss.userName||'—')}</div>
              <div class="text-muted text-xs">${escHtml(iss.userEmail||'—')}</div>
              <div class="text-xs mt-1" style="color:${isOverdue?'var(--danger)':'var(--text-muted)'};">
                Due: ${formatDate(iss.dueDate)} ${isOverdue?'⚠️ OVERDUE':''}
              </div>
            </div>
            <button class="btn btn-success btn-sm" onclick="window.libApp.returnBook('${iss.id}','${bookId}')">↩ Return</button>
          </div>`;
      }).join('');

  document.getElementById('issues-view-modal').classList.remove('hidden');
}
function closeIssuesView() { document.getElementById('issues-view-modal').classList.add('hidden'); }

async function returnBook(issueId, bookId) {
  const iss = allIssues.find(x => x.id === issueId);
  if (!confirm(`Mark "${iss?.bookTitle}" as returned by ${iss?.userName}?`)) return;
  try {
    await updateDoc(doc(db, 'bookIssues', issueId), { returned: true, returnedAt: Timestamp.now() });
    showToast(`Book returned by ${iss?.userName}.`, 'success');
    // Refresh issues view
    await new Promise(r => setTimeout(r, 400));
    closeIssuesView();
  } catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Search ────────────────────────────────────────────────────
function applySearch() { renderBooks(); }

// ── Public API ────────────────────────────────────────────────
window.libApp = {
  setTab(t) {
    tabMode = t;
    document.querySelectorAll('.lib-tab').forEach((tab,i) =>
      tab.classList.toggle('active', ['all','available','issued','mine'][i] === t));
    renderBooks();
  },
  applySearch,
  openBookModal, closeBookModal, saveBook, deleteBook,
  openIssueModal, closeIssueModal, issueBook,
  openIssuesView, closeIssuesView, returnBook,
  async logout() {
    if (unsubBooks)  unsubBooks();
    if (unsubIssues) unsubIssues();
    await signOut(auth); window.location.href = 'login.html';
  }
};

// ── Utility ───────────────────────────────────────────────────
function formatDate(s) {
  if (!s) return '—';
  return new Date(s+'T00:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
