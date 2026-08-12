// ============================================================
// js/nav.js  –  Shared Dynamic Navigation Component
// ============================================================

/**
 * Initializes navigation bar and mobile slide menu dynamically.
 * @param {'admin'|'student'|'public'} role - User role or public
 * @param {string} activePage - Current html page name (e.g., 'admin.html', 'analytics.html')
 * @param {object} options - Extra configuration options (e.g. userName)
 */
export function initNavigation(role = 'student', activePage = '', options = {}) {
  const navContainer = document.getElementById('navbar-root');
  if (!navContainer) return;

  const userName = options.userName || '';

  // Render navigation markup
  navContainer.innerHTML = buildNavHTML(role, activePage, userName);

  // Bind menu open/close handlers
  bindNavEvents();
}

function buildNavHTML(role, activePage, userName) {
  const isStudent = role === 'student';
  const isAdmin = role === 'admin';
  const brandTitle = isAdmin ? '🛡️ Admin Panel' : '🎓 Smart Attendance';
  const brandHref = isAdmin ? 'admin.html' : isStudent ? 'student.html' : 'index.html';

  const links = getNavLinks(role);

  const desktopLinksHTML = links.map(link => {
    const isActive = activePage === link.href;
    const activeClass = isActive ? 'btn-primary' : 'btn-outline';
    return `<a href="${link.href}" class="btn ${activeClass} btn-sm">${link.icon} ${link.label}</a>`;
  }).join('');

  const mobileSectionsHTML = getMobileSections(role).map(sec => `
    <div class="nav-mobile-section-label">${sec.label}</div>
    ${sec.links.map(link => {
      const isActive = activePage === link.href;
      return `
        <a href="${link.href}" class="nav-mobile-link ${isActive ? 'active' : ''}">
          <span class="nav-link-icon">${link.icon}</span> ${link.label}
        </a>`;
    }).join('')}
  `).join('');

  return `
    <!-- Mobile overlay + slide menu -->
    <div class="nav-mobile-overlay" id="nav-overlay"></div>
    <div class="nav-mobile-menu" id="nav-menu">
      <div class="nav-mobile-header">
        <span class="nav-mobile-title">${brandTitle}</span>
        <button class="nav-mobile-close" id="nav-mobile-close-btn">✕</button>
      </div>
      ${mobileSectionsHTML}
      <div class="nav-mobile-section-label">Account</div>
      <a href="profile.html" class="nav-mobile-link"><span class="nav-link-icon">👤</span> Profile</a>
      ${role !== 'public' ? `<button class="btn btn-danger btn-sm mt-1 w-full" id="nav-mobile-logout-btn">Logout</button>` : ''}
    </div>

    <!-- Main Navbar -->
    <nav class="navbar">
      <a href="${brandHref}" class="navbar-brand">${brandTitle}</a>
      
      <div class="navbar-right">
        ${userName ? `<span class="text-muted text-sm" id="nav-user-greeting">👋 ${userName}</span>` : ''}
        ${isStudent ? `
          <!-- Notification Bell -->
          <div class="notif-bell-wrapper">
            <button class="notif-bell-btn" id="notif-bell" aria-label="Notifications">
              🔔
              <span class="notif-badge" id="notif-badge"></span>
            </button>
            <div class="notif-dropdown" id="notif-dropdown">
              <div class="notif-header">
                🔔 Notifications
                <button class="btn-ghost btn-sm" id="notif-mark-read-btn">Mark read</button>
              </div>
              <div class="notif-list" id="notif-list">
                <div class="notif-empty">No notifications yet.</div>
              </div>
            </div>
          </div>
        ` : ''}
        
        ${desktopLinksHTML}
        ${role !== 'public' ? `<button class="btn btn-danger btn-sm" id="nav-desktop-logout-btn">Logout</button>` : ''}
      </div>

      <button class="nav-hamburger" id="nav-hamburger-btn" aria-label="Menu">
        <span></span><span></span><span></span>
      </button>
    </nav>
  `;
}

