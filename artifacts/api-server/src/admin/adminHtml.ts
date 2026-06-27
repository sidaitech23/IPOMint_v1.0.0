export const ADMIN_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>IPO Mint — Admin</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f4f6f8;color:#111;min-height:100vh;display:flex}
#pin-screen{position:fixed;inset:0;background:#fff;display:flex;align-items:center;justify-content:center;z-index:9999;flex-direction:column;gap:16px}
#pin-screen h1{font-size:24px;color:#16a34a;font-weight:700}
#pin-screen input{border:1px solid #d1d5db;border-radius:8px;padding:10px 16px;font-size:16px;width:260px}
#pin-screen button{background:#16a34a;color:#fff;border:none;border-radius:8px;padding:10px 32px;font-size:15px;cursor:pointer;width:260px}
#pin-screen .err{color:#dc2626;font-size:13px;min-height:18px}
aside{width:220px;background:#fff;border-right:1px solid #e5e7eb;min-height:100vh;display:flex;flex-direction:column;padding:24px 0}
aside .logo{padding:0 20px 24px;border-bottom:1px solid #e5e7eb;margin-bottom:16px}
aside .logo h2{font-size:17px;font-weight:700;color:#16a34a}
aside .logo p{font-size:12px;color:#6b7280;margin-top:2px}
nav a{display:flex;align-items:center;gap:10px;padding:11px 20px;font-size:14px;color:#374151;text-decoration:none;cursor:pointer;border-left:3px solid transparent;transition:all .15s}
nav a:hover{background:#f0fdf4;color:#16a34a}
nav a.active{background:#f0fdf4;color:#16a34a;border-left-color:#16a34a;font-weight:600}
nav a .ic{font-size:16px;width:20px;text-align:center}
main{flex:1;overflow-y:auto;padding:28px 32px;max-width:1200px}
h1.pg{font-size:22px;font-weight:700;margin-bottom:20px;color:#111}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-bottom:28px}
.card{background:#fff;border-radius:12px;padding:18px;border:1px solid #e5e7eb}
.card .lbl{font-size:12px;color:#6b7280;margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px}
.card .val{font-size:26px;font-weight:700;color:#111}
.card .val.green{color:#16a34a}
.charts{display:grid;grid-template-columns:2fr 1fr;gap:20px;margin-bottom:28px}
.chart-box{background:#fff;border-radius:12px;padding:20px;border:1px solid #e5e7eb}
.chart-box h3{font-size:14px;font-weight:600;margin-bottom:14px;color:#374151}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:10px 12px;background:#f9fafb;border-bottom:1px solid #e5e7eb;font-weight:600;color:#374151;position:sticky;top:0}
td{padding:10px 12px;border-bottom:1px solid #f3f4f6;vertical-align:middle}
tr:hover td{background:#fafafa}
.tbl-wrap{background:#fff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;overflow-x:auto}
.tbl-top{display:flex;gap:10px;align-items:center;padding:14px 16px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap}
.tbl-top input,.tbl-top select{border:1px solid #d1d5db;border-radius:8px;padding:7px 12px;font-size:13px;color:#111;background:#fff}
.tbl-top input{flex:1;min-width:160px}
.pager{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:1px solid #e5e7eb;font-size:13px;color:#6b7280}
.pager button{border:1px solid #d1d5db;border-radius:6px;padding:5px 14px;cursor:pointer;background:#fff;font-size:13px}
.pager button:disabled{opacity:.4;cursor:default}
.badge{display:inline-block;padding:2px 9px;border-radius:20px;font-size:11px;font-weight:600}
.badge.phone{background:#dcfce7;color:#15803d}
.badge.google{background:#dbeafe;color:#1d4ed8}
.badge.admin{background:#fef9c3;color:#854d0e}
.badge.user{background:#f3f4f6;color:#374151}
.badge.active{background:#dcfce7;color:#15803d}
.badge.blocked{background:#fee2e2;color:#dc2626}
.badge.upcoming{background:#dbeafe;color:#1d4ed8}
.badge.live{background:#dcfce7;color:#15803d}
.badge.closed{background:#f3f4f6;color:#374151}
.badge.listed{background:#fef9c3;color:#854d0e}
.avatar{width:32px;height:32px;border-radius:16px;background:#16a34a;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex-shrink:0}
.row-actions{display:flex;gap:6px}
.btn-sm{border:1px solid #d1d5db;border-radius:6px;padding:4px 10px;font-size:12px;cursor:pointer;background:#fff}
.btn-sm.danger{border-color:#fca5a5;color:#dc2626}
.btn-sm.primary{border-color:#86efac;color:#15803d}
.modal-bg{display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:1000;align-items:center;justify-content:center}
.modal-bg.open{display:flex}
.modal{background:#fff;border-radius:16px;width:min(700px,95vw);max-height:90vh;overflow-y:auto;padding:28px}
.modal h2{font-size:18px;font-weight:700;margin-bottom:18px}
.modal-close{float:right;background:none;border:none;font-size:22px;cursor:pointer;color:#6b7280;margin-top:-4px}
.timeline-item{display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #f3f4f6}
.timeline-icon{font-size:20px;width:28px;text-align:center;flex-shrink:0}
.timeline-meta{font-size:12px;color:#6b7280;margin-top:2px}
.sec-title{font-size:13px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;margin:16px 0 8px}
.top-act-tbl td:first-child{font-weight:600}
.hidden{display:none}
@media(max-width:640px){aside{width:56px} aside .logo p,aside .logo h2,nav a span{display:none} main{padding:16px} .charts{grid-template-columns:1fr}}
</style>
</head>
<body>

<div id="pin-screen">
  <h1>🌿 IPO Mint Admin</h1>
  <input id="pin-input" type="password" placeholder="Enter admin PIN" autocomplete="off"/>
  <div class="err" id="pin-err"></div>
  <button onclick="checkPin()">Unlock</button>
</div>

<aside>
  <div class="logo"><h2>IPO Mint</h2><p>Admin Panel</p></div>
  <nav>
    <a class="active" onclick="showTab('stats')" id="tab-stats"><span class="ic">📊</span><span>Dashboard</span></a>
    <a onclick="showTab('users')" id="tab-users"><span class="ic">👥</span><span>Users</span></a>
    <a onclick="showTab('activity')" id="tab-activity"><span class="ic">📋</span><span>Activity</span></a>
    <a onclick="showTab('ipos')" id="tab-ipos"><span class="ic">📈</span><span>IPO Data</span></a>
  </nav>
</aside>

<main>

<!-- STATS TAB -->
<div id="pane-stats">
  <h1 class="pg">Dashboard</h1>
  <div class="cards" id="stat-cards">
    <div class="card"><div class="lbl">Total Users</div><div class="val green" id="sc-total">—</div></div>
    <div class="card"><div class="lbl">Users Today</div><div class="val" id="sc-today">—</div></div>
    <div class="card"><div class="lbl">Active Today</div><div class="val" id="sc-active">—</div></div>
    <div class="card"><div class="lbl">Total Logins</div><div class="val" id="sc-logins">—</div></div>
    <div class="card"><div class="lbl">Logins Today</div><div class="val" id="sc-loginstoday">—</div></div>
  </div>
  <div class="charts">
    <div class="chart-box"><h3>Daily Signups (last 30 days)</h3><canvas id="chart-bar" height="180"></canvas></div>
    <div class="chart-box"><h3>Phone vs Google</h3><canvas id="chart-pie" height="180"></canvas></div>
  </div>
  <div class="tbl-wrap" style="max-width:480px">
    <table><thead><tr><th>Action</th><th>Count</th></tr></thead>
    <tbody id="top-act-body"></tbody></table>
  </div>
</div>

<!-- USERS TAB -->
<div id="pane-users" class="hidden">
  <h1 class="pg">Users</h1>
  <div class="tbl-wrap">
    <div class="tbl-top">
      <input id="usr-search" placeholder="Search phone or email…" oninput="debounce(loadUsers,400)()"/>
      <select id="usr-provider" onchange="loadUsers()"><option value="">All Providers</option><option value="phone">📱 OTP</option><option value="google">🔍 Google</option></select>
      <select id="usr-blocked" onchange="loadUsers()"><option value="">All Status</option><option value="false">Active</option><option value="true">Blocked</option></select>
    </div>
    <table><thead><tr><th>User</th><th>Phone</th><th>Email</th><th>Provider</th><th>Role</th><th>Status</th><th>Joined</th><th>Last Seen</th><th>Actions</th></tr></thead>
    <tbody id="users-body"></tbody></table>
    <div class="pager">
      <button onclick="usrPage--; loadUsers()" id="usr-prev" disabled>← Prev</button>
      <span id="usr-page-info">—</span>
      <button onclick="usrPage++; loadUsers()" id="usr-next" disabled>Next →</button>
    </div>
  </div>
</div>

<!-- ACTIVITY TAB -->
<div id="pane-activity" class="hidden">
  <h1 class="pg">Activity Log</h1>
  <div class="tbl-wrap">
    <div class="tbl-top">
      <select id="act-action" onchange="loadActivity()"><option value="">All Actions</option>
        <option value="login">login</option><option value="logout">logout</option>
        <option value="view_ipo">view_ipo</option><option value="add_watchlist">add_watchlist</option>
        <option value="remove_watchlist">remove_watchlist</option><option value="apply_filter">apply_filter</option>
        <option value="search">search</option><option value="open_news">open_news</option>
        <option value="check_allotment">check_allotment</option><option value="view_buyback">view_buyback</option>
      </select>
      <input id="act-from" type="date" onchange="loadActivity()"/>
      <input id="act-to" type="date" onchange="loadActivity()"/>
    </div>
    <table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Details</th></tr></thead>
    <tbody id="activity-body"></tbody></table>
    <div class="pager">
      <button onclick="actPage--; loadActivity()" id="act-prev" disabled>← Prev</button>
      <span id="act-page-info">—</span>
      <button onclick="actPage++; loadActivity()" id="act-next" disabled>Next →</button>
    </div>
  </div>
</div>

<!-- IPO DATA TAB -->
<div id="pane-ipos" class="hidden">
  <h1 class="pg">IPO Data</h1>
  <div style="margin-bottom:14px;display:flex;gap:12px;font-size:14px;color:#6b7280" id="ipo-counts"></div>
  <div class="tbl-wrap">
    <table><thead><tr><th>Name</th><th>Type</th><th>Status</th><th>Open</th><th>Close</th><th>GMP</th><th>Source</th></tr></thead>
    <tbody id="ipos-body"></tbody></table>
  </div>
</div>

<!-- USER MODAL -->
<div class="modal-bg" id="user-modal">
  <div class="modal">
    <button class="modal-close" onclick="closeModal()">✕</button>
    <h2 id="modal-name">User Detail</h2>
    <div id="modal-body"></div>
  </div>
</div>

<script>
const BASE = '';
let token = '';
let barChart, pieChart;
let usrPage = 1, actPage = 1;
let debTimers = {};

function debounce(fn, ms) {
  return function() {
    clearTimeout(debTimers[fn]);
    debTimers[fn] = setTimeout(() => fn(), ms);
  };
}

// PIN / token logic
function getToken() {
  const params = new URLSearchParams(location.search);
  return params.get('token') || localStorage.getItem('admin_token') || '';
}

function checkPin() {
  const pin = document.getElementById('pin-input').value;
  const stored = localStorage.getItem('admin_pin_ok');
  if (stored === 'yes' || pin) {
    // Validate against server by trying to fetch stats
    token = getToken();
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    fetch(BASE + '/api/admin/stats', { headers })
      .then(r => {
        if (r.status === 403 || r.status === 401) {
          document.getElementById('pin-err').textContent = 'Access denied. Make sure you are logged in as admin.';
        } else {
          localStorage.setItem('admin_pin_ok', 'yes');
          document.getElementById('pin-screen').style.display = 'none';
          init();
        }
      })
      .catch(() => { document.getElementById('pin-err').textContent = 'Connection error.'; });
  }
}

function apiGet(path) {
  token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  return fetch(BASE + path, { headers }).then(r => r.json());
}

function apiPatch(path, body) {
  token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  return fetch(BASE + path, { method: 'PATCH', headers, body: JSON.stringify(body) }).then(r => r.json());
}

function showTab(tab) {
  ['stats','users','activity','ipos'].forEach(t => {
    document.getElementById('pane-' + t).classList.toggle('hidden', t !== tab);
    document.getElementById('tab-' + t).classList.toggle('active', t === tab);
  });
  if (tab === 'stats') loadStats();
  if (tab === 'users') { usrPage = 1; loadUsers(); }
  if (tab === 'activity') { actPage = 1; loadActivity(); }
  if (tab === 'ipos') loadIpos();
}

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
}
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}

const ACTION_ICONS = { login:'🔐', logout:'🚪', view_ipo:'📊', add_watchlist:'⭐', remove_watchlist:'💔', apply_filter:'🎯', search:'🔍', open_news:'📰', check_allotment:'📄', view_buyback:'💰' };

function initials(name) {
  return (name || '?').split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
}

function loadStats() {
  apiGet('/api/admin/stats').then(d => {
    document.getElementById('sc-total').textContent = d.totalUsers ?? '—';
    document.getElementById('sc-today').textContent = d.usersToday ?? '—';
    document.getElementById('sc-active').textContent = d.activeToday ?? '—';
    document.getElementById('sc-logins').textContent = d.totalLogins ?? '—';
    document.getElementById('sc-loginstoday').textContent = d.loginsToday ?? '—';

    const labels = (d.dailySignups || []).map(r => r.date);
    const data = (d.dailySignups || []).map(r => r.count);
    if (barChart) barChart.destroy();
    barChart = new Chart(document.getElementById('chart-bar'), {
      type: 'bar',
      data: { labels, datasets: [{ label: 'Signups', data, backgroundColor: '#16a34a88', borderColor: '#16a34a', borderWidth: 1 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
    });

    if (pieChart) pieChart.destroy();
    pieChart = new Chart(document.getElementById('chart-pie'), {
      type: 'pie',
      data: { labels: ['Phone OTP', 'Google'], datasets: [{ data: [d.phoneUsers, d.googleUsers], backgroundColor: ['#16a34a', '#3b82f6'] }] },
      options: { plugins: { legend: { position: 'bottom' } } }
    });

    const tbody = document.getElementById('top-act-body');
    tbody.innerHTML = (d.topActions || []).map(r =>
      '<tr class="top-act-tbl"><td>' + (ACTION_ICONS[r.action] || '▪') + ' ' + r.action + '</td><td>' + r.count + '</td></tr>'
    ).join('');
  });
}

function loadUsers() {
  const search = document.getElementById('usr-search').value;
  const provider = document.getElementById('usr-provider').value;
  const blocked = document.getElementById('usr-blocked').value;
  let url = '/api/admin/users?page=' + usrPage + '&limit=20';
  if (search) url += '&search=' + encodeURIComponent(search);
  if (provider) url += '&provider=' + provider;
  if (blocked) url += '&blocked=' + blocked;

  apiGet(url).then(d => {
    document.getElementById('usr-page-info').textContent = 'Page ' + d.page + ' of ' + d.totalPages + ' (' + d.total + ' users)';
    document.getElementById('usr-prev').disabled = d.page <= 1;
    document.getElementById('usr-next').disabled = d.page >= d.totalPages;

    const tbody = document.getElementById('users-body');
    tbody.innerHTML = (d.users || []).map(u => {
      const isBlocked = u.isBlocked === 'true';
      return '<tr>' +
        '<td><div style="display:flex;align-items:center;gap:8px"><div class="avatar">' + initials(u.name) + '</div>' + (u.name || '—') + '</div></td>' +
        '<td>' + (u.phone || '—') + '</td>' +
        '<td>' + (u.email || '—') + '</td>' +
        '<td><span class="badge ' + u.authProvider + '">' + (u.authProvider === 'phone' ? '📱 OTP' : '🔍 Google') + '</span></td>' +
        '<td><span class="badge ' + u.role + '">' + u.role + '</span></td>' +
        '<td><span class="badge ' + (isBlocked ? 'blocked' : 'active') + '">' + (isBlocked ? '🔴 Blocked' : '🟢 Active') + '</span></td>' +
        '<td>' + fmtDate(u.createdAt) + '</td>' +
        '<td>' + fmt(u.lastSeenAt) + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="btn-sm" onclick="openUser(\\'' + u.id + '\\')">View</button>' +
          '<button class="btn-sm ' + (isBlocked ? 'primary' : 'danger') + '" onclick="toggleBlock(\\'' + u.id + '\\', ' + !isBlocked + ')">' + (isBlocked ? 'Unblock' : 'Block') + '</button>' +
          '<button class="btn-sm" onclick="toggleAdmin(\\'' + u.id + '\\', \\'' + u.role + '\\')">' + (u.role === 'admin' ? 'Remove Admin' : 'Make Admin') + '</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');
  });
}

function toggleBlock(id, block) {
  apiPatch('/api/admin/users/' + id, { isBlocked: block }).then(() => loadUsers());
}
function toggleAdmin(id, currentRole) {
  apiPatch('/api/admin/users/' + id, { role: currentRole === 'admin' ? 'user' : 'admin' }).then(() => loadUsers());
}

function openUser(id) {
  apiGet('/api/admin/users/' + id).then(d => {
    document.getElementById('modal-name').textContent = (d.user.name || 'Unknown') + ' — Detail';
    const wl = (d.watchlist || []).map(i => '<span class="badge upcoming" style="margin:2px">' + i.name + '</span>').join(' ') || '—';
    const acts = (d.activities || []).map(a =>
      '<div class="timeline-item"><div class="timeline-icon">' + (ACTION_ICONS[a.action] || '▪') + '</div>' +
      '<div><div>' + a.action + '</div><div class="timeline-meta">' + fmt(a.createdAt) + ' · ' + (a.meta || '{}') + '</div></div></div>'
    ).join('');
    document.getElementById('modal-body').innerHTML =
      '<div class="sec-title">Profile</div>' +
      '<p style="font-size:13px;color:#374151"><b>Phone:</b> ' + (d.user.phone || '—') + ' | <b>Email:</b> ' + (d.user.email || '—') + ' | <b>Provider:</b> ' + d.user.authProvider + ' | <b>Role:</b> ' + d.user.role + '</p>' +
      '<div class="sec-title" style="margin-top:16px">Watchlist</div>' + wl +
      '<div class="sec-title" style="margin-top:16px">Last 50 Activities</div>' + (acts || '<p style="color:#9ca3af;font-size:13px">No activities yet.</p>');
    document.getElementById('user-modal').classList.add('open');
  });
}

function closeModal() {
  document.getElementById('user-modal').classList.remove('open');
}

function loadActivity() {
  const action = document.getElementById('act-action').value;
  const from = document.getElementById('act-from').value;
  const to = document.getElementById('act-to').value;
  let url = '/api/admin/activity?page=' + actPage + '&limit=20';
  if (action) url += '&action=' + action;
  if (from) url += '&dateFrom=' + from;
  if (to) url += '&dateTo=' + to;

  apiGet(url).then(d => {
    document.getElementById('act-page-info').textContent = 'Page ' + d.page + ' of ' + d.totalPages + ' (' + d.total + ' records)';
    document.getElementById('act-prev').disabled = d.page <= 1;
    document.getElementById('act-next').disabled = d.page >= d.totalPages;

    const tbody = document.getElementById('activity-body');
    tbody.innerHTML = (d.activities || []).map(a => {
      let meta = '—';
      try { const m = JSON.parse(a.meta || '{}'); meta = Object.entries(m).map(([k,v]) => k + ': ' + v).join(', ') || '—'; } catch {}
      return '<tr>' +
        '<td style="white-space:nowrap">' + fmt(a.createdAt) + '</td>' +
        '<td>' + (a.userName || a.userId?.slice(0,8) || '—') + '<br/><span style="color:#9ca3af;font-size:11px">' + (a.userPhone || '') + '</span></td>' +
        '<td>' + (ACTION_ICONS[a.action] || '▪') + ' ' + a.action + '</td>' +
        '<td style="color:#6b7280;font-size:12px">' + meta + '</td>' +
      '</tr>';
    }).join('');
  });
}

function loadIpos() {
  apiGet('/api/ipos?limit=500').then(d => {
    const ipos = d.ipos || d || [];
    const mb = ipos.filter(i => i.category === 'mainboard' || i.type === 'Mainboard').length;
    const sme = ipos.filter(i => i.category === 'sme' || i.type === 'SME').length;
    document.getElementById('ipo-counts').innerHTML =
      '<span><b>' + mb + '</b> Mainboard</span><span>·</span><span><b>' + sme + '</b> SME</span><span>·</span><span><b>' + ipos.length + '</b> Total</span>';

    document.getElementById('ipos-body').innerHTML = ipos.map(i =>
      '<tr>' +
      '<td><b>' + i.name + '</b></td>' +
      '<td>' + (i.category || i.type || '—') + '</td>' +
      '<td><span class="badge ' + (i.status || 'upcoming') + '">' + (i.status || '—') + '</span></td>' +
      '<td>' + (i.openDate || '—') + '</td>' +
      '<td>' + (i.closeDate || '—') + '</td>' +
      '<td>' + (i.gmp ? '₹' + i.gmp : '—') + '</td>' +
      '<td>' + (i.source || '—') + '</td>' +
    '</tr>'
    ).join('');
  });
}

function init() {
  token = getToken();
  showTab('stats');
}

// Auto-unlock if token in URL
window.addEventListener('DOMContentLoaded', () => {
  const t = getToken();
  if (t) {
    token = t;
    localStorage.setItem('admin_token', t);
    checkPin();
  } else if (localStorage.getItem('admin_pin_ok') === 'yes') {
    checkPin();
  }
  document.getElementById('pin-input').addEventListener('keydown', e => { if (e.key === 'Enter') checkPin(); });
});
</script>
</body>
</html>`;
