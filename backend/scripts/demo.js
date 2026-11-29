// Demo otomatis: menjalankan alur utama lewat HTTP dan menampilkan hasil per modul.
// Jalankan dari folder backend: npm run demo
// Data uji dibuat di database, lalu dihapus lagi di akhir, termasuk jika ada langkah yang gagal.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const app = require('../src/app');
const db = require('../src/models');

const PORT = Number(process.env.DEMO_PORT) || 3062;
const API = `http://localhost:${PORT}/api`;
const JSON_HEADERS = { 'content-type': 'application/json' };
const TAG = `demo-${Date.now()}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Log dari service diberi label modul yang sesuai, supaya setiap baris jelas asalnya.
const originalLog = console.log;
let currentModule = 'Demo';
const SERVICE_TAGS = [
  [/^\[notifications\]|^\[(IN_APP|EMAIL|PUSH)\]/, 'Notifications'],
  [/^\[activity\]/, 'Activity Log'],
  [/^\[sorting\]/, 'Sorting'],
];
console.log = (...args) => {
  const text = args.map(String).join(' ');
  const hit = SERVICE_TAGS.find(([pattern]) => pattern.test(text));
  originalLog(`[${hit ? hit[1] : currentModule}] ${text}`);
};

const results = [];
const ctx = { users: [], team: null, board: null };
const ids = {};

function say(modul, text) {
  originalLog(`[${modul}] ${text}`);
}

function check(modul, label, ok, detail = '') {
  results.push({ modul, label, ok });
  say(modul, `${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` (${detail})` : ''}`);
}

async function step(modul, title, fn) {
  currentModule = modul;
  say(modul, `== ${title}`);
  try {
    await fn();
  } finally {
    // Beri waktu observer selesai mencatat sebelum label modul berganti.
    await sleep(600);
    currentModule = 'Demo';
  }
}

async function call(method, route, body) {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: body ? JSON_HEADERS : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data };
}

const listOf = (data) => (Array.isArray(data) ? data : data.items ?? data.data ?? data.rows ?? data.tasks ?? []);

async function setup() {
  const users = [];
  for (const [i, name] of ['Ani', 'Budi', 'Citra'].entries()) {
    users.push(await db.User.create({ fullName: name, email: `${TAG}-${i + 1}@test.local`, passwordHash: 'demo' }));
  }
  ctx.users = users.map((u) => u.id);
  const [ani, budi, citra] = users;
  const team = await db.Team.create({ teamName: `${TAG}-tim`, ownerId: ani.id });
  const board = await db.Board.create({ teamId: team.id, ownerId: ani.id, boardName: `${TAG}-board` });
  const todo = await db.BoardColumn.create({ boardId: board.id, name: 'To Do', position: 1 });
  const done = await db.BoardColumn.create({ boardId: board.id, name: 'Done', position: 2 });
  ctx.team = team.id;
  ctx.board = board.id;
  Object.assign(ids, { ani: ani.id, budi: budi.id, citra: citra.id, todo: todo.id, done: done.id, board: board.id });
  say('Setup', `user Ani=${ani.id}, Budi=${budi.id}, Citra=${citra.id}; board=${board.id}; kolom To Do=${todo.id}, Done=${done.id}`);
}

async function main() {
  const server = await new Promise((resolve) => {
    const s = app.listen(PORT, () => resolve(s));
  });
  say('Demo', `server uji berjalan di port ${PORT}`);

  let taskId = null;
  let extraTasks = {};

  try {
    await setup();

    await step('Tasks', 'Buat tugas "Revisi Laporan" dengan assignee Budi dan Citra', async () => {
      const r = await call('POST', '/tasks', {
        boardId: ids.board, columnId: ids.todo, title: 'Revisi Laporan', priority: 'medium',
        deadline: '2026-12-10', createdBy: ids.ani, assigneeIds: [ids.budi, ids.citra],
      });
      check('Tasks', 'POST /api/tasks mengembalikan 201', r.status === 201, `status ${r.status}`);
      taskId = r.data.id;
    });

    await step('Notifications', 'Cek notifikasi per penerima', async () => {
      const budi = listOf((await call('GET', `/notifications?userId=${ids.budi}`)).data);
      const citra = listOf((await call('GET', `/notifications?userId=${ids.citra}`)).data);
      const ani = listOf((await call('GET', `/notifications?userId=${ids.ani}`)).data);
      check('Notifications', 'Budi menerima "Tugas baru"', budi.some((n) => n.title === 'Tugas baru' && n.taskId === taskId));
      check('Notifications', 'Citra menerima "Tugas baru"', citra.some((n) => n.title === 'Tugas baru' && n.taskId === taskId));
      check('Notifications', 'Ani sebagai pembuat tidak menerima notifikasi', !ani.some((n) => n.taskId === taskId));
    });

    await step('Tasks', 'Pindahkan tugas ke kolom Done', async () => {
      const r = await call('PATCH', `/tasks/${taskId}/move`, { toColumnId: ids.done, actorUserId: ids.ani });
      check('Tasks', 'PATCH /api/tasks/:id/move mengembalikan 200', r.status === 200, `status ${r.status}`);
    });

    await step('Activity Log', 'Riwayat aktivitas tugas', async () => {
      const r = await call('GET', `/activity-log?taskId=${taskId}`);
      const rows = listOf(r.data);
      rows.forEach((row) => say('Activity Log', `${row.action}: ${row.description}`));
      const actions = rows.map((row) => row.action);
      check('Activity Log', 'Mencatat "created" dan "moved"', actions.includes('created') && actions.includes('moved'), `actions: ${actions.join(', ')}`);
    });

    await step('Notifications', 'Tandai satu notifikasi Budi sudah dibaca', async () => {
      const first = listOf((await call('GET', `/notifications?userId=${ids.budi}`)).data)[0];
      if (!first) {
        check('Notifications', 'PATCH read: ada notifikasi untuk ditandai', false);
        return;
      }
      const r = await call('PATCH', `/notifications/${first.id}/read`);
      check('Notifications', 'PATCH /api/notifications/:id/read mengubah isRead ke true', r.status === 200 && r.data.isRead === true);
    });

    await step('Tasks', 'Ubah prioritas menjadi high lewat PUT', async () => {
      const r = await call('PUT', `/tasks/${taskId}`, { priority: 'high', actorUserId: ids.ani });
      check('Tasks', 'PUT /api/tasks/:id mengubah prioritas', r.status === 200 && r.data.priority === 'high', `status ${r.status}`);
    });

    await step('Tasks', 'Tambah dua tugas untuk demo pengurutan', async () => {
      const x = await call('POST', '/tasks', {
        boardId: ids.board, columnId: ids.todo, title: 'Rapikan Lampiran', priority: 'low',
        deadline: '2026-12-01', createdBy: ids.ani, assigneeIds: [ids.ani],
      });
      const y = await call('POST', '/tasks', {
        boardId: ids.board, columnId: ids.todo, title: 'Susun Presentasi', priority: 'high',
        deadline: '2026-12-20', createdBy: ids.ani, assigneeIds: [ids.budi],
      });
      check('Tasks', 'Dua tugas tambahan dibuat', x.status === 201 && y.status === 201);
      extraTasks = { x: x.data.id, y: y.data.id };
    });

    await step('Sorting', 'Urutan deadline dan priority pada board yang sama', async () => {
      const byDeadline = await call('GET', `/sorting?boardId=${ids.board}&sortBy=deadline`);
      const byPriority = await call('GET', `/sorting?boardId=${ids.board}&sortBy=priority`);
      const byAssignee = await call('GET', `/sorting?boardId=${ids.board}&sortBy=assignee`);
      // Sorting bekerja per kolom Kanban, jadi pemeriksaan dibatasi ke kolom To Do.
      const dTodo = listOf(byDeadline.data).filter((t) => t.columnId === ids.todo).map((t) => t.title);
      const pTodo = listOf(byPriority.data).filter((t) => t.columnId === ids.todo).map((t) => t.title);
      say('Sorting', `kolom To Do, deadline : ${dTodo.join(' > ')}`);
      say('Sorting', `kolom To Do, priority : ${pTodo.join(' > ')}`);
      check('Sorting', 'sortBy=deadline mengembalikan 200', byDeadline.status === 200, `status ${byDeadline.status}`);
      check('Sorting', 'sortBy=assignee mengembalikan 200', byAssignee.status === 200, `status ${byAssignee.status}`);
      check('Sorting', 'deadline di To Do: "Rapikan Lampiran" paling depan (tenggat 1 Des)', dTodo[0] === 'Rapikan Lampiran');
      check('Sorting', 'priority di To Do: "Susun Presentasi" paling depan (prioritas high)', pTodo[0] === 'Susun Presentasi');
      const bad = await call('GET', `/sorting?boardId=${ids.board}&sortBy=xyz`);
      check('Sorting', 'sortBy tidak dikenal mengembalikan 400', bad.status === 400, `status ${bad.status}`);
    });

    await step('Reports', 'Ekspor CSV, JSON, dan PDF', async () => {
      const csv = await call('GET', `/reports/export?format=csv&requestedBy=${ids.ani}`);
      const csvText = csv.data.toString();
      check('Reports', 'CSV: status 200 dan memuat kolom "Judul Tugas"', csv.status === 200 && csvText.includes('Judul Tugas'), `status ${csv.status}`);
      say('Reports', `CSV baris pertama: ${csvText.split('\n')[0].slice(0, 100)}`);

      const json = await call('GET', `/reports/export?format=json&requestedBy=${ids.ani}`);
      check('Reports', 'JSON: status 200 dan berisi totalTasks', json.status === 200 && typeof json.data.totalTasks === 'number', `totalTasks ${json.data.totalTasks}`);

      const pdf = await call('GET', `/reports/export?format=pdf&requestedBy=${ids.ani}`);
      check('Reports', 'PDF: status 200 dan diawali %PDF', pdf.status === 200 && pdf.data.slice(0, 4).toString() === '%PDF', `status ${pdf.status}`);

      const xml = await call('GET', `/reports/export?format=xml&requestedBy=${ids.ani}`);
      check('Reports', 'Format xml ditolak dengan 400', xml.status === 400, `status ${xml.status}`);

      const history = await call('GET', '/reports/history');
      check('Reports', 'Riwayat ekspor memuat minimal 3 entri', listOf(history.data).length >= 3, `entri ${listOf(history.data).length}`);
    });

    await step('Tasks', 'Hapus tugas "Revisi Laporan" (soft delete)', async () => {
      const r = await call('DELETE', `/tasks/${taskId}`, { actorUserId: ids.ani });
      check('Tasks', 'DELETE /api/tasks/:id mengembalikan deleted: true', r.status === 200 && r.data.deleted === true, `status ${r.status}`);
    });

    await step('Notifications', 'Cek notifikasi penghapusan untuk Citra', async () => {
      const citra = listOf((await call('GET', `/notifications?userId=${ids.citra}`)).data);
      check('Notifications', 'Citra menerima "Tugas dihapus"', citra.some((n) => n.title === 'Tugas dihapus' && n.taskId === taskId));
    });

    await step('Activity Log', 'Riwayat setelah penghapusan', async () => {
      const rows = listOf((await call('GET', `/activity-log?taskId=${taskId}`)).data);
      check('Activity Log', 'Mencatat "deleted"', rows.some((row) => row.action === 'deleted'));
    });

    const failed = results.filter((r) => !r.ok).length;
    originalLog('');
    say('Demo', 'Ringkasan per modul');
    for (const modul of [...new Set(results.map((r) => r.modul))]) {
      const rs = results.filter((r) => r.modul === modul);
      say(modul, `${rs.filter((r) => r.ok).length}/${rs.length} lulus`);
    }
    say('Demo', failed === 0 ? 'SEMUA LULUS' : `${failed} pemeriksaan gagal`);
    process.exitCode = failed === 0 ? 0 : 1;
  } catch (err) {
    say('Demo', `ERROR: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await cleanup();
    server.close();
    await db.sequelize.close();
  }
}