function getNavLinks(role) {
  if (role === 'admin') {
    return [
      { href: 'admin.html', icon: '📊', label: 'Dashboard' },
      { href: 'announcements.html', icon: '📣', label: 'Notices' },
      { href: 'analytics.html', icon: '📈', label: 'Analytics' },
      { href: 'leave.html', icon: '🏖️', label: 'Leaves' },
      { href: 'timetable.html', icon: '🗓️', label: 'Schedule' },
      { href: 'assignments.html', icon: '📋', label: 'Tasks' },
      { href: 'materials.html', icon: '📚', label: 'Notes' },
      { href: 'exams.html', icon: '📅', label: 'Exams' },
      { href: 'events.html', icon: '🎪', label: 'Events' },
      { href: 'library.html', icon: '📖', label: 'Library' },
      { href: 'fees.html', icon: '💰', label: 'Fees' },
      { href: 'marks.html', icon: '📝', label: 'Marks' },
      { href: 'report.html', icon: '📄', label: 'Reports' },
      { href: 'leaderboard.html', icon: '🏆', label: 'Board' },
      { href: 'idcard.html', icon: '🪪', label: 'ID Card' },
      { href: 'profile.html', icon: '👤', label: 'Profile' }
    ];
  } else if (role === 'student') {
    return [
      { href: 'student.html', icon: '🎓', label: 'Dashboard' },
      { href: 'announcements.html', icon: '📣', label: 'Notices' },
      { href: 'analytics.html', icon: '📊', label: 'Analytics' },
      { href: 'leave.html', icon: '🏖️', label: 'Leave' },
      { href: 'timetable.html', icon: '🗓️', label: 'Schedule' },
      { href: 'assignments.html', icon: '📋', label: 'Tasks' },
      { href: 'materials.html', icon: '📚', label: 'Notes' },
      { href: 'exams.html', icon: '📅', label: 'Exams' },
      { href: 'events.html', icon: '🎪', label: 'Events' },
      { href: 'library.html', icon: '📖', label: 'Library' },
      { href: 'fees.html', icon: '💰', label: 'Fees' },
      { href: 'report.html', icon: '📄', label: 'Report' },
      { href: 'leaderboard.html', icon: '🏆', label: 'Rank' },
      { href: 'idcard.html', icon: '🪪', label: 'ID Card' },
      { href: 'profile.html', icon: '👤', label: 'Profile' }
    ];
  }
  return [
    { href: 'login.html', icon: '🚀', label: 'Get Started' }
  ];
}

function getMobileSections(role) {
  const isAdmin = role === 'admin';
  return [
    {
      label: 'Smart Features',
      links: [
        { href: isAdmin ? 'admin.html' : 'student.html', icon: '🏠', label: 'Home Dashboard' },
        { href: 'announcements.html', icon: '📣', label: 'Notices' },
        { href: 'analytics.html', icon: '📊', label: 'Analytics' },
        { href: 'leave.html', icon: '🏖️', label: 'Leave Management' }
      ]
    },
    {
      label: 'Academic',
      links: [
        { href: 'timetable.html', icon: '🗓️', label: 'Schedule' },
        { href: 'assignments.html', icon: '📋', label: 'Assignments' },
        { href: 'materials.html', icon: '📚', label: 'Study Notes' },
        { href: 'exams.html', icon: '📅', label: 'Exams' },
        { href: 'marks.html', icon: '📝', label: 'Marks' },
        { href: 'report.html', icon: '📄', label: 'Report Card' },
        { href: 'leaderboard.html', icon: '🏆', label: 'Leaderboard' }
      ]
    },
    {
      label: 'Campus',
      links: [
        { href: 'events.html', icon: '🎪', label: 'Events' },
        { href: 'library.html', icon: '📖', label: 'Library' },
        { href: 'fees.html', icon: '💰', label: 'Fees' },
        { href: 'idcard.html', icon: '🪪', label: 'ID Card' }
      ]
    }
  ];
}

function bindNavEvents() {
  const overlay = document.getElementById('nav-overlay');
  const menu = document.getElementById('nav-menu');
  const hamburger = document.getElementById('nav-hamburger-btn');
  const closeBtn = document.getElementById('nav-mobile-close-btn');

  const openMenu = () => {
    menu?.classList.add('open');
    overlay?.classList.add('open');
    document.body.style.overflow = 'hidden';
  };

  const closeMenu = () => {
    menu?.classList.remove('open');
    overlay?.classList.remove('open');
    document.body.style.overflow = '';
  };

  hamburger?.addEventListener('click', openMenu);
  closeBtn?.addEventListener('click', closeMenu);
  overlay?.addEventListener('click', closeMenu);
}
