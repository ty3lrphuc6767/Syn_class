'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const uid = () =>
  (window.crypto && typeof window.crypto.randomUUID === 'function')
    ? window.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[ch]));

const money = value =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0
  }).format(Number(value || 0));

const dateLabel = value =>
  value
    ? new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(value))
    : 'Chưa đặt hạn';

const dateTimeLabel = value =>
  value
    ? new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(value))
    : '—';

const inputDateTime = value => {
  if (!value) return '';
  const d = new Date(value);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

const todayKey = () => new Date().toISOString().slice(0, 10);

const dayNames = {
  1: 'Thứ Hai',
  2: 'Thứ Ba',
  3: 'Thứ Tư',
  4: 'Thứ Năm',
  5: 'Thứ Sáu',
  6: 'Thứ Bảy',
  7: 'Chủ Nhật'
};

const classOptions = [
  '8/1', '8/2', '8/3', '8/4', '8/5',
  '8/6', '8/7', '8/8', '8/9'
];

const subjectOptions = [
  'Toán',
  'Ngữ văn',
  'Tiếng Anh',
  'Vật lý',
  'Hóa học',
  'Sinh học',
  'Lịch sử',
  'Địa lý',
  'Tin học',
  'Công nghệ',
  'Giáo dục công dân',
  'Thể dục',
  'Mỹ thuật',
  'Âm nhạc'
];

const periods = [
  { period: 1, start: '07:00', end: '07:45' },
  { period: 2, start: '07:50', end: '08:35' },
  { period: 3, start: '08:50', end: '09:35' },
  { period: 4, start: '09:40', end: '10:25' },
  { period: 5, start: '10:30', end: '11:15' },
  { period: 6, start: '13:30', end: '14:15' },
  { period: 7, start: '14:20', end: '15:05' },
  { period: 8, start: '15:15', end: '16:00' }
];

const plusDays = (days, hour = 23, minute = 59) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

let db = {
  users: [],
  schedules: [],
  assignments: [],
  submissions: []
};

let currentUser = null;
let activePage = 'dashboard';
let loginRole = 'student';
let modalState = null;
let toastTimeout = null;
let lastLoginError = '';
let teacherRegistrationMode = false;
let teacherInvites = [];
let teacherInviteError = '';
let newTeacherCode = '';
let selectedAssignmentFilter = '';
let refreshingCloud = false;
let lastCloudRefresh = 0;
let logoutInProgress = false;
let profileSaveInProgress = false;

let remoteSnapshot = cloneData(db);

async function refreshRemoteData() {
  const result = await window.NovaSupabase.loadData();

  db = result.db;
  currentUser = result.user;
  remoteSnapshot = cloneData(db);

  return result;
}

async function saveDB(tables = ['schedules', 'assignments']) {
  const before = cloneData(remoteSnapshot);

  try {
    for (const table of tables) {
      await window.NovaSupabase.syncCollection(
        table,
        before[table] || [],
        db[table] || []
      );
    }

    remoteSnapshot = cloneData(db);
  } catch (error) {
    db = before;
    remoteSnapshot = cloneData(before);

    if (currentUser) {
      currentUser = db.users.find(user => user.id === currentUser.id) || currentUser;
    }

    throw error;
  }
}

function roleLabel(role) {
  return ({
    admin: 'Quản trị viên',
    teacher: 'Giáo viên',
    student: 'Học sinh'
  })[role] || role;
}

function initials(name) {
  return String(name || 'NL')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map(x => x[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'NL';
}

function toast(message, type = 'info') {
  const root = $('#toast-root');
  if (!root) return;

  root.querySelectorAll('.toast').forEach(el => el.remove());

  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  root.append(node);

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => node.remove(), 3600);
}

function iconForPage(page) {
  return ({
    dashboard: '⌂',
    timetable: '▦',
    assignments: '✎',
    submissions: '✓',
    grades: '◈',
    accounts: '♙',
    data: '⌘',
    classroom: '▦',
    tools: '⚙',
    forum: '◉',
    luckyquiz: '✦',
    groupwork: '♧'
  })[page] || '•';
}

const pageTitles = {
  dashboard: 'Tổng quan',
  timetable: 'Thời khóa biểu',
  assignments: 'Bài tập',
  submissions: 'Bài nộp & chấm điểm',
  grades: 'Kết quả học tập',
  accounts: 'Quản lý tài khoản',
  data: 'Dữ liệu hệ thống',
  classroom: 'Sơ đồ lớp học',
  tools: 'Tools lớp học',
  forum: 'Diễn đàn lớp',
  luckyquiz: 'Quiz may mắn',
  groupwork: 'Bài nhóm của tôi'
};

function navItems() {
  if (currentUser.role === 'admin') {
    return [
      ['dashboard', 'Tổng quan'],
      ['classroom', 'Sơ đồ lớp'],
      ['tools', 'Tools'],
      ['forum', 'Diễn đàn lớp'],
      ['timetable', 'Thời khóa biểu'],
      ['assignments', 'Quản lý bài tập'],
      ['accounts', 'Tài khoản'],
      ['data', 'Dữ liệu & sao lưu']
    ];
  }

  if (currentUser.role === 'teacher') {
    return [
      ['dashboard', 'Tổng quan'],
      ['classroom', 'Sơ đồ lớp'],
      ['tools', 'Tools'],
      ['forum', 'Diễn đàn lớp'],
      ['timetable', 'Thời khóa biểu'],
      ['assignments', 'Bài tập của tôi'],
      ['submissions', 'Bài nộp & chấm điểm']
    ];
  }

  return [
    ['dashboard', 'Tổng quan'],
    ['classroom', 'Sơ đồ lớp'],
    ['forum', 'Diễn đàn lớp'],
    ['luckyquiz', 'Quiz may mắn'],
    ['groupwork', 'Bài nhóm của tôi'],
    ['timetable', 'Thời khóa biểu'],
    ['assignments', 'Bài tập cần làm'],
    ['grades', 'Điểm của tôi']
  ];
}

function openWorkspace() {
  $('#app').hidden = true;
  $('#auth-root').innerHTML = '';
  $('#workspace-root').hidden = false;
  renderWorkspace();
}

function returnLanding() {
  $('#workspace-root').hidden = true;
  $('#workspace-root').innerHTML = '';
  $('#app').hidden = false;
  $('#auth-root').innerHTML = '';
  currentUser = null;
  activePage = 'dashboard';
  modalState = null;
  $('#modal-root').innerHTML = '';
  selectedAssignmentFilter = '';
  teacherInvites = [];
  newTeacherCode = '';
  db = { users: [], schedules: [], assignments: [], submissions: [] };
  remoteSnapshot = cloneData(db);
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}

function renderWorkspace() {
  if (!currentUser) {
    returnLanding();
    return;
  }

  const nav = navItems()
    .map(([key, label]) => `
      <button
        class="nav-item ${activePage === key ? 'active' : ''}"
        data-action="navigate"
        data-page="${key}"
      >
        <span class="nav-ico">${iconForPage(key)}</span>
        ${esc(label)}
      </button>
    `)
    .join('');

  $('#workspace-root').innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand sidebar-brand" href="#" data-action="home">
          <span class="brand-mark">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path d="M12 30V17l12-6 12 6v13L24 36z"
                fill="none"
                stroke="currentColor"
                stroke-width="2.8"
                stroke-linejoin="round"
              />
              <path d="m18 25 4 4 9-10"
                fill="none"
                stroke="currentColor"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>

          <span class="brand-copy">
            <strong>SynClass</strong>
            <small>Kết nối tri thức</small>
          </span>
        </a>

        <div class="sidebar-nav">
          <div class="nav-label">KHÔNG GIAN HỌC TẬP</div>
          ${nav}
        </div>

        <div class="sidebar-bottom">
          <div class="help-card">
            <span>✦</span>
            <b>Học tập có mục tiêu</b>
            <p>Mỗi bài tập hoàn thành là một bước tiến nhỏ.</p>
          </div>

          <div class="user-mini">
            <span class="user-avatar">${esc(initials(currentUser.name))}</span>

            <span class="user-mini-copy">
              <b>${esc(currentUser.name)}</b>
              <small>
                ${esc(roleLabel(currentUser.role))}
                ${currentUser.role === 'student' ? ` · Lớp ${esc(currentUser.className)}` : ''}
              </small>
            </span>

            
          </div>
        </div>
      </aside>

      <main class="workspace-main">
        <header class="workspace-topbar">
          <div class="breadcrumb">
            <small>SynClass / ${esc(roleLabel(currentUser.role).toUpperCase())}</small>
            <h1>${esc(pageTitles[activePage] || 'Tổng quan')}</h1>
          </div>

          <div class="topbar-right">
            <button
              class="btn btn-outline btn-sm"
              data-action="cloud-refresh"
              title="Tải dữ liệu mới nhất từ Supabase"
            >
              ↻ Làm mới
            </button>

            <span class="date-pill">
              ◷ &nbsp;
              ${new Intl.DateTimeFormat('vi-VN', {
                weekday: 'long',
                day: '2-digit',
                month: 'long'
              }).format(new Date())}
            </span>

            <div class="topbar-account" aria-label="Tài khoản đang đăng nhập">
  <button
    type="button"
    class="account-menu-toggle"
    data-action="account-menu-toggle"
    aria-haspopup="true"
    aria-expanded="false"
    aria-controls="synclass-account-menu"
    title="Mở menu tài khoản ${esc(currentUser.name)}"
  >
    <span class="user-avatar" aria-hidden="true">
      ${esc(initials(currentUser.name))}
    </span>

    <span class="topbar-account-name">
      ${esc(currentUser.name)}
    </span>

    <span class="account-menu-chevron" aria-hidden="true">
      ⌄
    </span>
  </button>

  <div
    id="synclass-account-menu"
    class="account-dropdown"
    role="menu"
    hidden
  >
    <div class="account-menu-caption">
      ${esc(roleLabel(currentUser.role))}
      ${currentUser.role==='student'?' · Lớp '+esc(currentUser.className):''}
    </div>

    <button type="button" data-action="open-profile" role="menuitem">
      ✎ &nbsp; Chỉnh hồ sơ
    </button>

    <button
      type="button"
      data-action="logout"
      role="menuitem"
      class="account-menu-logout"
    >
      ↪ &nbsp; Đăng xuất
    </button>
  </div>
</div>
          </div>
        </header>

        <div class="content-container" id="page-content">
          ${renderPage()}
        </div>
      </main>
    </div>
  `;

  if (activePage === 'classroom') {
    void window.NovaClassroom.mount(currentUser, classOptions, db.users, toast);
  }

  if (
    activePage === 'tools' ||
    activePage === 'forum' ||
    activePage === 'luckyquiz' ||
    activePage === 'groupwork'
  ) {
    void window.NovaTools.mount(
      activePage,
      currentUser,
      classOptions,
      db.users,
      toast
    );
  }
}

function metricCard(label, value, sub, ico, kind = 'blue') {
  const bg = kind === 'green'
    ? '#e4f9f0'
    : kind === 'amber'
      ? '#fff3db'
      : kind === 'violet'
        ? '#f0ebff'
        : '#eaf4ff';

  const fg = kind === 'green'
    ? '#12976c'
    : kind === 'amber'
      ? '#b17a18'
      : kind === 'violet'
        ? '#8067dc'
        : '#1677f9';

  return `
    <article class="metric-card">
      <div class="metric-head">
        <span>${esc(label)}</span>
        <span class="metric-icon" style="background:${bg};color:${fg}">
          ${ico}
        </span>
      </div>

      <strong>${esc(value)}</strong>
      <small>${esc(sub)}</small>
    </article>
  `;
}

function assignmentFor(id) {
  return db.assignments.find(a => a.id === id);
}

function userFor(id) {
  return db.users.find(u => u.id === id);
}

function submissionFor(assignmentId, studentId) {
  return db.submissions.find(
    s => s.assignmentId === assignmentId && s.studentId === studentId
  );
}

function scoreOnTenScale(submission) {
  const max = Number(assignmentFor(submission.assignmentId)?.maxScore || 10);
  return max > 0 ? Number(submission.score) * 10 / max : 0;
}

function canManageAssignment(a) {
  return currentUser.role === 'admin'
    || (currentUser.role === 'teacher' && a.teacherId === currentUser.id);
}

function canManageSchedule(s) {
  return currentUser.role === 'admin'
    || (currentUser.role === 'teacher' && s.teacherId === currentUser.id);
}

function visibleAssignments() {
  if (currentUser.role === 'student') {
    return db.assignments.filter(a => a.className === currentUser.className);
  }

  if (currentUser.role === 'teacher') {
    return db.assignments.filter(a => a.teacherId === currentUser.id);
  }

  return db.assignments;
}

function visibleSubmissions() {
  if (currentUser.role === 'teacher') {
    return db.submissions.filter(s => {
      const a = assignmentFor(s.assignmentId);
      return a && a.teacherId === currentUser.id;
    });
  }

  if (currentUser.role === 'admin') return db.submissions;

  return db.submissions.filter(s => s.studentId === currentUser.id);
}

function renderPage() {
  switch (activePage) {
    case 'classroom':
      return window.NovaClassroom.render();

    case 'tools':
    case 'forum':
    case 'luckyquiz':
    case 'groupwork':
      return window.NovaTools.render(activePage, currentUser);

    case 'timetable':
      return renderTimetable();

    case 'assignments':
      return renderAssignments();

    case 'submissions':
      return renderSubmissions();

    case 'grades':
      return renderGrades();

    case 'accounts':
      return renderAccounts();

    case 'data':
      return renderData();

    default:
      return renderDashboard();
  }
}
function renderDashboard() {
  if (currentUser.role === 'student') {
    const as = visibleAssignments();

    const graded = db.submissions.filter(s =>
      s.studentId === currentUser.id &&
      s.score !== null &&
      s.score !== undefined
    );

    const pending = as.filter(a => {
      const s = submissionFor(a.id, currentUser.id);
      return !s || s.score === null || s.score === undefined;
    }).length;

    const avg = graded.length
      ? (graded.reduce((n, s) => n + scoreOnTenScale(s), 0) / graded.length).toFixed(1)
      : '—';

    const next = db.schedules
      .filter(s => s.className === currentUser.className)
      .sort((a, b) => a.day - b.day || a.period - b.period)
      .slice(0, 5);

    return `
      <section class="welcome-banner">
        <div>
          <div class="eyebrow">KHÔNG GIAN CỦA BẠN</div>
          <h2>Chào ${esc(currentUser.name.split(' ').slice(-1)[0])}, sẵn sàng bứt phá chưa?</h2>
          <p>Đây là nơi em theo dõi lịch học, bài tập và những tiến bộ của mình.</p>
        </div>

        <div class="welcome-mark">✦</div>
      </section>

      <div class="metric-grid">
        ${metricCard('Bài tập trong lớp', as.length, 'Được giao cho lớp ' + currentUser.className, '✎')}
        ${metricCard('Bài cần hoàn thành', pending, 'Chủ động kiểm tra hạn nộp', '◷', 'amber')}
        ${metricCard('Bài đã chấm', graded.length, 'Có điểm và nhận xét', '✓', 'green')}
        ${metricCard('Điểm trung bình', avg, 'Trên thang điểm 10', '↗', 'violet')}
      </div>

      <div class="panel-grid">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h3>Bài tập gần đây</h3>
              <p>Đừng để hạn nộp làm em bất ngờ.</p>
            </div>

            <button class="muted-link" data-action="navigate" data-page="assignments">
              Xem tất cả →
            </button>
          </div>

          ${renderRecentAssignments(
            as.slice()
              .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))
              .slice(0, 4)
          )}
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <h3>Thời khóa biểu</h3>
              <p>Lịch mẫu của lớp ${esc(currentUser.className)}.</p>
            </div>

            <button class="muted-link" data-action="navigate" data-page="timetable">
              Mở lịch →
            </button>
          </div>

          ${renderMiniSchedule(next)}
        </section>
      </div>
    `;
  }

  const assignments = visibleAssignments();
  const subs = visibleSubmissions();

  const pending = subs.filter(s =>
    s.score === null || s.score === undefined
  ).length;

  const studentCount = db.users.filter(u => u.role === 'student').length;
  const teacherCount = db.users.filter(u => u.role === 'teacher').length;

  const cards = currentUser.role === 'admin'
    ? [
      metricCard('Học sinh', studentCount, 'Tài khoản đang hoạt động', '♙'),
      metricCard('Giáo viên', teacherCount, 'Tài khoản giáo viên', '✎', 'violet'),
      metricCard('Bài tập', db.assignments.length, 'Trên toàn hệ thống', '▦', 'green'),
      metricCard(
        'Chờ chấm',
        db.submissions.filter(s => s.score === null || s.score === undefined).length,
        'Bài đã nộp chưa có điểm',
        '◷',
        'amber'
      )
    ]
    : [
      metricCard('Lớp phụ trách', (currentUser.classes || []).length, 'Lớp trong hồ sơ giáo viên', '▦'),
      metricCard('Bài tập của tôi', assignments.length, 'Bài đã giao', '✎', 'violet'),
      metricCard('Bài đã nộp', subs.length, 'Từ học sinh trong lớp', '✓', 'green'),
      metricCard('Chờ chấm', pending, 'Cần xem và phản hồi', '◷', 'amber')
    ];

  const latest = assignments
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 5);

  return `
    <section class="welcome-banner">
      <div>
        <div class="eyebrow">
          ${currentUser.role === 'admin' ? 'CONTROL CENTER' : 'TEACHER WORKSPACE'}
        </div>

        <h2>
          ${currentUser.role === 'admin'
            ? 'Chào mừng trở lại, Quản trị viên.'
            : 'Chào cô/thầy ' + esc(currentUser.name) + '.'}
        </h2>

        <p>
          ${currentUser.role === 'admin'
            ? 'Theo dõi hoạt động học tập và quản lý mọi dữ liệu trên SynClass.'
            : 'Quản lý lớp học, giao bài và hỗ trợ học sinh tiến bộ mỗi ngày.'}
        </p>
      </div>

      <div class="welcome-mark">${currentUser.role === 'admin' ? '⌘' : '✦'}</div>
    </section>

    <div class="metric-grid">${cards.join('')}</div>

    <div class="panel-grid">
      <section class="panel">
        <div class="panel-head">
          <div>
            <h3>
              ${currentUser.role === 'admin'
                ? 'Bài tập mới trên hệ thống'
                : 'Bài tập đã giao gần đây'}
            </h3>

            <p>Theo dõi hoạt động học tập mới nhất.</p>
          </div>

          <button class="muted-link" data-action="navigate" data-page="assignments">
            Mở bài tập →
          </button>
        </div>

        ${renderRecentAssignments(latest)}
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h3>
              ${currentUser.role === 'admin'
                ? 'Tình trạng hệ thống'
                : 'Bài nộp cần chấm'}
            </h3>

            <p>
              ${currentUser.role === 'admin'
                ? 'Tổng quan dữ liệu hiện có.'
                : 'Ưu tiên phản hồi bài đã nộp.'}
            </p>
          </div>
        </div>

        ${currentUser.role === 'admin'
          ? `
            <div class="setting-tile">
              <b>Học sinh đang quản lý</b>
              <p>${studentCount} tài khoản học sinh và ${teacherCount} tài khoản giáo viên.</p>
              <div class="mini-bar">
                <span style="width:${Math.min(100, studentCount * 10)}%"></span>
              </div>
            </div>

            <div class="setting-tile" style="margin-top:10px">
              <b>Bài tập cần phản hồi</b>
              <p>
                ${db.submissions.filter(s => s.score === null || s.score === undefined).length}
                bài đang chờ chấm điểm.
              </p>

              <button class="btn btn-soft btn-sm" data-action="navigate" data-page="accounts">
                Quản lý tài khoản →
              </button>
            </div>
          `
          : `
            ${renderPendingSubmissions(
              subs.filter(s => s.score === null || s.score === undefined).slice(0, 4)
            )}

            <button class="btn btn-soft btn-sm" data-action="navigate" data-page="submissions">
              Mở danh sách bài nộp →
            </button>
          `}
      </section>
    </div>
  `;
}

function renderRecentAssignments(items) {
  if (!items.length) {
    return `
      <div class="empty-state">
        <div class="empty-icon">✦</div>
        <b>Chưa có bài tập nào</b>
        Những bài tập mới sẽ xuất hiện ở đây.
      </div>
    `;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Bài tập</th>
            <th>Lớp</th>
            <th>Hạn nộp</th>
            <th>Trạng thái</th>
          </tr>
        </thead>

        <tbody>
          ${items.map(a => {
            const s = currentUser.role === 'student'
              ? submissionFor(a.id, currentUser.id)
              : null;

            let status;

            if (currentUser.role !== 'student') {
              status = new Date(a.dueAt) < new Date() ? 'Đã quá hạn' : 'Đang giao';
            } else if (s) {
              status = s.score !== null && s.score !== undefined ? 'Đã chấm' : 'Đã nộp';
            } else {
              status = new Date(a.dueAt) < new Date() ? 'Quá hạn' : 'Chưa nộp';
            }

            const cls =
              status === 'Đã chấm' || status === 'Đang giao'
                ? 'badge-green'
                : status === 'Đã nộp'
                  ? 'badge-blue'
                  : status.includes('quá hạn') || status === 'Quá hạn'
                    ? 'badge-red'
                    : 'badge-amber';

            return `
              <tr>
                <td>
                  <span class="table-title">${esc(a.title)}</span>
                  <span class="table-sub">${esc(a.subject)} · ${esc(a.teacherName)}</span>
                </td>

                <td>${esc(a.className)}</td>
                <td>${dateLabel(a.dueAt)}</td>

                <td>
                  <span class="badge ${cls}">${status}</span>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderMiniSchedule(items) {
  if (!items.length) {
    return `
      <div class="empty-state">
        <b>Chưa có lịch học</b>
        Quản trị viên có thể thêm thời khóa biểu.
      </div>
    `;
  }

  return items.map(s => `
    <div class="mini-class">
      <i class="class-line line-blue"></i>

      <div>
        <b>${esc(s.subject)}</b>
        <small>${esc(dayNames[s.day])} · Tiết ${s.period} · ${esc(s.room)}</small>
      </div>

      <span>${esc(s.start)}</span>
    </div>
  `).join('');
}

function renderPendingSubmissions(items) {
  if (!items.length) {
    return `
      <div class="empty-state">
        <div class="empty-icon">✓</div>
        <b>Không có bài chờ chấm</b>
        Các bài đã được phản hồi đầy đủ.
      </div>
    `;
  }

  return items.map(s => {
    const a = assignmentFor(s.assignmentId);

    return `
      <div class="mini-class">
        <i class="class-line line-violet"></i>

        <div>
          <b>${esc(s.studentName)}</b>
          <small>
            ${esc(a?.title || 'Bài tập đã xóa')} ·
            ${dateTimeLabel(s.submittedAt)}
          </small>
        </div>

        <button class="btn btn-soft btn-sm" data-action="grade-submission" data-id="${esc(s.id)}">
          Chấm
        </button>
      </div>
    `;
  }).join('');
}
function renderTimetable(){
  let list=db.schedules.slice();
  if(currentUser.role==='student') list=list.filter(s=>s.className===currentUser.className);
  if(currentUser.role==='teacher') list=list.filter(s=>s.teacherId===currentUser.id || (currentUser.classes||[]).includes(s.className));
  list.sort((a,b)=>a.day-b.day||a.period-b.period);
  const days=[...new Set(list.map(s=>s.day))].sort((a,b)=>a-b);

  return `
    <div class="toolbar">
      <div class="toolbar-left">
        <div class="search-box">
          <input id="schedule-search" placeholder="Tìm môn học, giáo viên, lớp..." aria-label="Tìm thời khóa biểu">
        </div>

        <select class="select-control" id="schedule-class-filter">
          <option value="">Tất cả lớp</option>
          ${(currentUser.role==='student'?[currentUser.className]:classOptions)
            .map(c=>`<option ${currentUser.role==='student'?'selected':''} value="${esc(c)}">${esc(c)}</option>`)
            .join('')}
        </select>
      </div>

      <div class="toolbar-right">
        ${currentUser.role!=='student'
          ? '<button class="btn btn-primary btn-sm" data-action="schedule-add">＋ Thêm tiết học</button>'
          : ''}
      </div>
    </div>

    <div id="schedule-results" class="schedule-list">
      ${renderScheduleGroups(list,days)}
    </div>
  `;
}

function renderScheduleGroups(list,days){
  if(!list.length){
    return `
      <div class="panel empty-state">
        <div class="empty-icon">▦</div>
        <b>Chưa có tiết học phù hợp</b>
        Thử chọn lớp khác hoặc thêm thời khóa biểu.
      </div>
    `;
  }

  return days.map(day=>{
    const entries=list.filter(s=>s.day===day);

    return `
      <section class="day-group">
        <div class="day-heading">
          <b>${esc(dayNames[day])}</b>
          <small>${entries.length} tiết học</small>
        </div>

        ${entries.map(s=>`
          <div class="schedule-row">
            <div class="schedule-time">
              <b>${esc(s.start)}</b>
              <small>${esc(s.end)}</small>
            </div>

            <i class="schedule-color"></i>

            <div class="schedule-info">
              <b>
                ${esc(s.subject)}
                <span class="badge badge-blue">Tiết ${s.period}</span>
              </b>

              <small>${esc(s.className)} · ${esc(s.teacherName||'Chưa phân công')}</small>
            </div>

            <div class="action-group">
              <span class="schedule-room">${esc(s.room||'Chưa xếp phòng')}</span>

              ${canManageSchedule(s)
                ? `
                  <button class="btn-icon" title="Sửa" data-action="schedule-edit" data-id="${esc(s.id)}">✎</button>
                  <button class="btn-icon" title="Xóa" data-action="schedule-delete" data-id="${esc(s.id)}">×</button>
                `
                : ''}
            </div>
          </div>
        `).join('')}
      </section>
    `;
  }).join('');
}

const SYNCLASS_MATERIAL_EXTS = ['pdf','doc','docx','xls','xlsx','csv','txt','ppt','pptx','png','jpg','jpeg'];
const SYNCLASS_MATERIAL_LIMIT = 8 * 1024 * 1024;
const SYNCLASS_MATERIAL_MAX = 5;
function renderAssignmentMaterialLinks(assignment) {
  const files = Array.isArray(assignment?.materials) ? assignment.materials : [];
  if (!files.length) return '';
  return `<div class="assignment-materials" style="margin:10px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center">
    <strong style="font-size:13px;width:100%">📎 Tài liệu giáo viên giao (${files.length})</strong>
    ${files.map(file => `
      <button type="button" class="btn btn-outline btn-sm"
        data-action="download-assignment-material"
        data-id="${esc(assignment.id)}" data-path="${esc(file.path)}"
        title="Tải xuống ${esc(file.name)}">📥 ${esc(file.name)}</button>
    `).join('')}
  </div>`;
}
function validAssignmentMaterial(file) {
  const ext = String(file?.name || '').split('.').pop().toLowerCase();
  return SYNCLASS_MATERIAL_EXTS.includes(ext) && file.size > 0 && file.size <= SYNCLASS_MATERIAL_LIMIT;
}

function renderAssignments(){
  const items=visibleAssignments().slice().sort((a,b)=>new Date(a.dueAt)-new Date(b.dueAt));
  const isStudent=currentUser.role==='student';

  return `
    <div class="toolbar">
      <div class="toolbar-left">
        <div class="search-box">
          <input id="assignment-search" placeholder="Tìm tên bài tập, môn học..." aria-label="Tìm bài tập">
        </div>

        <select class="select-control" id="assignment-class-filter">
          <option value="">
            ${isStudent?'Lớp '+esc(currentUser.className):'Tất cả lớp'}
          </option>

          ${!isStudent
            ? classOptions.map(c=>`<option value="${c}">${c}</option>`).join('')
            : ''}
        </select>

        <select class="select-control" id="assignment-status-filter">
          <option value="">Mọi trạng thái</option>
          <option value="pending">${isStudent ? 'Chưa nộp' : 'Chưa nộp (chỉ học sinh)'}</option>
          <option value="submitted">Đã nộp, chờ chấm</option>
          <option value="graded">Đã chấm</option>
        </select>
      </div>

      <div class="toolbar-right">
        ${currentUser.role!=='student'
          ? '<button class="btn btn-primary btn-sm" data-action="assignment-add">＋ Tạo bài tập</button>'
          : ''}
      </div>
    </div>

    <div id="assignment-results" class="assignment-grid">
      ${renderAssignmentCards(items)}
    </div>
  `;
}

function renderAssignmentCards(items){
  if(!items.length){
    return `
      <div class="panel empty-state" style="grid-column:1/-1">
        <div class="empty-icon">✎</div>
        <b>Không tìm thấy bài tập</b>
        Thử thay đổi bộ lọc hoặc tạo bài tập mới.
      </div>
    `;
  }

  return items.map(a=>{
    const s=currentUser.role==='student'?submissionFor(a.id,currentUser.id):null;
    let status='';
    let statusClass='badge-amber';

    if(currentUser.role==='student'){
      if(s&&s.score!==null&&s.score!==undefined){
        status='Đã chấm';
        statusClass='badge-green';
      }else if(s){
        status='Đã nộp';
        statusClass='badge-blue';
      }else if(new Date(a.dueAt)<new Date()){
        status='Quá hạn';
        statusClass='badge-red';
      }else{
        status='Chưa nộp';
        statusClass='badge-amber';
      }
    }

    const actionButtons=currentUser.role==='student'
      ? `
        <button class="btn ${s?'btn-outline':'btn-primary'} btn-sm"
          data-action="submit-assignment"
          data-id="${esc(a.id)}">
          ${s?'Xem / cập nhật bài':'Làm bài & nộp'} →
        </button>
      `
      : `
        <div class="action-group">
          <button class="btn btn-soft btn-sm"
            data-action="view-assignment-submissions"
            data-id="${esc(a.id)}">
            Bài nộp
          </button>

          ${canManageAssignment(a)
            ? `
              <button class="btn-icon" title="Sửa bài tập"
                data-action="assignment-edit"
                data-id="${esc(a.id)}">✎</button>

              <button class="btn-icon" title="Xóa bài tập"
                data-action="assignment-delete"
                data-id="${esc(a.id)}">×</button>
            `
            : ''}
        </div>
      `;

    return `
      <article class="assignment-card" data-assignment-card="${esc(a.id)}">
        <div class="assignment-card-top">
          <span class="subject-chip">${esc(a.subject)}</span>

          ${isNaN(Date.parse(a.dueAt))
            ? ''
            : `
              <span class="badge ${statusClass}">
                ${currentUser.role==='student'
                  ? status
                  : (new Date(a.dueAt)<new Date()?'Đã quá hạn':'Đang giao')}
              </span>
            `}
        </div>

        <h3>${esc(a.title)}</h3>
        <p>${esc(a.description||'Không có hướng dẫn bổ sung.')}</p>
        ${renderAssignmentMaterialLinks(a)}

        <div class="assignment-meta">
          <span>♙ ${esc(a.teacherName)}</span>
          <span>▦ Lớp ${esc(a.className)}</span>
          <span>◷ Hạn ${dateTimeLabel(a.dueAt)}</span>
          <span>★ Tối đa ${esc(a.maxScore)} điểm</span>
        </div>

        <div class="assignment-card-bottom">
          ${
            currentUser.role==='student' && s && s.score!==null && s.score!==undefined
              ? `
                <span>
                  <small>Điểm của em</small>
                  <b class="grade-big">${esc(s.score)}/${esc(a.maxScore)}</b>
                </span>
              `
              : `
                <small>
                  ${
                    currentUser.role==='student'
                      ? (s ? 'Đã gửi lúc '+dateTimeLabel(s.submittedAt) : 'Sắp xếp thời gian để nộp đúng hạn')
                      : 'Người giao: '+esc(a.teacherName)
                  }
                </small>
              `
          }

          ${actionButtons}
        </div>
      </article>
    `;
  }).join('');
}

function renderSubmissions(){
  const subs=visibleSubmissions()
    .filter(s=> !selectedAssignmentFilter || s.assignmentId === selectedAssignmentFilter)
    .slice()
    .sort((a,b)=>new Date(b.submittedAt)-new Date(a.submittedAt));

  return `
    <div class="toolbar">
      <div class="toolbar-left">
        ${selectedAssignmentFilter ? `<button type="button" class="btn btn-outline btn-sm" data-action="clear-assignment-filter">← Tất cả bài nộp</button>` : ''}
        <div class="search-box">
          <input id="submission-search" placeholder="Tìm học sinh hoặc bài tập..." aria-label="Tìm bài nộp">
        </div>

        <select class="select-control" id="submission-status-filter">
          <option value="">Tất cả trạng thái</option>
          <option value="pending">Chờ chấm</option>
          <option value="graded">Đã chấm</option>
        </select>
      </div>

      <div class="toolbar-right">
        <span class="badge badge-amber">
          ${subs.filter(s=>s.score===null||s.score===undefined).length} bài chờ chấm
        </span>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Danh sách bài nộp</h3>
          <p>Xem câu trả lời, tải tệp đính kèm và phản hồi điểm số.</p>
        </div>
      </div>

      <div id="submission-results">
        ${renderSubmissionTable(subs)}
      </div>
    </div>
  `;
}

function renderSubmissionTable(subs){
  if(!subs.length){
    return `
      <div class="empty-state">
        <div class="empty-icon">✓</div>
        <b>Chưa có bài nộp</b>
        Khi học sinh nộp bài, danh sách sẽ xuất hiện tại đây.
      </div>
    `;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Học sinh</th>
            <th>Bài tập</th>
            <th>Thời gian nộp</th>
            <th>Trạng thái</th>
            <th>Điểm</th>
            <th>Thao tác</th>
          </tr>
        </thead>

        <tbody>
          ${subs.map(s=>{
            const a=assignmentFor(s.assignmentId);
            const graded=s.score!==null&&s.score!==undefined;

            return `
              <tr>
                <td>
                  <span class="table-title">${esc(s.studentName)}</span>
                  <span class="table-sub">${esc(userFor(s.studentId)?.className||'')}</span>
                </td>

                <td>
                  <span class="table-title">${esc(a?.title||'Bài tập đã xóa')}</span>
                  <span class="table-sub">${esc(a?.subject||'')}</span>
                </td>

                <td>${dateTimeLabel(s.submittedAt)}</td>

                <td>
                  <span class="badge ${graded?'badge-green':'badge-amber'}">
                    ${graded?'Đã chấm':'Chờ chấm'}
                  </span>
                </td>

                <td>
                  ${graded?`<b>${esc(s.score)}/${esc(a?.maxScore||10)}</b>`:'—'}
                </td>

                <td>
                  <button class="btn ${graded?'btn-outline':'btn-primary'} btn-sm"
                    data-action="grade-submission"
                    data-id="${esc(s.id)}">
                    ${graded?'Xem / sửa điểm':'Chấm bài'}
                  </button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}
function renderGrades() {
  const subs = db.submissions
    .filter(s => s.studentId === currentUser.id)
    .slice()
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

  const graded = subs.filter(s => s.score !== null && s.score !== undefined);

  const avg = graded.length
    ? (graded.reduce((sum, s) => sum + scoreOnTenScale(s), 0) / graded.length).toFixed(2)
    : '—';

  return `
    <section class="welcome-banner">
      <div>
        <div class="eyebrow">MY PROGRESS</div>
        <h2>Kết quả của em, hành trình của em.</h2>
        <p>Xem lại điểm số và nhận xét để biết mình đã làm tốt điều gì và cần cải thiện ở đâu.</p>
      </div>

      <div class="welcome-mark">↗</div>
    </section>

    <div class="metric-grid">
      ${metricCard('Tổng bài đã nộp', subs.length, 'Bao gồm bài chờ chấm', '✎')}
      ${metricCard('Bài đã chấm', graded.length, 'Có điểm chính thức', '✓', 'green')}
      ${metricCard('Bài đang chờ', subs.length - graded.length, 'Giáo viên đang xem', '◷', 'amber')}
      ${metricCard('Điểm trung bình', avg, 'Trên thang điểm 10', '★', 'violet')}
    </div>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h3>Điểm rèn luyện hiện tại: ${esc(currentUser.conductScore ?? 100)}/100</h3>
          <p>Điểm rèn luyện có thể thay đổi sau LuckyQuiz và bài nhóm; bấm “Làm mới” để cập nhật.</p>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h3>Bảng điểm & nhận xét</h3>
          <p>Chỉ các bài đã được giáo viên chấm mới có điểm chính thức.</p>
        </div>
      </div>

      ${
        !subs.length
          ? `
            <div class="empty-state">
              <div class="empty-icon">◈</div>
              <b>Chưa có kết quả</b>
              Nộp bài tập để bắt đầu theo dõi tiến độ học tập.
            </div>
          `
          : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Bài tập</th>
                    <th>Môn</th>
                    <th>Ngày nộp</th>
                    <th>Điểm</th>
                    <th>Nhận xét giáo viên</th>
                  </tr>
                </thead>

                <tbody>
                  ${subs.map(s => {
                    const a = assignmentFor(s.assignmentId);
                    const isGraded = s.score !== null && s.score !== undefined;

                    return `
                      <tr>
                        <td>
                          <span class="table-title">${esc(a?.title || 'Bài tập đã xóa')}</span>
                          <span class="table-sub">${esc(a?.teacherName || '')}</span>
                        </td>

                        <td>${esc(a?.subject || '—')}</td>
                        <td>${dateLabel(s.submittedAt)}</td>

                        <td>
                          ${
                            isGraded
                              ? `
                                <b class="grade-big">
                                  ${esc(s.score)}
                                  <small style="font-size:10px;color:#8a9ab0">
                                    / ${esc(a?.maxScore || 10)}
                                  </small>
                                </b>
                              `
                              : '<span class="badge badge-amber">Chờ chấm</span>'
                          }
                        </td>

                        <td>
                          ${isGraded
                            ? esc(s.feedback || 'Chưa có nhận xét.')
                            : 'Giáo viên chưa chấm bài.'}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `
      }
    </section>
  `;
}

function renderAccounts() {
  if (currentUser.role !== 'admin') {
    return `
      <div class="panel empty-state">
        <b>Không có quyền truy cập</b>
        Chỉ quản trị viên được quản lý tài khoản.
      </div>
    `;
  }

  const users = db.users
    .slice()
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));

  return `
    <div class="toolbar">
      <div class="toolbar-left">
        <div class="search-box">
          <input id="account-search" placeholder="Tìm tên hoặc tên đăng nhập..." aria-label="Tìm tài khoản">
        </div>

        <select class="select-control" id="account-role-filter">
          <option value="">Tất cả vai trò</option>
          <option value="admin">Quản trị viên</option>
          <option value="teacher">Giáo viên</option>
          <option value="student">Học sinh</option>
        </select>
      </div>

      <div class="toolbar-right">
        <button class="btn btn-primary btn-sm" data-action="account-add">
          ＋ Tạo tài khoản
        </button>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Tài khoản hệ thống</h3>
          <p>Mỗi tài khoản có mật khẩu riêng. Giáo viên cần mã giáo viên khi đăng nhập.</p>
        </div>

        <span class="badge badge-blue">${users.length} tài khoản</span>
      </div>

      <div id="account-results">${renderAccountTable(users)}</div>
    </div>

    ${renderTeacherInvites()}
  `;
}

function renderAccountTable(users) {
  if (!users.length) {
    return `
      <div class="empty-state">
        <b>Không tìm thấy tài khoản</b>
        Thử từ khóa khác.
      </div>
    `;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Người dùng</th>
            <th>Tên đăng nhập</th>
            <th>Vai trò</th>
            <th>Lớp / bộ môn</th>
            <th>Mã GV</th>
            <th>Thao tác</th>
          </tr>
        </thead>

        <tbody>
          ${users.map(u => `
            <tr>
              <td>
                <span class="table-title">${esc(u.name)}</span>
                <span class="table-sub">Tạo ${dateLabel(u.createdAt)}</span>
              </td>

              <td><code>${esc(u.username)}</code></td>

              <td>
                <span class="badge ${
                  u.role === 'admin'
                    ? 'badge-violet'
                    : u.role === 'teacher'
                      ? 'badge-blue'
                      : 'badge-green'
                }">
                  ${esc(roleLabel(u.role))}
                </span>
              </td>

              <td>${esc(u.role === 'student' ? u.className : (u.subject || '—'))}</td>
              <td>${esc(u.teacherCode || '—')}</td>

              <td>
                <div class="action-group">
                  <button class="btn-icon" title="Sửa tài khoản"
                    data-action="account-edit"
                    data-id="${esc(u.id)}">✎</button>

                  ${
                    u.role !== 'admin' && u.id !== currentUser.id
                      ? `
                        <button class="btn-icon" title="Xóa tài khoản"
                          data-action="account-delete"
                          data-id="${esc(u.id)}">×</button>
                      `
                      : ''
                  }
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderData() {
  if (currentUser.role !== 'admin') {
    return `
      <div class="panel empty-state">
        <b>Không có quyền truy cập</b>
        Chỉ quản trị viên được quản lý dữ liệu.
      </div>
    `;
  }

  return `
    <section class="welcome-banner">
      <div>
        <div class="eyebrow">SUPABASE CLOUD</div>
        <h2>Dữ liệu học tập đồng bộ.</h2>
        <p>
          Thời khóa biểu, tài khoản, bài tập, bài nộp và điểm số được lưu trên
          Supabase, không còn phụ thuộc bộ nhớ của một trình duyệt.
        </p>
      </div>

      <div class="welcome-mark">⌘</div>
    </section>

    <div class="settings-grid">
      <div class="setting-tile">
        <b>Xuất bản sao dữ liệu</b>
        <p>Tải xuống các bản ghi mà tài khoản quản trị đang truy cập. Tệp xuất không chứa mật khẩu.</p>
        <button class="btn btn-primary btn-sm" data-action="export-data">↓ Xuất JSON</button>
      </div>

      <div class="setting-tile">
        <b>Đăng nhập an toàn</b>
        <p>Mật khẩu do Supabase Auth quản lý; ứng dụng không đọc hoặc lưu mật khẩu người dùng.</p>
        <span class="badge badge-green">Supabase Auth</span>
      </div>

      <div class="setting-tile">
        <b>Cơ sở dữ liệu</b>
        <p>Phân quyền ở cấp database bằng Row Level Security (RLS), không chỉ ẩn nút trên giao diện.</p>
        <span class="badge badge-blue">RLS enabled</span>
      </div>

      <div class="setting-tile">
        <b>Tệp bài nộp</b>
        <p>Tệp đính kèm được lưu trong bucket riêng tư assignment-files và dùng liên kết tải có thời hạn.</p>
        <span class="badge badge-violet">Private Storage</span>
      </div>
    </div>

    <div class="panel" style="margin-top:17px">
      <div class="panel-head">
        <div>
          <h3>Thông tin dữ liệu đã tải</h3>
          <p>Số lượng bản ghi mà quyền hiện tại được phép truy cập.</p>
        </div>
      </div>

      <div class="metric-grid" style="margin-bottom:0">
        ${metricCard('Hồ sơ', db.users.length, 'Hồ sơ trong phạm vi được phép', '♙')}
        ${metricCard('Tiết học', db.schedules.length, 'Bản ghi thời khóa biểu', '▦')}
        ${metricCard('Bài tập', db.assignments.length, 'Bản ghi bài tập', '✎')}
        ${metricCard('Bài nộp', db.submissions.length, 'Bản ghi nộp bài', '✓', 'green')}
      </div>
    </div>
  `;
}

function openLogin(role = 'student') {
  loginRole = ['admin', 'teacher', 'student'].includes(role) ? role : 'student';
  lastLoginError = '';
  teacherRegistrationMode = false;

  $('#auth-root').innerHTML = renderLogin();
}

function renderLogin() {
  if (teacherRegistrationMode) return renderTeacherRegistration();

  const roleTabs = [
    ['student', 'Học sinh'],
    ['teacher', 'Giáo viên'],
    ['admin', 'Quản trị']
  ].map(([r, label]) => `
    <button type="button"
      class="role-tab ${loginRole === r ? 'active' : ''}"
      data-action="login-role"
      data-role="${r}">
      ${label}
    </button>
  `).join('');

  const hint = loginRole === 'teacher'
    ? 'Nhập tên đăng nhập, mật khẩu và mã giáo viên được cấp.'
    : loginRole === 'admin'
      ? 'Sử dụng tài khoản quản trị do nhà trường tạo.'
      : 'Sử dụng tài khoản học sinh do nhà trường cấp.';

  const setupNotice = window.NovaSupabase?.configured
    ? ''
    : `
      <div class="alert-note" style="margin:0 0 14px">
        <b>Chưa kết nối Supabase.</b><br>
        Mở <code>supabase-config.js</code>, điền Project URL và anon key trong Supabase rồi tải lại trang.
      </div>
    `;

  return `
    <div class="auth-overlay" data-action="auth-backdrop">
      <section class="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <aside class="auth-art">
          <a class="brand" href="#top">
            <span class="brand-copy">
              <strong>SynClass</strong>
              <small>Kết nối tri thức</small>
            </span>
          </a>

          <h2>Không gian học tập<br>của tương lai.</h2>
          <p>Kết nối lịch học, bài tập và phản hồi trong một trải nghiệm hiện đại, rõ ràng và có tổ chức.</p>
          <div class="art-foot">PLAN · PRACTICE · PROGRESS</div>
        </aside>

        <div class="auth-form-side">
          <button class="auth-close" data-action="close-login" aria-label="Đóng">×</button>

          <div class="auth-heading">
            <div class="eyebrow">WELCOME BACK</div>
            <h2 id="auth-title">Đăng nhập SynClass</h2>
            <p>${hint}</p>
          </div>

          ${setupNotice}

          <div class="role-tabs">${roleTabs}</div>

          <form id="login-form" novalidate>
            <div class="field">
              <label for="login-username">Tên đăng nhập</label>
              <input id="login-username" name="username" autocomplete="username" placeholder="Ví dụ: hs.an">
            </div>

            <div class="field">
              <label for="login-password">Mật khẩu</label>
              <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu">
            </div>

            ${
              loginRole === 'teacher'
                ? `
                  <div class="field">
                    <label for="login-code">Mã giáo viên</label>
                    <input id="login-code" name="teacherCode" placeholder="Mã giáo viên được cấp">
                    <span class="field-hint">Mã giáo viên được quản trị viên cấp riêng cho từng tài khoản.</span>
                  </div>
                `
                : ''
            }

            <div class="login-error" role="alert">${esc(lastLoginError)}</div>

            <button class="btn btn-primary auth-submit" type="submit">
              Đăng nhập an toàn <span>→</span>
            </button>
          </form>
          ${loginRole === 'teacher' ? `
            <div class="auth-foot">
              <button type="button" class="link-button" data-action="open-teacher-registration">
                Chưa có tài khoản? Đăng ký giáo viên bằng mã được cấp →
              </button>
            </div>
          ` : ''}
        </div>
      </section>
    </div>
  `;
}
function renderTeacherRegistration() {
  const setupNotice = window.NovaSupabase?.configured
    ? ''
    : `
      <div class="alert-note">
        <b>Chưa kết nối Supabase.</b>
        Cần điền Publishable key vào supabase-config.js.
      </div>
    `;

  return `
    <div class="auth-overlay" data-action="auth-backdrop">
      <section class="auth-card" role="dialog" aria-modal="true">
        <aside class="auth-art">
          <a class="brand" href="#top">
            <span class="brand-copy">
              <strong>SynClass</strong>
              <small>Kết nối tri thức</small>
            </span>
          </a>

          <h2>Tạo tài khoản giáo viên.</h2>
          <p>Mã được Admin cấp dùng được trên mọi thiết bị và chỉ đăng ký một tài khoản.</p>
          <div class="art-foot">TEACH · CONNECT · GROW</div>
        </aside>

        <div class="auth-form-side">
          <button class="auth-close" data-action="close-login" aria-label="Đóng">×</button>

          <div class="auth-heading">
            <div class="eyebrow">TEACHER REGISTRATION</div>
            <h2>Đăng ký giáo viên</h2>
            <p>Nhập mã một lần do quản trị viên cấp. Mã đã sử dụng không thể đăng ký lại.</p>
          </div>

          ${setupNotice}

          <form id="teacher-registration-form" novalidate>
            <div class="field">
              <label for="reg-code">Mã đăng ký giáo viên</label>
              <input id="reg-code" name="teacherCode" autocomplete="off"
                placeholder="NL-GV-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
            </div>

            <div class="field">
              <label for="reg-name">Họ tên giáo viên</label>
              <input id="reg-name" name="name" autocomplete="name">
            </div>

            <div class="field">
              <label for="reg-user">Tên đăng nhập</label>
              <input id="reg-user" name="username" autocomplete="username"
                placeholder="Ví dụ: co_an8_8" maxlength="80" aria-describedby="reg-user-hint">
              <span class="field-hint" id="reg-user-hint">Ví dụ: Cô_An8/8 sẽ đổi thành co_an8_8 khi đăng ký.</span>
            </div>

            <div class="field">
              <label for="reg-pass">Mật khẩu tự đặt</label>
              <input id="reg-pass" name="password" type="password"
                autocomplete="new-password" placeholder="Ít nhất 8 ký tự">
            </div>

            <div class="login-error" role="alert">${esc(lastLoginError)}</div>

            <button class="btn btn-primary auth-submit" type="submit">
              Tạo tài khoản giáo viên →
            </button>
          </form>

          <div class="auth-foot">
            <button class="link-button" data-action="back-teacher-login">
              ← Quay lại đăng nhập
            </button>
          </div>
        </div>
      </section>
    </div>
  `;
}

function readableAuthError(message, fallback) {
  const raw = String(message || '').toLowerCase();

  if (
    raw.includes('invalid login credentials') ||
    raw.includes('invalid credentials')
  ) {
    return 'Tên đăng nhập hoặc mật khẩu không đúng.';
  }

  if (raw.includes('email not confirmed')) {
    return 'Tài khoản chưa xác nhận email.';
  }

  if (
    raw.includes('already registered') ||
    raw.includes('already been registered')
  ) {
    return 'Tên đăng nhập này đã được sử dụng.';
  }

  if (raw.includes('password')) {
    return 'Mật khẩu chưa đúng yêu cầu. Mật khẩu cần có ít nhất 8 ký tự.';
  }

  return message || fallback;
}

function setAuthError(form, message) {
  const errorNode = $('.login-error', form);

  if (errorNode) {
    errorNode.textContent = message;
  }
}

function normalizeTeacherUsername(value) {
  // Mã lớp như 8/8 không thuộc bộ ký tự username của Supabase.
  // Chuyển thành 8_8 đồng thời chuẩn hóa tên tiếng Việt sang ASCII.
  return String(value || '')
    .trim()
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s/\\]+/g, '_')
    .replace(/_+/g, '_');
}

async function teacherRegistrationSubmit(form) {
  const v = getFormData(form);

  const code = String(v.teacherCode || '').trim();
  const name = String(v.name || '').trim();
  const username = normalizeTeacherUsername(v.username);
  const password = String(v.password || '');
  // Cho giao vien thay dung ten dang nhap se duoc tao va su dung sau nay.
  const usernameInput = $('#reg-user', form);
  if (usernameInput) usernameInput.value = username;

  if (!code || !name || !username || !password) {
    setAuthError(
      form,
      'Vui lòng nhập đầy đủ mã giáo viên, họ tên, tên đăng nhập và mật khẩu.'
    );
    return;
  }

  if (!/^[a-z0-9._-]{3,30}$/i.test(username)) {
    setAuthError(
      form,
      'Tên đăng nhập sau chuẩn hóa cần 3–30 ký tự: chữ không dấu, số, dấu chấm, _ hoặc -.'
    );
    return;
  }

  if (password.length < 8) {
    setAuthError(form, 'Mật khẩu phải có ít nhất 8 ký tự.');
    return;
  }

  const btn = $('button[type="submit"]', form);

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Đang đăng ký…';
  }

  try {
    await window.NovaSupabase.registerTeacher({
      teacherCode: code.toUpperCase(),
      name,
      username: username.toLowerCase(),
      password
    });

    teacherRegistrationMode = false;
    loginRole = 'teacher';
    lastLoginError = '';

    $('#auth-root').innerHTML = renderLogin();

    if ($('#login-username')) {
      $('#login-username').value = username.toLowerCase();
    }

    if ($('#login-code')) {
      $('#login-code').value = code.toUpperCase();
    }

    toast('Đăng ký thành công! Đăng nhập bằng tài khoản vừa tạo.', 'success');
  } catch (error) {
    setAuthError(
      form,
      readableAuthError(error?.message, 'Đăng ký không thành công.')
    );
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Tạo tài khoản giáo viên →';
    }
  }
}

async function refreshFromCloud(showToast = true) {
  if (!currentUser || refreshingCloud || modalState) return;

  refreshingCloud = true;

  try {
    await refreshRemoteData();

    if (currentUser.role === 'admin' && activePage === 'accounts') {
      try {
        teacherInvites = await window.NovaSupabase.listTeacherInvites();
        teacherInviteError = '';
      } catch (error) {
        teacherInviteError = error.message || 'Không đọc được mã giáo viên.';
      }
    }

    renderWorkspace();
    lastCloudRefresh = Date.now();

    if (showToast) {
      toast('Đã tải dữ liệu mới nhất từ Supabase.', 'success');
    }
  } catch (error) {
    if (showToast) {
      toast(error.message || 'Không thể làm mới dữ liệu.', 'error');
    }
  } finally {
    refreshingCloud = false;
  }
}

async function loginSubmit(form) {
  // Use the SAME normalization for teacher login as teacher registration.
  const enteredUsername = form.elements.username.value.trim().replace(/@novalearn\.school$/i, '');
  const username = loginRole === 'teacher'
    ? normalizeTeacherUsername(enteredUsername)
    : enteredUsername.toLowerCase();
  if (loginRole === 'teacher') form.elements.username.value = username;
  const password = form.elements.password.value;
  const code = (form.elements.teacherCode?.value || '').trim().toUpperCase();

  if (!username) {
    setAuthError(form, 'Vui lòng nhập tên đăng nhập.');
    form.elements.username.focus();
    return;
  }

  if (!password) {
    setAuthError(form, 'Vui lòng nhập mật khẩu.');
    form.elements.password.focus();
    return;
  }

  if (loginRole === 'teacher' && !code) {
    setAuthError(form, 'Vui lòng nhập mã giáo viên.');
    form.elements.teacherCode.focus();
    return;
  }

  if (!window.NovaSupabase?.configured) {
    setAuthError(form, 'Chưa cấu hình Supabase. Kiểm tra file supabase-config.js.');
    return;
  }

  const submit = $('button[type="submit"]', form);

  if (submit) {
    submit.disabled = true;
    submit.textContent = 'Đang xác thực…';
  }

  let justSignedIn = false;
  let loginStage = 'auth';

  try {
    const authUser = await window.NovaSupabase.signIn(username, password);
    justSignedIn = true;
    loginStage = 'profile';

    const profile = await window.NovaSupabase.getCurrentProfile();

    if (profile.id !== authUser.id) {
      throw new Error('Hồ sơ đăng nhập không khớp.');
    }

    if (profile.role !== loginRole) {
      throw new Error(
        'Vai trò đăng nhập không khớp. Hãy chọn đúng mục Học sinh, Giáo viên hoặc Quản trị.'
      );
    }

    if (loginRole === 'teacher') {
      loginStage = 'teacher-code';
      await window.NovaSupabase.verifyTeacherCode(code);
    }

    loginStage = 'load-data';
    const result = await window.NovaSupabase.loadData();
    const user = result.db.users.find(item => item.id === authUser.id);

    if (!user) {
      throw new Error('Tài khoản chưa có hồ sơ trong bảng profiles.');
    }

    db = result.db;
    currentUser = user;
    remoteSnapshot = cloneData(db);
    activePage = 'dashboard';

    $('#auth-root').innerHTML = '';
    openWorkspace();

    toast(`Xin chào ${user.name}!`, 'success');
  } catch (error) {
    if (justSignedIn) {
      try {
        await window.NovaSupabase.signOut();
      } catch (_) {}
    }

    lastLoginError = readableAuthError(
      error?.message,
      'Đăng nhập không thành công.'
    );

    if (justSignedIn) {
      const stageName = loginStage === 'profile' ? 'ho so nguoi dung'
        : loginStage === 'teacher-code' ? 'xac minh ma giao vien'
        : loginStage === 'load-data' ? 'tai du lieu lop hoc'
        : 'sau xac thuc';
      lastLoginError = 'Mat khau da dung. Loi o buoc ' + stageName + ': ' + lastLoginError;
    }

    $('#auth-root').innerHTML = renderLogin();

    if ($('#login-username')) $('#login-username').value = username;
    if ($('#login-code')) $('#login-code').value = code;
    if ($('#login-password')) $('#login-password').focus();
  }
}

function openModal(type, id = null) {
  const content=renderModal(type,id);
  if(!content)return;
  modalState = { type, id };
  $('#modal-root').innerHTML = content;

  if (type === 'account') {
    syncAccountRoleFields();
  }

  const first = $('input,select,textarea', $('#modal-root'));
  if (first) first.focus();
}

function closeModal() {
  modalState = null;
  $('#modal-root').innerHTML = '';
}

function syncAccountRoleFields() {
  const role = $('#f-role')?.value;
  const studentBox = $('#account-class-field');
  const teacherBox = $('#account-teacher-fields');

  if (studentBox) {
    const active = role === 'student';
    studentBox.classList.toggle('hidden', !active);

    $$('input,select,textarea', studentBox).forEach(el => {
      el.disabled = !active;
    });
  }

  if (teacherBox) {
    const active = role === 'teacher';
    teacherBox.classList.toggle('hidden', !active);

    $$('input,select,textarea', teacherBox).forEach(el => {
      el.disabled = !active;
    });
  }
}
function field(label,name,value='',opts={}){
  const type=opts.type||'text';
  const required=opts.required===false?'':'required';
  const placeholder=opts.placeholder?` placeholder="${esc(opts.placeholder)}"`:'';

  if(opts.options){
    return `<div class="field ${opts.span?'span-2':''}">
      <label for="f-${name}">${esc(label)}</label>
      <select id="f-${name}" name="${name}" ${required}>
        ${opts.options.map(o=>{
          const val=typeof o==='string'?o:o.value;
          const text=typeof o==='string'?o:o.label;
          return `<option value="${esc(val)}" ${String(value)===String(val)?'selected':''}>${esc(text)}</option>`;
        }).join('')}
      </select>
      ${opts.hint?`<span class="field-hint">${esc(opts.hint)}</span>`:''}
    </div>`;
  }

  if(type==='textarea'){
    return `<div class="field ${opts.span?'span-2':''}">
      <label for="f-${name}">${esc(label)}</label>
      <textarea id="f-${name}" name="${name}" ${required}${placeholder}>${esc(value)}</textarea>
      ${opts.hint?`<span class="field-hint">${esc(opts.hint)}</span>`:''}
    </div>`;
  }

  return `<div class="field ${opts.span?'span-2':''}">
    <label for="f-${name}">${esc(label)}</label>
    <input id="f-${name}" name="${name}" type="${esc(type)}"
      value="${esc(value)}" ${required}${placeholder}
      ${opts.min!==undefined?`min="${esc(opts.min)}"`:''}
      ${opts.max!==undefined?`max="${esc(opts.max)}"`:''}
      ${opts.step!==undefined?`step="${esc(opts.step)}"`:''}>
    ${opts.hint?`<span class="field-hint">${esc(opts.hint)}</span>`:''}
  </div>`;
}

function modalLayout(title,subtitle,body,formType,wide=false){
  return `
    <div class="modal-overlay" data-action="modal-backdrop">
      <section class="modal-card ${wide?'modal-wide':''}" role="dialog" aria-modal="true">
        <header class="modal-head">
          <div>
            <h2>${esc(title)}</h2>
            <p>${esc(subtitle||'Điền thông tin bên dưới rồi lưu thay đổi.')}</p>
          </div>

          <button type="button" class="modal-close" data-action="close-modal">×</button>
        </header>

        <form data-form="${formType}" class="modal-body" novalidate>
          ${body}

          <div class="modal-form-error" role="alert" hidden></div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline btn-sm" data-action="close-modal">Hủy</button>
            <button type="submit" class="btn btn-primary btn-sm">Lưu thay đổi</button>
          </div>
        </form>
      </section>
    </div>
  `;
}

function renderModal(type,id){
  if(type==='profile'){
    if(!currentUser) return '';

    const info = `${roleLabel(currentUser.role)}${currentUser.role==='student'?' · Lớp '+currentUser.className:''}`;

    return modalLayout(
      'Chỉnh hồ sơ',
      'Thông tin cá nhân của tài khoản SynClass',
      `
      <div class="profile-intro">
        <span class="user-avatar" aria-hidden="true">
          ${esc(initials(currentUser.name))}
        </span>

        <div>
          <strong>${esc(currentUser.name)}</strong>
          <small>${esc(info)}</small>
        </div>
      </div>

      <div class="form-grid">
        ${field('Họ và tên','name',currentUser.name,{
          span:true,
          placeholder:'Nhập tên hiển thị'
        })}

        <div class="field">
          <label>Tên đăng nhập</label>
          <div class="profile-readonly">
            ${esc(currentUser.username)}
          </div>
        </div>

        <div class="field">
          <label>Vai trò</label>
          <div class="profile-readonly">
            ${esc(roleLabel(currentUser.role))}
          </div>
        </div>

        ${currentUser.role==='student'?`
          <div class="field span-2">
            <label>Lớp đang học</label>
            <div class="profile-readonly">
              ${esc(currentUser.className)}
            </div>
          </div>
        `:''}

        <div class="profile-password-heading span-2">
          Đổi mật khẩu (tùy chọn)
        </div>

        ${field('Mật khẩu mới','password','',{
          type:'password',
          span:true,
          required:false,
          placeholder:'Bỏ trống nếu không thay đổi'
        })}

        ${field('Nhập lại mật khẩu mới','confirmPassword','',{
          type:'password',
          span:true,
          required:false
        })}
      </div>

      <p class="profile-help">
        Tên được đồng bộ trên Supabase.
        Vai trò và lớp không thể tự ý thay đổi.
      </p>
      `,
      'profile'
    );
  }
  if(type==='submit'){
    if(currentUser?.role!=='student')return '';
    const a=assignmentFor(id);
    if(!a || a.className!==currentUser.className)return '';
    const old=submissionFor(a.id,currentUser.id);
    const reviewed=old && old.score!==null && old.score!==undefined;
    const fileLink=old?.attachmentDataUrl?.startsWith('https://')
      ? `<a class="btn btn-outline btn-sm" href="${esc(old.attachmentDataUrl)}" target="_blank" rel="noopener noreferrer">Xem tệp đã nộp: ${esc(old.attachmentName||'Tệp đính kèm')}</a>`
      : (old?.attachmentName?`<p>Đã đính kèm: ${esc(old.attachmentName)}</p>`:'');
    const summary=`
      <div class="alert-note">
        <b>${esc(a.title)}</b> · ${esc(a.subject)} · Lớp ${esc(a.className)}
        <p>${esc(a.description)}</p>
        ${renderAssignmentMaterialLinks(a)}
        <p>Hạn nộp: ${dateTimeLabel(a.dueAt)} · Điểm tối đa: ${esc(a.maxScore)}</p>
      </div>`;
    if(reviewed){
      return `<div class="modal-overlay" data-action="modal-backdrop">
        <section class="modal-card" role="dialog" aria-modal="true">
          <header class="modal-head"><div><h2>Bài đã được chấm</h2><p>Điểm số đã khóa, không thể sửa bài đã chấm.</p></div>
            <button type="button" class="modal-close" data-action="close-modal" aria-label="Đóng">×</button></header>
          <div class="modal-body">${summary}<p><b>Bài làm:</b></p><p style="white-space:pre-wrap">${esc(old.answer||'')}</p>
            ${fileLink}<p><b>Điểm: ${esc(old.score)}/${esc(a.maxScore)}</b></p>
            <p><b>Nhận xét:</b> ${esc(old.feedback||'Chưa có nhận xét.')}</p>
            <div class="modal-footer"><button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Đóng</button></div>
          </div>
        </section>
      </div>`;
    }
    return modalLayout(old?'Cập nhật bài nộp':'Làm bài & nộp bài',
      'Có thể chỉnh sửa trước khi giáo viên chấm. Tệp tối đa 8 MB.', `
      ${summary}
      <div class="form-grid">
        ${field('Nội dung bài làm','answer',old?.answer||'',{
          type:'textarea',span:true,required:false,
          placeholder:'Nhập nội dung bài làm của em...'
        })}
        <div class="field span-2">
          <label for="f-attachment">Đính kèm tệp (nếu có)</label>
          <input id="f-attachment" name="attachment" type="file"
            accept=".pdf,.txt,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx">
          <span class="field-hint">Cho phép Word, Excel, CSV, PowerPoint, PDF, TXT và ảnh; tối đa 8 MB.</span>
          ${fileLink}
        </div>
      </div>
    `,'submit',true);
  }
  if(type==='grade'){
    if(!['admin','teacher'].includes(currentUser?.role))return '';
    const sub=db.submissions.find(s=>s.id===id);
    const a=sub?assignmentFor(sub.assignmentId):null;
    if(!sub || !a || !canManageAssignment(a))return '';
    const fileLink=sub.attachmentDataUrl?.startsWith('https://')
      ? `<a class="btn btn-outline btn-sm" href="${esc(sub.attachmentDataUrl)}" target="_blank" rel="noopener noreferrer">Tải tệp học sinh: ${esc(sub.attachmentName||'Tệp đính kèm')}</a>`
      : (sub.attachmentName?`<p>Đính kèm: ${esc(sub.attachmentName)}</p>`:'');
    return modalLayout('Chấm bài & nhận xét',
      `${sub.studentName} · ${a.title} · Lớp ${a.className}`, `
      <div class="alert-note">
        <b>${esc(a.title)}</b> · ${esc(a.subject)}
        <p><b>Bài làm:</b></p><p style="white-space:pre-wrap">${esc(sub.answer||'')}</p>
        ${fileLink}
      </div>
      <div class="form-grid">
        ${field('Điểm (0 đến '+a.maxScore+')','score',sub.score??'',{
          type:'number',min:0,max:a.maxScore,step:0.01
        })}
        ${field('Nhận xét giáo viên','feedback',sub.feedback||'',{
          type:'textarea',required:false,span:true,
          placeholder:'Điểm mạnh, nội dung cần cải thiện...'
        })}
      </div>
    `,'grade',true);
  }
  if (type === 'teacher-invite') {
    if (currentUser?.role !== 'admin') return '';
    return modalLayout('Cấp mã đăng ký giáo viên', 'Mã chỉ hiển thị nguyên vẹn một lần sau khi tạo. Lưu mã ở nơi an toàn.', `
      <div class="form-grid">
        ${field('Họ tên hoặc ghi chú', 'label', '', {placeholder:'Ví dụ: Giáo viên Toán lớp 8/8'})}
        ${field('Bộ môn', 'subject', 'Toán', {options:subjectOptions})}
        <div class="field span-2">
          <label for="f-classes">Lớp phụ trách (giữ Ctrl để chọn nhiều)</label>
          <select id="f-classes" name="classes" multiple size="5" required>
            ${classOptions.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}
          </select>
        </div>
        ${field('Hiệu lực (ngày)', 'validDays', 7, {type:'number',min:1,max:30})}
      </div>
    `, 'teacher-invite');
  }
  if(type==='schedule'){
    const item=id?db.schedules.find(s=>s.id===id):null;
    const teachers=db.users.filter(u=>u.role==='teacher');

    const teacherField=currentUser.role==='admin'
      ? field('Giáo viên','teacherId',item?.teacherId||teachers[0]?.id||'',{
          options:teachers.map(t=>({value:t.id,label:`${t.name} · ${t.subject}`}))
        })
      : `<div class="field"><label>Giáo viên</label><p>${esc(currentUser.name)}</p></div>`;
    const allowedClasses = currentUser.role === 'teacher' ? (currentUser.classes || []) : classOptions;

    const body=`
      <div class="form-grid">
        ${field('Lớp','className',
          item?.className||(currentUser.role==='teacher'?(currentUser.classes||[])[0]||'8/8':'8/8'),
          {options:allowedClasses}
        )}

        ${field('Thứ','day',item?.day||1,{
          options:Object.entries(dayNames)
            .filter(([d])=>Number(d)<=6)
            .map(([value,label])=>({value,label}))
        })}

        ${field('Tiết','period',item?.period||1,{type:'number',min:1,max:8})}

        ${field('Môn học','subject',
          item?.subject||(currentUser.role==='teacher'?currentUser.subject:'Toán'),
          {options:subjectOptions}
        )}

        ${field('Giờ bắt đầu','start',item?.start||'07:00',{type:'time'})}
        ${field('Giờ kết thúc','end',item?.end||'07:45',{type:'time'})}

        ${teacherField}

        ${field('Phòng học','room',item?.room||'A203')}

        ${field('Ghi chú','note',item?.note||'',{
          type:'textarea',
          span:true,
          required:false
        })}
      </div>
    `;

    return modalLayout(
      item?'Chỉnh sửa tiết học':'Thêm tiết học',
      'Cập nhật lịch học theo lớp, ngày và tiết.',
      body,
      'schedule'
    );
  }

  if(type==='assignment'){
    const item=id?db.assignments.find(a=>a.id===id):null;
    const teachers=db.users.filter(u=>u.role==='teacher');

    const allowedClasses = currentUser.role === 'teacher' ? (currentUser.classes || []) : classOptions;
    const body=`
      <div class="form-grid">
        ${field('Tên bài tập','title',item?.title||'',{
          span:true,
          placeholder:'Ví dụ: Ôn tập chương I'
        })}

        ${field('Môn học','subject',
          item?.subject||(currentUser.role==='teacher'?currentUser.subject:'Toán'),
          {options:subjectOptions}
        )}

        ${field('Lớp nhận bài','className',
          item?.className||(currentUser.role==='teacher'?(currentUser.classes||[])[0]||'8/8':'8/8'),
          {options:allowedClasses}
        )}

        ${field('Hạn nộp','dueAt',
          inputDateTime(item?.dueAt||plusDays(3,23,0)),
          {type:'datetime-local'}
        )}

        ${field('Điểm tối đa','maxScore',item?.maxScore||10,{
          type:'number',
          min:1,
          max:100,
          step:0.5
        })}

        ${currentUser.role==='admin'
          ? field('Giáo viên phụ trách','teacherId',item?.teacherId||teachers[0]?.id||'',{
              options:teachers.map(t=>({value:t.id,label:`${t.name} · ${t.subject}`}))
            })
          : ''
        }

        ${field('Hướng dẫn / yêu cầu','description',item?.description||'',{
          type:'textarea',
          span:true,
          placeholder:'Mô tả yêu cầu, cách làm và tiêu chí cần chú ý...'
        })}
        <div class="field span-2">
          <label for="f-materialFiles">📎 Tài liệu giao cho học sinh (Word, Excel, PDF…)</label>
          <input id="f-materialFiles" name="materialFiles" type="file" multiple
            accept=".doc,.docx,.xls,.xlsx,.csv,.pdf,.txt,.ppt,.pptx,.png,.jpg,.jpeg">
          <span class="field-hint">Tối đa 5 tệp/bài tập, mỗi tệp tối đa 8 MB. Học sinh thuộc đúng lớp có thể tải xuống.</span>
          ${(item?.materials||[]).map(file => `
            <label style="display:flex;gap:8px;align-items:center;margin-top:7px;word-break:break-word">
              <input type="checkbox" name="removeMaterial" value="${esc(file.path)}">
              Gỡ tệp đã giao: ${esc(file.name)}
            </label>
          `).join('')}
        </div>
      </div>

      <div class="alert-note">
        Học sinh thuộc lớp đã chọn sẽ nhìn thấy bài tập.
        Giáo viên có thể xem bài nộp và nhập điểm kèm nhận xét.
      </div>
    `;

    return modalLayout(
      item?'Sửa bài tập':'Tạo bài tập mới',
      'Giao nhiệm vụ rõ ràng giúp học sinh chủ động hoàn thành.',
      body,
      'assignment',
      true
    );
  }

  if(type==='account'){
    const item=id?db.users.find(u=>u.id===id):null;
    const role=item?.role||'student';

    const body=`
      ${item
        ? `<div class="alert-note">
            Để giữ an toàn dữ liệu, mật khẩu không được hiển thị.
            Chỉ nhập mật khẩu mới nếu muốn đặt lại.
          </div>`
        : ''
      }

      <div class="form-grid">
        ${field('Họ và tên','name',item?.name||'',{span:true})}

        ${field('Tên đăng nhập','username',item?.username||'',{
          hint:'Không dấu, không khoảng trắng. Ví dụ: hs.ngocanh'
        })}

        ${
          item
            ? field('Vai trò','role',role,{
                options:[{value:role,label:roleLabel(role)}]
              })
            : field('Vai trò','role',role,{
                options:[
                  {value:'teacher',label:'Giáo viên'},
                  {value:'student',label:'Học sinh'}
                ]
              })
        }

        ${field(
          item?'Mật khẩu mới (để trống nếu giữ nguyên)':'Mật khẩu',
          'password',
          '',
          {
            type:'password',
            required:!item,
            hint:'Ít nhất 8 ký tự. Supabase Auth quản lý mật khẩu và không hiển thị lại sau khi tạo.'
          }
        )}

        <div id="account-class-field" class="${role==='student'?'':'hidden'}">
          ${field('Lớp học','className',item?.className||'8/8',{
            options:classOptions
          })}
        </div>

        <div id="account-teacher-fields" class="${role==='teacher'?'':'hidden'}">
          ${field('Mã giáo viên','teacherCode',item?.teacherCode||'',{
            hint:'Mã riêng, ví dụ GV003'
          })}

          ${field('Bộ môn','subject',item?.subject||'Toán',{
            options:subjectOptions
          })}

          <div class="field">
            <label for="f-classes">Lớp phụ trách</label>

            <select id="f-classes" name="classes" multiple size="3">
              ${classOptions.map(c=>`
                <option value="${c}" ${(item?.classes||[]).includes(c)?'selected':''}>
                  ${c}
                </option>
              `).join('')}
            </select>

            <span class="field-hint">Giữ Ctrl (Windows) để chọn nhiều lớp.</span>
          </div>
        </div>
      </div>
    `;

    return modalLayout(
      item?'Chỉnh sửa tài khoản':'Tạo tài khoản mới',
      'Tài khoản được tạo trong Supabase Auth; mật khẩu không được lưu vào hồ sơ công khai.',
      body,
      'account'
    );
  }

  return '';
}

function getFormData(form){
  return Object.fromEntries(new FormData(form).entries());
}

function formError(message){
  const box=$('.modal-form-error');

  if(box){
    box.textContent=message;
    box.hidden=false;
  }

  toast(message,'error');
}
function renderTeacherInvites(){
  if(currentUser?.role!=='admin')return '';

  const status=v=>{
    if(v.used_at)return 'Đã sử dụng';
    if(v.revoked_at)return 'Đã thu hồi';
    if(new Date(v.expires_at)<new Date())return 'Hết hạn';
    return 'Chưa sử dụng';
  };

  const rows=teacherInvites.map(v=>`
    <tr>
      <td>
        <span class="table-title">${esc(v.label||'Giáo viên')}</span>
        <span class="table-sub">Đuôi mã: ${esc(v.code_hint||'')}</span>
      </td>
      <td>${esc(v.subject||'')}</td>
      <td>${esc((v.classes||[]).join(', '))}</td>
      <td>${dateLabel(v.expires_at)}</td>
      <td><span class="badge badge-blue">${status(v)}</span></td>
      <td>
        ${!v.used_at&&!v.revoked_at
          ? `<button class="btn btn-outline btn-sm" data-action="revoke-teacher-invite" data-id="${esc(v.id)}">Thu hồi</button>`
          : '—'
        }
      </td>
    </tr>
  `).join('');

  return `
    <section class="panel" style="margin-top:20px">
      <div class="panel-head">
        <div>
          <h3>Mã đăng ký giáo viên</h3>
          <p>Admin cấp mã một lần; giáo viên dùng mã để đăng ký từ bất kỳ máy nào.</p>
        </div>

        <button class="btn btn-primary btn-sm" data-action="teacher-invite-add">
          ＋ Cấp mã giáo viên
        </button>
      </div>

      ${teacherInviteError ? `<p class="alert-note" role="alert">${esc(teacherInviteError)}</p>` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Ghi chú</th>
              <th>Bộ môn</th>
              <th>Lớp</th>
              <th>Hết hạn</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>

          <tbody>
            ${rows||'<tr><td colspan="6">Chưa có mã giáo viên nào.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

async function handleScheduleForm(form){
  const v=getFormData(form);
  const day=Number(v.day);
  const period=Number(v.period);

  if(!v.subject||!v.className||!v.start||!v.end){
    return formError('Vui lòng điền đầy đủ thông tin tiết học.');
  }

  if(v.start>=v.end){
    return formError('Giờ kết thúc phải sau giờ bắt đầu.');
  }

  const edit=modalState?.id?db.schedules.find(s=>s.id===modalState.id):null;

  const teacherId=currentUser.role==='teacher' ? currentUser.id : (v.teacherId || '');
  if(currentUser.role==='teacher' && !(currentUser.classes || []).includes(v.className)) {
    return formError('Giáo viên chỉ được sửa lịch các lớp mình phụ trách.');
  }

  const teacher=userFor(teacherId);

  if(!teacher){
    return formError('Hãy chọn giáo viên hợp lệ.');
  }

  const item={
    id:edit?.id||uid(),
    day,
    period,
    start:v.start,
    end:v.end,
    subject:v.subject,
    className:v.className,
    teacherName:teacher.name,
    teacherId,
    room:(v.room||'').trim(),
    note:(v.note||'').trim()
  };

  if(edit)Object.assign(edit,item);
  else db.schedules.push(item);

  try{
    await saveDB(['schedules']);
    closeModal();
    renderWorkspace();
    toast(edit?'Đã cập nhật thời khóa biểu.':'Đã thêm tiết học.','success');
  }catch(error){
    formError(error.message||'Không thể lưu thời khóa biểu.');
  }
}

async function handleAssignmentForm(form){
  const v=getFormData(form);
  const maxScore=Number(v.maxScore);
  const dueAt=new Date(v.dueAt);
  const newFiles = Array.from(form.elements.materialFiles?.files || []);
  const oldAssignment = modalState?.id ? db.assignments.find(a=>a.id===modalState.id) : null;
  const oldMaterials = Array.isArray(oldAssignment?.materials) ? oldAssignment.materials : [];
  const removedPaths = new Set([...form.querySelectorAll('input[name="removeMaterial"]:checked')].map(el => el.value));
  const remainingMaterials = oldMaterials.filter(file => !removedPaths.has(file.path));
  if (newFiles.length + remainingMaterials.length > SYNCLASS_MATERIAL_MAX) {
    return formError('Tối đa 5 tệp đính kèm cho mỗi bài tập. Hãy gỡ tệp cũ nếu cần.');
  }
  if (newFiles.some(file => !validAssignmentMaterial(file))) {
    return formError('Tệp không hợp lệ. Chỉ nhận Word, Excel, CSV, PowerPoint, PDF, TXT, ảnh (tối đa 8 MB/tệp).');
  }

  if(!String(v.title||'').trim()||!String(v.description||'').trim()){
    return formError('Nhập tên bài tập và hướng dẫn cho học sinh.');
  }
  if(!v.dueAt || Number.isNaN(dueAt.getTime())){
    return formError('Hạn nộp không hợp lệ.');
  }
  if(currentUser.role==='teacher' && !(currentUser.classes || []).includes(v.className)){
    return formError('Giáo viên chỉ được giao bài cho lớp mình phụ trách.');
  }

  if(!Number.isFinite(maxScore)||maxScore<=0||maxScore>100){
    return formError('Điểm tối đa phải lớn hơn 0 và không vượt quá 100.');
  }

  const edit=modalState?.id?db.assignments.find(a=>a.id===modalState.id):null;
  const teacher=currentUser.role==='admin'?userFor(v.teacherId):currentUser;

  if(!teacher||teacher.role!=='teacher'){
    return formError('Hãy chọn giáo viên phụ trách hợp lệ.');
  }

  const item={
    id:edit?.id||uid(),
    title:v.title.trim(),
    subject:v.subject,
    className:v.className,
    teacherId:teacher.id,
    teacherName:teacher.name,
    description:v.description.trim(),
    dueAt:dueAt.toISOString(),
    maxScore,
    materials: oldMaterials,
    createdAt:edit?.createdAt||new Date().toISOString()
  };

  if(edit)Object.assign(edit,item);
  else db.assignments.unshift(item);

  try{
    // Save assignment first so Storage RLS can verify its class and teacher.
    await saveDB(['assignments']);
    const stored = edit || item;
    const uploaded = [];
    if (newFiles.length || removedPaths.size) {
      try {
        for (const file of newFiles) {
          const material = await window.NovaSupabase.uploadAssignmentMaterial(file, stored.id, currentUser.id);
          uploaded.push(material);
        }
        stored.materials = remainingMaterials.concat(uploaded);
        await saveDB(['assignments']);
      } catch (attachmentError) {
        stored.materials = oldMaterials;
        for (const file of uploaded) {
          await window.NovaSupabase.removeAssignmentMaterial(file.path).catch(() => {});
        }
        throw new Error('Thông tin bài tập đã lưu, nhưng tệp đính kèm chưa cập nhật: ' + (attachmentError?.message || attachmentError));
      }
      // Clean up removed files only AFTER the database no longer references them.
      for (const file of oldMaterials.filter(file => removedPaths.has(file.path))) {
        await window.NovaSupabase.removeAssignmentMaterial(file.path).catch(error =>
          console.warn('Chưa dọn được tệp cũ:', error?.message || error));
      }
    }
    await refreshRemoteData();
    closeModal();
    renderWorkspace();
    toast(edit?'Đã cập nhật bài tập và tài liệu.':'Đã giao bài tập và tài liệu thành công.','success');
  }catch(error){
    formError(error.message||'Không thể lưu bài tập.');
  }
}

async function handleProfileForm(form) {
  if (profileSaveInProgress || !currentUser) return;

  const v = getFormData(form);
  const name = String(v.name || '').trim().replace(/\s+/g, ' ');
  const password = v.password || '';
  const confirmation = v.confirmPassword || '';

  if (
    name.length < 2 ||
    name.length > 80 ||
    /[\x00-\x1f\x7f]/.test(name)
  ) {
    return formError(
      'Họ và tên phải từ 2 đến 80 ký tự.'
    );
  }

  if (password || confirmation) {
    if (password.length < 8) {
      return formError('Mật khẩu cần ít nhất 8 ký tự.');
    }

    if (password !== confirmation) {
      return formError('Hai mật khẩu không khớp.');
    }
  }

  if (name === currentUser.name && !password) {
    closeModal();
    toast('Hồ sơ không có thay đổi.', 'info');
    return;
  }

  const authClient = window.NovaSupabase?.client;

  if (!authClient) {
    return formError('Không kết nối được Supabase.');
  }

  let check;

  try {
    check = await authClient.auth.getUser();
  } catch (_) {
    return formError(
      'Không kiểm tra được phiên đăng nhập. Hãy thử lại khi có mạng.'
    );
  }

  const verifiedUser = check.data?.user;

  if (!verifiedUser) {
    closeModal();
    returnLanding();

    toast(
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại trong tab này.',
      'error'
    );

    return;
  }

  if (check.error) {
    return formError(
      'Không xác minh được phiên đăng nhập: ' + check.error.message
    );
  }

  if (verifiedUser.id !== currentUser.id) {
    closeModal();
    returnLanding();

    toast(
      'Phiên đã chuyển sang tài khoản khác. Vui lòng đăng nhập lại.',
      'error'
    );

    return;
  }

  profileSaveInProgress = true;

  const saveButton = form.querySelector('[type="submit"]');

  if (saveButton) {
    saveButton.disabled = true;
    saveButton.textContent = 'Đang lưu…';
  }

  let nameUpdated = false;

  try {
    if (name !== currentUser.name) {
      const updated = await window.NovaSupabase.updateOwnProfile(name);

      currentUser.name = updated;

      const existing = db.users.find(
        u => u.id === currentUser.id
      );

      if (existing) existing.name = updated;

      nameUpdated = true;
    }

    if (password) {
      await window.NovaSupabase.changeOwnPassword(password);
    }

    closeModal();
    renderWorkspace();

    toast('Đã lưu hồ sơ thành công.', 'success');
  } catch (error) {
    if (nameUpdated) renderWorkspace();

    formError(
      (nameUpdated
        ? 'Đã lưu tên, nhưng đổi mật khẩu thất bại: '
        : 'Không thể lưu hồ sơ: ') +
      (error?.message || String(error))
    );
  } finally {
    profileSaveInProgress = false;

    if (saveButton?.isConnected) {
      saveButton.disabled = false;
      saveButton.textContent = 'Lưu thay đổi';
    }
  }
}
async function handleAccountForm(form){
  const v=getFormData(form);
  const edit=modalState?.id?db.users.find(u=>u.id===modalState.id):null;

  const role=v.role;
  const name=(v.name||'').trim();
  const username=(v.username||'').trim().toLowerCase();
  const password=v.password||'';

  const classes=$('#f-classes')
    ? [...$('#f-classes').selectedOptions].map(o=>o.value)
    : [];

  if(!name||!username){
    return formError('Vui lòng nhập họ tên và tên đăng nhập.');
  }

  if(!/^[a-z0-9._-]{3,30}$/.test(username)){
    return formError('Tên đăng nhập cần 3–30 ký tự: chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.');
  }

  if(db.users.some(u=>u.id!==edit?.id&&u.username.toLowerCase()===username)){
    return formError('Tên đăng nhập này đã được sử dụng.');
  }

  if(!edit&&!password){
    return formError('Tài khoản mới cần có mật khẩu.');
  }

  if(password&&password.length<8){
    return formError('Mật khẩu phải có ít nhất 8 ký tự.');
  }

  if(role==='student'&&!v.className){
    return formError('Hãy chọn lớp học cho học sinh.');
  }

  if(role==='teacher'){
    if(!(v.teacherCode||'').trim()){
      return formError('Tài khoản giáo viên phải có mã giáo viên.');
    }

    if(!classes.length){
      return formError('Hãy chọn ít nhất một lớp phụ trách cho giáo viên.');
    }
  }

  const payload={
    action:edit?'update':'create',
    userId:edit?.id,
    name,
    username,
    password,
    role,
    className:role==='student'?(v.className||'8/8'):'',
    teacherCode:role==='teacher'?(v.teacherCode||'').trim().toUpperCase():'',
    subject:role==='teacher'?(v.subject||''):'',
    classes:role==='teacher'?classes:[]
  };

  try{
    await window.NovaSupabase.manageUser(payload);
    await refreshRemoteData();

    closeModal();
    renderWorkspace();

    toast(edit?'Đã cập nhật tài khoản.':'Đã tạo tài khoản mới.','success');
  }catch(error){
    formError(error.message||'Không thể tạo tài khoản.');
  }
}

async function handleTeacherInviteForm(form) {
  if (currentUser?.role !== 'admin') return formError('Chỉ Admin được cấp mã.');
  const data = getFormData(form);
  const classes = [...form.querySelector('#f-classes').selectedOptions].map(x=>x.value);
  const validDays = Number(data.validDays);
  if (!String(data.label || '').trim() || !data.subject || !classes.length) {
    return formError('Hãy nhập ghi chú, môn học và ít nhất một lớp.');
  }
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > 30) {
    return formError('Hiệu lực phải từ 1 đến 30 ngày.');
  }
  const submit = form.querySelector('[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const result = await window.NovaSupabase.manageUser({
      action:'create-invite', label:String(data.label).trim(),
      subject:String(data.subject), classes, validDays
    });
    if (!result?.code) throw new Error('Máy chủ không trả về mã đăng ký.');
    newTeacherCode = result.code;
    // Mã chỉ được trả về một lần: lỗi tải danh sách không được làm mất cửa sổ hiện mã.
    try {
      teacherInvites = await window.NovaSupabase.listTeacherInvites();
      teacherInviteError = '';
    } catch (listError) {
      teacherInviteError = 'Đã cấp mã, nhưng chưa tải được danh sách: ' + (listError.message || String(listError));
    }
    closeModal();
    renderWorkspace();
    // Mã chỉ hiển thị một lần, không tự chèn vào localStorage hoặc URL.
    $('#modal-root').innerHTML = `
      <div class="modal-overlay">
        <section class="modal-card" role="dialog" aria-modal="true">
          <header class="modal-head"><div><h2>Mã giáo viên đã tạo</h2><p>Sao chép mã ngay. Đóng cửa sổ sẽ không thể xem lại mã nguyên vẹn.</p></div></header>
          <div class="modal-body">
            <p><strong>Mã đăng ký giáo viên</strong></p>
            <input readonly aria-label="Mã đăng ký giáo viên" value="${esc(newTeacherCode)}" style="width:100%;padding:12px">
            <div class="modal-footer">
              <button type="button" class="btn btn-outline" data-action="copy-teacher-invite">Sao chép mã</button>
              <button type="button" class="btn btn-primary" data-action="close-teacher-invite">Đã lưu mã, đóng</button>
            </div>
          </div>
        </section>
      </div>`;
    toast('Đã cấp mã giáo viên thành công.', 'success');
  } catch(error) {
    formError(error.message || 'Không cấp được mã giáo viên.');
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleSubmitForm(form){
  const v=getFormData(form);
  const a=db.assignments.find(x=>x.id===modalState?.id);

  if(!a)return formError('Không tìm thấy bài tập.');

  const file=form.elements.attachment?.files?.[0];
  if(file && !validAssignmentMaterial(file)){
    return formError('Tệp nộp bài không hợp lệ. Chỉ nhận Word, Excel, CSV, PowerPoint, PDF, TXT và ảnh, tối đa 8 MB.');
  }

  const existing = submissionFor(a.id, currentUser.id);
  if(existing?.score !== null && existing?.score !== undefined){
    return formError('Bài đã được chấm, không thể sửa lại.');
  }
  if(!String(v.answer||'').trim()&&!file&&!existing?.attachmentPath){
    return formError('Hãy nhập nội dung bài làm hoặc đính kèm tệp.');
  }

  try{
    let attachmentPath=existing?.attachmentPath || null;
    let attachmentName=existing?.attachmentName || null;

    if(file){
      attachmentPath=await window.NovaSupabase.uploadAttachment(
        file,
        a.id,
        currentUser.id
      );
      attachmentName=file.name;
    }

    await window.NovaSupabase.submitAssignment(
      a.id,
      v.answer.trim(),
      attachmentPath,
      attachmentName
    );

    await refreshRemoteData();
    closeModal();
    renderWorkspace();

    toast('Nộp bài thành công!','success');
  }catch(error){
    formError(error.message||'Không thể nộp bài.');
  }
}

async function handleGradeForm(form){
  const s=db.submissions.find(x=>x.id===modalState?.id);
  if(!s)return formError('Không tìm thấy bài nộp.');

  const a=assignmentFor(s.assignmentId);
  if(!a) return formError('Không tìm thấy bài tập tương ứng.');
  const rawScore=String(form.elements.score.value||'').trim();
  const score=Number(rawScore);
  if(!rawScore || !Number.isFinite(score)||score<0||score>Number(a.maxScore)){
    return formError(`Điểm phải từ 0 đến ${a.maxScore}.`);
  }

  try{
    await window.NovaSupabase.gradeSubmission(
      s.id,
      score,
      (form.elements.feedback.value||'').trim()
    );

    await refreshRemoteData();
    closeModal();
    renderWorkspace();

    toast('Đã lưu điểm và nhận xét.','success');
  }catch(error){
    formError(error.message||'Không thể lưu điểm.');
  }
}

function exportData(){
  const payload={
    exportedAt:new Date().toISOString(),
    note:'Bản xuất không bao gồm mật khẩu hoặc khóa bí mật.',
    data:db
  };

  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');

  a.href=url;
  a.download=`SynClass-backup-${todayKey()}.json`;

  document.body.append(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);

  toast('Đã xuất dữ liệu.','success');
}

function filterSchedule(){
  const query=($('#schedule-search')?.value||'').trim().toLowerCase();
  const cls=$('#schedule-class-filter')?.value||'';

  let list=db.schedules.slice();

  if(currentUser.role==='student'){
    list=list.filter(s=>s.className===currentUser.className);
  }

  if(cls)list=list.filter(s=>s.className===cls);

  if(query){
    list=list.filter(s=>
      [s.subject,s.teacherName,s.className,s.room,dayNames[s.day]]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }

  list.sort((a,b)=>a.day-b.day||a.period-b.period);

  const days=[...new Set(list.map(s=>s.day))].sort((a,b)=>a-b);

  $('#schedule-results').innerHTML=renderScheduleGroups(list,days);
}

function filterAssignments(){
  const query=($('#assignment-search')?.value||'').trim().toLowerCase();
  const cls=$('#assignment-class-filter')?.value||'';
  const status=$('#assignment-status-filter')?.value||'';

  let list=visibleAssignments().slice();
  if(status) list=list.filter(a=>{
    if(currentUser.role==='student'){
      const s=submissionFor(a.id,currentUser.id);
      if(status==='pending')return !s;
      if(status==='submitted')return s && (s.score===null || s.score===undefined);
      if(status==='graded')return s && s.score!==null && s.score!==undefined;
    } else {
      const subs=db.submissions.filter(s=>s.assignmentId===a.id);
      if(status==='pending')return subs.some(s=>s.score===null || s.score===undefined);
      if(status==='submitted')return subs.length>0;
      if(status==='graded')return subs.some(s=>s.score!==null && s.score!==undefined);
    }
    return true;
  });

  if(cls)list=list.filter(a=>a.className===cls);

  if(query){
    list=list.filter(a=>
      [a.title,a.subject,a.teacherName,a.description,a.className]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }

  $('#assignment-results').innerHTML=renderAssignmentCards(list);
}

function filterSubmissions(){
  const query=($('#submission-search')?.value||'').trim().toLowerCase();
  const status=$('#submission-status-filter')?.value || '';

  let subs=visibleSubmissions().filter(s=> !selectedAssignmentFilter || s.assignmentId === selectedAssignmentFilter);
  if(status==='graded') subs=subs.filter(s=>s.score!==null && s.score!==undefined);
  if(status==='pending') subs=subs.filter(s=>s.score===null || s.score===undefined);

  if(query){
    subs=subs.filter(s=>{
      const a=assignmentFor(s.assignmentId);
      return [s.studentName,a?.title,a?.subject]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }

  $('#submission-results').innerHTML=renderSubmissionTable(subs);
}

function filterAccounts(){
  const query=($('#account-search')?.value||'').trim().toLowerCase();
  const role=$('#account-role-filter')?.value||'';

  let users=db.users.slice();

  if(role)users=users.filter(u=>u.role===role);

  if(query){
    users=users.filter(u=>
      [u.name,u.username,u.teacherCode,u.subject,u.className]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }

  $('#account-results').innerHTML=renderAccountTable(users);
}

document.addEventListener('click',event=>{
  const menu = document.getElementById('synclass-account-menu');

  if (menu && !event.target.closest('.topbar-account')) {
    menu.hidden = true;

    document.querySelector('.account-menu-toggle')
      ?.setAttribute('aria-expanded', 'false');
  }
  const target=event.target.closest('[data-action]');
  if(!target)return;

  const action=target.dataset.action;
  const id=target.dataset.id;
  if (action === 'download-assignment-material') {
    event.preventDefault();
    const assignment = assignmentFor(id);
    const material = assignment?.materials?.find(file => file.path === target.dataset.path);
    if (!material) { toast('Không tìm thấy tài liệu trong bài tập.', 'error'); return; }
    target.disabled = true;
    void (async () => {
      try {
        const blob = await window.NovaSupabase.downloadAssignmentMaterial(material.path);
        const href = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = href;
        a.download = material.name;
        document.body.appendChild(a);
        a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 30000);
      } catch (error) {
        toast('Không tải được tài liệu: ' + (error?.message || String(error)), 'error');
      } finally { target.disabled = false; }
    })();
    return;
  }
  if (action==='account-menu-toggle') {
    event.preventDefault();

    const panel = document.getElementById('synclass-account-menu');

    if (!panel) return;

    panel.hidden = !panel.hidden;

    target.setAttribute('aria-expanded', String(!panel.hidden));

    if (!panel.hidden) {
      panel.querySelector('[role="menuitem"]')?.focus();
    }

    return;
  }

  if (action==='open-profile') {
    event.preventDefault();

    const panel = document.getElementById('synclass-account-menu');

    if (panel) panel.hidden = true;

    document.querySelector('.account-menu-toggle')
      ?.setAttribute('aria-expanded', 'false');

    openModal('profile');
    return;
  }

  if(action==='open-login'){
    event.preventDefault();
    openLogin(target.dataset.role||'student');
    return;
  }

  if(action==='close-login'){
    $('#auth-root').innerHTML='';
    return;
  }

  if(action==='auth-backdrop'&&event.target===target){
    $('#auth-root').innerHTML='';
    return;
  }

  if(action==='login-role'){
    loginRole=target.dataset.role;
    teacherRegistrationMode=false;
    lastLoginError='';
    $('#auth-root').innerHTML=renderLogin();
    return;
  }

  if(action==='open-teacher-registration'){
    teacherRegistrationMode=true;
    lastLoginError='';
    $('#auth-root').innerHTML=renderLogin();
    return;
  }

  if(action==='back-teacher-login'){
    teacherRegistrationMode=false;
    loginRole='teacher';
    lastLoginError='';
    $('#auth-root').innerHTML=renderLogin();
    return;
  }

  if(action==='forgot-password'){
    toast('Nếu quên mật khẩu, liên hệ quản trị viên để đặt lại mật khẩu.','info');
    return;
  }

  if(action==='navigate'){
    if(!navItems().some(([key])=>key===target.dataset.page)) return;
    if(target.dataset.page !== 'submissions') selectedAssignmentFilter='';
    activePage=target.dataset.page;
    renderWorkspace();
    if (activePage === 'accounts' && currentUser?.role === 'admin') {
      window.NovaSupabase.listTeacherInvites()
        .then(data=>{
          teacherInvites = data;
          teacherInviteError = '';
          if (activePage === 'accounts') renderWorkspace();
        })
        .catch(error=>{
          teacherInviteError = error.message || 'Không đọc được mã giáo viên.';
          if (activePage === 'accounts') renderWorkspace();
        });
    }
    return;
  }

  if(action==='cloud-refresh'){
    refreshFromCloud();
    return;
  }

  if(action==='home'){
    event.preventDefault();
    activePage='dashboard';
    renderWorkspace();
    return;
  }

  if(action==='logout'){
    event.preventDefault();

    const panel = document.getElementById('synclass-account-menu');
    if (panel) panel.hidden = true;

    document.querySelector('.account-menu-toggle')
      ?.setAttribute('aria-expanded', 'false');

    if (logoutInProgress || !currentUser) return;

    logoutInProgress = true;
    target.disabled = true;
    target.setAttribute('aria-busy', 'true');
    target.textContent = 'Đang đăng xuất…';

    void (async () => {
      try {
        const result = await window.NovaSupabase.signOut();

        returnLanding();

        toast(
          result?.localOnly
            ? 'Đã đăng xuất khỏi thiết bị này.'
            : 'Đã đăng xuất thành công.',
          'success'
        );
      } catch (error) {
        toast(
          'Không thể đăng xuất: ' +
          (error?.message || String(error)),
          'error'
        );

        if (target.isConnected) {
          target.disabled = false;
          target.removeAttribute('aria-busy');
          target.innerHTML = '↪ &nbsp; Đăng xuất';
        }
      } finally {
        logoutInProgress = false;
      }
    })();

    return;
  }

  if(action==='close-teacher-invite'){
    newTeacherCode = '';
    $('#modal-root').innerHTML = '';
    return;
  }
  if(action==='close-modal'){
    closeModal();
    return;
  }

  if(action==='modal-backdrop'&&event.target===target){
    closeModal();
    return;
  }

  if(action==='clear-assignment-filter'){
    selectedAssignmentFilter='';
    if(activePage==='submissions')renderWorkspace();
    return;
  }
  if(action==='view-assignment-submissions'){
    if(!['admin','teacher'].includes(currentUser?.role))return;
    const assignment=assignmentFor(id);
    if(!assignment || !canManageAssignment(assignment))return;
    selectedAssignmentFilter=id;
    activePage='submissions';
    renderWorkspace();
    return;
  }
  if(action==='schedule-delete'){
    const item=db.schedules.find(s=>s.id===id);
    if(!item || !canManageSchedule(item))return;
    if(!confirm(`Xóa tiết ${item.period} · ${item.subject} · lớp ${item.className}?`))return;
    target.disabled=true;
    db.schedules=db.schedules.filter(s=>s.id!==id);
    saveDB(['schedules']).then(()=>{
      renderWorkspace(); toast('Đã xóa tiết học.','success');
    }).catch(error=>{renderWorkspace();toast(error.message || 'Không thể xóa tiết học.','error')});
    return;
  }
  if(action==='assignment-delete'){
    const item=assignmentFor(id);
    if(!item || !canManageAssignment(item))return;
    if(db.submissions.some(s=>s.assignmentId===id)){
      toast('Bài tập đã có bài nộp. Không xóa để tránh mất bài làm và điểm của học sinh.','error');
      return;
    }
    if(!confirm(`Xóa bài tập “${item.title}” của lớp ${item.className}?`))return;
    target.disabled=true;
    db.assignments=db.assignments.filter(a=>a.id!==id);
    saveDB(['assignments']).then(()=>{
      renderWorkspace();toast('Đã xóa bài tập chưa có bài nộp.','success');
    }).catch(error=>{renderWorkspace();toast(error.message || 'Không xóa được bài tập.','error')});
    return;
  }
  if(action==='account-delete'){
    if(currentUser?.role!=='admin')return;
    const u=db.users.find(x=>x.id===id);
    if(!u || u.role==='admin')return;
    if(db.assignments.some(a=>a.teacherId===id) || db.schedules.some(s=>s.teacherId===id) || db.submissions.some(s=>s.studentId===id)){
      toast('Tài khoản này có dữ liệu học tập liên quan. Không xóa để tránh mất bài tập, điểm số hoặc lịch học.','error');
      return;
    }
    const answer=prompt(`Xóa vĩnh viễn tài khoản ${u.username}? Dữ liệu liên quan có thể bị xóa theo khóa ngoại. Nhập chính xác tên đăng nhập để xác nhận:`);
    if(answer!==u.username)return;
    target.disabled=true;
    window.NovaSupabase.manageUser({action:'delete',userId:id})
      .then(async()=>{await refreshRemoteData();renderWorkspace();toast('Đã xóa tài khoản.','success')})
      .catch(error=>{target.disabled=false;toast(error.message||'Không thể xóa tài khoản.','error')});
    return;
  }
  if(action==='schedule-add'){openModal('schedule');return;}
  if(action==='schedule-edit'){openModal('schedule',id);return;}
  if(action==='assignment-add'){openModal('assignment');return;}
  if(action==='assignment-edit'){openModal('assignment',id);return;}
  if(action==='submit-assignment'){openModal('submit',id);return;}
  if(action==='grade-submission'){openModal('grade',id);return;}
  if(action==='teacher-invite-add'){
    if (currentUser?.role !== 'admin') return;
    openModal('teacher-invite');
    return;
  }
  if(action==='revoke-teacher-invite'){
    if (currentUser?.role !== 'admin' || !id) return;
    if (!confirm('Thu hồi mã giáo viên chưa sử dụng này?')) return;
    target.disabled = true;
    window.NovaSupabase.manageUser({action:'revoke-invite', inviteId:id})
      .then(async ()=>{
        teacherInvites = await window.NovaSupabase.listTeacherInvites();
        renderWorkspace();
        toast('Đã thu hồi mã giáo viên.', 'success');
      })
      .catch(error=>{
        target.disabled = false;
        toast('Thu hồi không thành công: ' + (error.message || String(error)), 'error');
      });
    return;
  }
  if(action==='copy-teacher-invite'){
    if (!newTeacherCode) return;
    if(!navigator.clipboard?.writeText){
      const box=$('#modal-root input[readonly]');
      box?.focus(); box?.select();
      toast('Trình duyệt không hỗ trợ sao chép tự động. Hãy bấm Ctrl+C để sao chép mã.', 'info');
      return;
    }
    navigator.clipboard.writeText(newTeacherCode)
      .then(()=>toast('Đã sao chép mã giáo viên.', 'success'))
      .catch(()=>{
        const box=$('#modal-root input[readonly]');box?.focus();box?.select();
        toast('Không thể sao chép tự động. Bấm Ctrl+C để sao chép mã.', 'error');
      });
    return;
  }
  if(action==='account-add'){openModal('account');return;}
  if(action==='account-edit'){openModal('account',id);return;}
  if(action==='export-data'){exportData();return;}
});

document.addEventListener('keydown',event=>{
  if (event.key !== 'Escape') return;

  const panel = document.getElementById('synclass-account-menu');

  if (!panel || panel.hidden) return;

  panel.hidden = true;

  const toggle = document.querySelector('.account-menu-toggle');

  toggle?.setAttribute('aria-expanded', 'false');
  toggle?.focus();
});
document.addEventListener('submit',async event=>{
  const form=event.target;

  if(form.id==='login-form'){
    event.preventDefault();
    await loginSubmit(form);
    return;
  }

  if(form.id==='teacher-registration-form'){
    event.preventDefault();
    await teacherRegistrationSubmit(form);
    return;
  }

  if(!form.matches('[data-form]'))return;

  event.preventDefault();

  const type=form.dataset.form;
  if(type==='profile')await handleProfileForm(form);

  if(type==='teacher-invite')await handleTeacherInviteForm(form);
  if(type==='schedule')await handleScheduleForm(form);
  if(type==='assignment')await handleAssignmentForm(form);
  if(type==='account')await handleAccountForm(form);
  if(type==='submit')await handleSubmitForm(form);
  if(type==='grade')await handleGradeForm(form);
});

document.addEventListener('input',event=>{
  if (event.target?.closest?.('#teacher-registration-form')) {
    const form = event.target.closest('form');
    const error = form?.querySelector('.login-error');
    if (error) error.textContent = '';
    if (event.target.id === 'reg-user') {
      const hint = form.querySelector('#reg-user-hint');
      const normalized = normalizeTeacherUsername(event.target.value);
      if (hint) hint.textContent = normalized && normalized !== event.target.value
        ? 'Tên đăng nhập sẽ được tạo: ' + normalized
        : 'Chỉ dùng chữ không dấu, số, dấu chấm, _ hoặc -.';
    }
  }
  if(event.target.id==='schedule-search')filterSchedule();
  if(event.target.id==='assignment-search')filterAssignments();
  if(event.target.id==='submission-search')filterSubmissions();
  if(event.target.id==='account-search')filterAccounts();
});

document.addEventListener('change',event=>{
  if(event.target.id==='schedule-class-filter')filterSchedule();
  if(event.target.id==='assignment-class-filter'||event.target.id==='assignment-status-filter')filterAssignments();
  if(event.target.id==='submission-status-filter')filterSubmissions();
  if(event.target.id==='account-role-filter')filterAccounts();

  if(event.target.name==='role'&&modalState?.type==='account'){
    syncAccountRoleFields();
  }
});

(async function bootstrapOptifineQuantuese(){
  if(!window.NovaSupabase?.configured)return;

  try{
    const {data,error}=await window.NovaSupabase.client.auth.getSession();

    if(error)throw error;
    if(!data.session)return;

    // Phiên giáo viên cần nhập lại mã xác minh sau khi khôi phục trang.
    // Không tự động mở Workspace chỉ vì Supabase còn access token.
    const restoredProfile = await window.NovaSupabase.getCurrentProfile();
    if (restoredProfile.role === 'teacher') {
      await window.NovaSupabase.signOut();
      loginRole = 'teacher';
      openLogin('teacher');
      toast('Vui lòng đăng nhập và xác minh lại mã giáo viên.', 'info');
      return;
    }

    const result=await window.NovaSupabase.loadData();

    db=result.db;
    currentUser=result.user;
    remoteSnapshot=cloneData(db);

    openWorkspace();
  }catch(error){
    console.error(error);

    try{
      await window.NovaSupabase.signOut();
    }catch(_){}

    returnLanding();
  }
})();
 