async function cleanup() {
  if (!ctx.users.length) return;
  currentModule = 'Setup';
  const t = await db.sequelize.transaction();
  const q = (sql, replacements) => db.sequelize.query(sql, { replacements, transaction: t });
  try {
    const [uRows] = await q('SELECT id FROM users WHERE email LIKE :p', { p: `${TAG}-%@test.local` });
    const users = uRows.map((r) => r.id).concat([-1]);
    const [tRows] = await q('SELECT id FROM teams WHERE owner_id IN (:u) OR id IN (SELECT team_id FROM team_members WHERE user_id IN (:u))', { u: users });
    const teams = tRows.map((r) => r.id).concat([-1]);
    const [bRows] = await q('SELECT id FROM boards WHERE owner_id IN (:u) OR team_id IN (:t)', { u: users, t: teams });
    const boards = bRows.map((r) => r.id).concat([-1]);
    const [kRows] = await q('SELECT id FROM tasks WHERE board_id IN (:b) OR created_by IN (:u)', { b: boards, u: users });
    const tasks = kRows.map((r) => r.id).concat([-1]);

    const steps = [
      ['notifications', 'DELETE FROM notifications WHERE recipient_user_id IN (:u) OR task_id IN (:k)', { u: users, k: tasks }],
      ['activity_logs', 'DELETE FROM activity_logs WHERE actor_user_id IN (:u) OR task_id IN (:k) OR board_id IN (:b)', { u: users, k: tasks, b: boards }],
      ['export_history', 'DELETE FROM export_history WHERE requested_by IN (:u)', { u: users }],
      ['notification_preferences', 'DELETE FROM notification_preferences WHERE user_id IN (:u)', { u: users }],
      ['task_assignees', 'DELETE FROM task_assignees WHERE task_id IN (:k) OR user_id IN (:u)', { k: tasks, u: users }],
      ['tasks', 'DELETE FROM tasks WHERE id IN (:k)', { k: tasks }],
      ['board_columns', 'DELETE FROM board_columns WHERE board_id IN (:b)', { b: boards }],
      ['boards', 'DELETE FROM boards WHERE id IN (:b)', { b: boards }],
      ['team_members', 'DELETE FROM team_members WHERE team_id IN (:t) OR user_id IN (:u)', { t: teams, u: users }],
      ['teams', 'DELETE FROM teams WHERE id IN (:t)', { t: teams }],
      ['users', 'DELETE FROM users WHERE id IN (:u)', { u: users }],
    ];
    for (const [, sql, replacements] of steps) await q(sql, replacements);

    const [left] = await q('SELECT count(*)::int AS n FROM users WHERE email LIKE :p', { p: `${TAG}-%@test.local` });
    if (left[0].n === 0) {
      await t.commit();
      say('Setup', 'data uji dihapus, sisa 0 user');
    } else {
      await t.rollback();
      say('Setup', `GAGAL membersihkan data uji, ${left[0].n} user masih ada (rollback)`);
    }
  } catch (err) {
    await t.rollback();
    say('Setup', `GAGAL membersihkan data uji: ${err.message} (rollback)`);
  }
}

main();
