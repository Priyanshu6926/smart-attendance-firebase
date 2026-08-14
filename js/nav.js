// ============================================================
// js/nav.js  –  Stitch MCP Shared Navigation Component
// ============================================================

/**
 * Initializes Stitch MCP navigation bar and sidebar dynamically.
 * @param {'admin'|'student'|'public'} role - User role
 * @param {string} activePage - Current page filename (e.g. 'analytics.html')
 * @param {object} options - User options (e.g. userName)
 */
export function initNavigation(role = 'student', activePage = '', options = {}) {
  const navContainer = document.getElementById('navbar-root');
  if (!navContainer) return;

  const userName = options.userName || '';
  navContainer.innerHTML = buildNavHTML(role, activePage, userName);
  bindNavEvents();
}

function buildNavHTML(role, activePage, userName) {
  const isStudent = role === 'student';
  const isAdmin = role === 'admin';
  const brandTitle = isAdmin ? '🛡️ ACADEMIA' : '🎓 ACADEMIA';
  const brandSub = isAdmin ? 'Admin Console' : 'Smart Portal';
  const brandHref = isAdmin ? 'admin.html' : isStudent ? 'student.html' : 'index.html';

  const links = getNavLinks(role);

  const sidebarLinksHTML = links.map(link => {
    const isActive = activePage === link.href;
    const activeClass = isActive 
      ? 'border-l-4 border-[#00f1fe] bg-[#4b8eff]/15 text-[#00f1fe] font-semibold' 
      : 'text-gray-300 hover:bg-white/5 hover:text-white';
    return `
      <a href="${link.href}" class="flex items-center gap-3 py-3 px-4 rounded-xl text-sm transition-all ${activeClass}">
        <span class="material-symbols-outlined text-lg">${link.materialIcon}</span>
        <span>${link.label}</span>
      </a>
    `;
  }).join('');

  return `
    <!-- Mobile Navigation Drawer Overlay -->
    <div class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 hidden" id="nav-overlay"></div>
    <div class="fixed top-0 left-0 bottom-0 w-72 bg-[#121317] border-r border-white/10 p-6 z-50 transform -translate-x-full transition-transform duration-300 flex flex-col gap-4" id="nav-menu">
      <div class="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <span class="font-extrabold text-lg text-white">${brandTitle}</span>
          <p class="font-mono text-[10px] text-gray-400 uppercase">${brandSub}</p>
        </div>
        <button class="p-1 rounded-lg text-gray-400 hover:text-white" id="nav-mobile-close-btn">✕</button>
      </div>

      <div class="flex-grow overflow-y-auto space-y-1">
        ${sidebarLinksHTML}
      </div>

      <div class="pt-4 border-t border-white/10 flex flex-col gap-2">
        <button class="btn btn-outline text-xs w-full justify-center" id="nav-mobile-theme-toggle">🌗 Toggle Theme</button>
        <a href="profile.html" class="btn btn-outline text-xs w-full justify-center">👤 Profile</a>
        ${role !== 'public' ? `<button class="btn btn-danger text-xs w-full justify-center" id="nav-mobile-logout-btn">Logout</button>` : ''}
      </div>
    </div>

    <!-- Desktop Stitch MCP Fixed Sidebar (<aside>) -->
    <aside class="hidden md:flex flex-col h-full py-6 w-[260px] fixed left-0 top-0 bg-[#121317]/85 backdrop-blur-[20px] border-r border-white/10 shadow-2xl z-50">
      <div class="px-6 mb-8">
        <a href="${brandHref}" class="flex items-center gap-2 text-white">
          <span class="text-2xl">${isAdmin ? '🛡️' : '🎓'}</span>
          <h1 class="font-extrabold text-xl tracking-tight">ACADEMIA</h1>
        </a>
        <p class="font-mono text-[11px] text-[#00f1fe] mt-1 uppercase tracking-widest">${brandSub}</p>
      </div>

      <nav class="flex flex-col gap-1 px-3 flex-grow overflow-y-auto">
        ${sidebarLinksHTML}
      </nav>

      <div class="px-4 pt-4 border-t border-white/10">
        <a href="profile.html" class="flex items-center gap-3 p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all">
          <span class="w-8 h-8 rounded-full bg-gradient-to-r from-[#4b8eff] to-[#00f1fe] flex items-center justify-center font-bold text-xs text-white">
            ${userName ? userName.charAt(0).toUpperCase() : 'U'}
          </span>
          <div class="truncate">
            <p class="text-xs font-bold text-white truncate">${userName || 'User Profile'}</p>
            <p class="text-[10px] font-mono text-gray-400 uppercase">${role}</p>
          </div>
        </a>
      </div>
    </aside>

    <!-- Top Navigation Header (<header>) -->
    <header class="sticky top-0 right-0 w-full md:w-[calc(100%-260px)] md:ml-[260px] h-16 bg-[#121317]/70 backdrop-blur-[30px] border-b border-white/10 flex justify-between items-center px-4 md:px-8 z-40">
      <div class="flex items-center gap-3">
        <button class="md:hidden text-gray-300 hover:text-white p-2" id="nav-hamburger-btn">
          <span class="material-symbols-outlined">menu</span>
        </button>
        <span class="badge badge-success text-xs hidden sm:inline-flex items-center gap-1">
          <span class="realtime-dot"></span> Live Portal
        </span>
      </div>

      <div class="flex items-center gap-3">
        <button class="btn btn-outline text-xs p-2 rounded-full" id="nav-desktop-theme-toggle" title="Switch Theme">🌗</button>

        ${isStudent ? `
          <div class="notif-bell-wrapper relative">
            <button class="p-2 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-colors" id="notif-bell">
              <span class="material-symbols-outlined text-gray-300 text-lg">notifications</span>
              <span class="notif-badge" id="notif-badge"></span>
            </button>
            <div class="notif-dropdown absolute right-0 top-12 w-80 bg-[#121317] border border-white/15 rounded-xl shadow-2xl z-50 hidden" id="notif-dropdown">
              <div class="p-3 border-b border-white/10 font-bold text-sm flex justify-between items-center text-white">
                <span>Notifications</span>
                <button class="text-xs text-[#4b8eff] hover:underline" id="notif-mark-read-btn">Mark read</button>
              </div>
              <div class="notif-list max-h-60 overflow-y-auto" id="notif-list">
                <div class="p-4 text-center text-xs text-gray-400">No notifications yet.</div>
              </div>
            </div>
          </div>
        ` : ''}

        ${role !== 'public' ? `<button class="btn btn-danger text-xs px-3.5 py-1.5 rounded-full" id="nav-desktop-logout-btn">Logout</button>` : ''}
      </div>
    </header>
  `;
}

