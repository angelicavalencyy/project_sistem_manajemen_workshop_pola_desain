const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildTaskEvent } = require('../../src/shared/events/buildTaskEvent');
const { createTaskObserver } = require('../../src/shared/events/createTaskObserver');

const lookups = {
  getAssigneeIds: async () => [2, 3],
  getUserName: async () => 'Budi',
  getColumnName: async (id) => ({ 1: 'To Do', 2: 'Done' })[id] ?? null,
};
const task = { id: 10, title: 'Revisi Laporan', boardId: 5, columnId: 2 };

test('created menjadi TASK_CREATED dengan assignee dan aktor', async () => {
  const event = await buildTaskEvent({ action: 'created', task, actorUserId: 1 }, lookups);
  assert.equal(event.type, 'TASK_CREATED');
  assert.deepEqual(event.task.assigneeIds, [2, 3]);
  assert.deepEqual(event.actor, { id: 1, name: 'Budi' });
  assert.equal(event.changes, undefined);
});

test('moved menjadi TASK_STATUS_CHANGED dengan kolom asal dan tujuan', async () => {
  const event = await buildTaskEvent({ action: 'moved', task, actorUserId: 1, fromColumnId: 1 }, lookups);
  assert.equal(event.type, 'TASK_STATUS_CHANGED');
  assert.deepEqual(event.changes, { toColumnId: 2, fromColumnId: 1, to: 'Done', from: 'To Do' });
});

test('action tidak dikenal menghasilkan null', async () => {
  assert.equal(await buildTaskEvent({ action: 'archived', task, actorUserId: 1 }, lookups), null);
});

test('observer menangkap error dan tidak melempar ke TaskManager', async () => {
  const failing = { ...lookups, getAssigneeIds: async () => { throw new Error('db mati'); } };
  const original = console.error;
  console.error = () => {};
  try {
    const observer = createTaskObserver({ label: 'test', onEvent: () => assert.fail('tidak boleh dipanggil'), lookups: failing });
    await observer.update({ action: 'created', task, actorUserId: 1 });
  } finally {
    console.error = original;
  }
});

test('observer meneruskan event ke onEvent', async () => {
  let received = null;
  const observer = createTaskObserver({ label: 'test', onEvent: (e) => { received = e; }, lookups });
  await observer.update({ action: 'deleted', task, actorUserId: 1 });
  assert.equal(received.type, 'TASK_DELETED');
});
