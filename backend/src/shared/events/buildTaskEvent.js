// Menerjemahkan payload TaskManager ({ action, task, actorUserId, fromColumnId })
// menjadi event kanonik yang dipakai NotificationService dan ActivityLogService.
const ACTION_TO_EVENT = Object.freeze({
  created: 'TASK_CREATED',
  updated: 'TASK_UPDATED',
  moved: 'TASK_STATUS_CHANGED',
  deleted: 'TASK_DELETED',
});

/**
 * @param {{action: string, task: object, actorUserId: number, fromColumnId?: number}} taskData
 * @param {{getAssigneeIds: Function, getUserName: Function, getColumnName: Function}} lookups
 * @returns {Promise<object|null>} event kanonik, atau null jika action tidak dikenal
 */
async function buildTaskEvent(taskData, lookups) {
  const type = ACTION_TO_EVENT[taskData.action];
  if (!type) return null;

  const { task, actorUserId, fromColumnId } = taskData;
  const [assigneeIds, actorName] = await Promise.all([
    lookups.getAssigneeIds(task.id),
    lookups.getUserName(actorUserId),
  ]);

  const event = {
    type,
    task: {
      id: task.id,
      title: task.title,
      boardId: task.boardId,
      columnId: task.columnId,
      assigneeIds,
    },
    actor: { id: actorUserId, name: actorName },
    timestamp: new Date(),
  };

  if (type === 'TASK_STATUS_CHANGED') {
    const [to, from] = await Promise.all([
      lookups.getColumnName(task.columnId),
      lookups.getColumnName(fromColumnId),
    ]);
    event.changes = { toColumnId: task.columnId, fromColumnId, to, from };
  }
  return event;
}

module.exports = { ACTION_TO_EVENT, buildTaskEvent };