function getNavLinks(role) {
  if (role === 'admin') {
    return [
      { href: 'admin.html', materialIcon: 'admin_panel_settings', label: 'Dashboard' },
      { href: 'announcements.html', materialIcon: 'campaign', label: 'Notices' },
      { href: 'analytics.html', materialIcon: 'analytics', label: 'Analytics' },
      { href: 'leave.html', materialIcon: 'event_busy', label: 'Leave Approvals' },
      { href: 'timetable.html', materialIcon: 'calendar_today', label: 'Schedule' },
      { href: 'assignments.html', materialIcon: 'assignment', label: 'Tasks' },
      { href: 'materials.html', materialIcon: 'library_books', label: 'Study Notes' },
      { href: 'exams.html', materialIcon: 'quiz', label: 'Exams' },
      { href: 'marks.html', materialIcon: 'grade', label: 'Marks' },
      { href: 'report.html', materialIcon: 'description', label: 'Reports' },
      { href: 'leaderboard.html', materialIcon: 'emoji_events', label: 'Leaderboard' },
      { href: 'fees.html', materialIcon: 'payments', label: 'Fees' },
      { href: 'events.html', materialIcon: 'festival', label: 'Events' },
      { href: 'library.html', materialIcon: 'local_library', label: 'Library' },
      { href: 'idcard.html', materialIcon: 'badge', label: 'ID Cards' },
      { href: 'profile.html', materialIcon: 'account_circle', label: 'Profile' }
    ];
  } else if (role === 'student') {
    return [
      { href: 'student.html', materialIcon: 'dashboard', label: 'Dashboard' },
      { href: 'student.html#mark-card', materialIcon: 'fingerprint', label: 'Attendance' },
      { href: 'announcements.html', materialIcon: 'campaign', label: 'Notices' },
      { href: 'timetable.html', materialIcon: 'calendar_today', label: 'Schedule' },
      { href: 'assignments.html', materialIcon: 'assignment', label: 'Tasks' },
      { href: 'analytics.html', materialIcon: 'analytics', label: 'Analytics' },
      { href: 'materials.html', materialIcon: 'library_books', label: 'Study Notes' },
      { href: 'exams.html', materialIcon: 'quiz', label: 'Exams' },
      { href: 'leave.html', materialIcon: 'event_busy', label: 'Leave Request' },
      { href: 'report.html', materialIcon: 'description', label: 'Report Card' },
      { href: 'leaderboard.html', materialIcon: 'emoji_events', label: 'Leaderboard' },
      { href: 'fees.html', materialIcon: 'payments', label: 'Fees' },
      { href: 'events.html', materialIcon: 'festival', label: 'Events' },
      { href: 'library.html', materialIcon: 'local_library', label: 'Library' },
      { href: 'idcard.html', materialIcon: 'badge', label: 'ID Card' },
      { href: 'profile.html', materialIcon: 'account_circle', label: 'Profile' }
    ];
  }
  return [
    { href: 'login.html', materialIcon: 'login', label: 'Get Started' }
  ];
}

function bindNavEvents() {
  const overlay = document.getElementById('nav-overlay');
  const menu = document.getElementById('nav-menu');
  const hamburger = document.getElementById('nav-hamburger-btn');
  const closeBtn = document.getElementById('nav-mobile-close-btn');

  const openMenu = () => {
    menu?.classList.remove('-translate-x-full');
    overlay?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  };

  const closeMenu = () => {
    menu?.classList.add('-translate-x-full');
    overlay?.classList.add('hidden');
    document.body.style.overflow = '';
  };

  hamburger?.addEventListener('click', openMenu);
  closeBtn?.addEventListener('click', closeMenu);
  overlay?.addEventListener('click', closeMenu);

  // Theme toggle
  const desktopThemeToggle = document.getElementById('nav-desktop-theme-toggle');
  const mobileThemeToggle = document.getElementById('nav-mobile-theme-toggle');

  const handleToggle = async () => {
    try {
      const themeModule = await import('./theme.js');
      themeModule.toggleTheme();
    } catch (e) {
      const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      const next = current === 'light' ? 'dark' : 'light';
      if (next === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
      localStorage.setItem('smart_attendance_theme', next);
    }
  };

  desktopThemeToggle?.addEventListener('click', handleToggle);
  mobileThemeToggle?.addEventListener('click', handleToggle);
}
