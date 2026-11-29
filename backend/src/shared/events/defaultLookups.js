// Lookup database untuk adapter event tugas. Dipisah agar buildTaskEvent bisa diuji tanpa DB.
const db = require('../../models');

module.exports = {
  async getAssigneeIds(taskId) {
    const rows = await db.TaskAssignee.findAll({ where: { taskId }, attributes: ['userId'], raw: true });
    return rows.map((row) => row.userId);
  },
  async getUserName(userId) {
    if (userId == null) return null;
    const user = await db.User.findByPk(userId, { attributes: ['fullName'] });
    return user ? user.fullName : null;
  },
  async getColumnName(columnId) {
    if (columnId == null) return null;
    const column = await db.BoardColumn.findByPk(columnId, { attributes: ['name'] });
    return column ? column.name : null;
  },
};
