// Membungkus event kanonik menjadi Observer yang bisa didaftarkan ke TaskManager.
// TaskManager tidak menunggu update(), jadi semua error ditangkap di sini.
const { buildTaskEvent } = require('./buildTaskEvent');
const defaultLookups = require('./defaultLookups');

function createTaskObserver({ label, onEvent, lookups = defaultLookups }) {
  return {
    update(taskData) {
      return buildTaskEvent(taskData, lookups)
        .then((event) => (event ? onEvent(event) : undefined))
        .catch((err) => {
          console.error(`[${label}] gagal memproses ${taskData.action} task #${taskData.task?.id}`, err);
        });
    },
  };
}

module.exports = { createTaskObserver };
