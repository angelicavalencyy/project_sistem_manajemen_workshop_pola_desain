// Dokumentasi OpenAPI untuk endpoint yang belum punya komentar @openapi di file route-nya.
// Digabung ke spec di config/swagger.js. File modul (routes/controller/service) tidak diubah.

const taskIdParam = {
  in: "path", name: "id", required: true, schema: { type: "integer" }, example: 1,
};

const errorSchema = {
  type: "object",
  properties: { error: { type: "string", example: "Tugas tidak ditemukan" } },
};

module.exports = {
  "/api/tasks/{id}": {
    put: {
      tags: ["Tasks"],
      summary: "Edit kartu tugas (judul, deskripsi, prioritas, deadline)",
      description: "Hanya field yang dikirim yang diubah. `actorUserId` dipakai untuk mencatat pelaku di notifikasi dan activity log.",
      parameters: [taskIdParam],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["actorUserId"],
              properties: {
                title: { type: "string", example: "Revisi Laporan v2" },
                description: { type: "string", example: "Tambah bab 4" },
                priority: { type: "string", enum: ["high", "medium", "low"], example: "high" },
                deadline: { type: "string", format: "date-time", example: "2026-12-20T17:00:00+07:00" },
                actorUserId: { type: "integer", example: 1 },
              },
            },
          },
        },
      },
      responses: {
        200: { description: "Tugas setelah diperbarui" },
        400: { description: "Prioritas tidak dikenal", content: { "application/json": { schema: errorSchema } } },
        404: { description: "Tugas tidak ditemukan", content: { "application/json": { schema: errorSchema } } },
      },
    },
    delete: {
      tags: ["Tasks"],
      summary: "Hapus kartu tugas (soft delete)",
      description: "Tugas tidak hilang dari database. Kolom `deleted_at` diisi. Pelaku dicatat lewat `actorUserId`.",
      parameters: [taskIdParam],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["actorUserId"],
              properties: { actorUserId: { type: "integer", example: 1 } },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Konfirmasi penghapusan",
          content: { "application/json": { schema: { type: "object", properties: { deleted: { type: "boolean", example: true }, id: { type: "integer", example: 1 } } } } },
        },
        404: { description: "Tugas tidak ditemukan", content: { "application/json": { schema: errorSchema } } },
      },
    },
  },

  "/api/reports/export": {
    get: {
      tags: ["Reports"],
      summary: "Unduh rekap tugas sebagai CSV, JSON, atau PDF",
      description: "Memilih strategi ekspor sesuai `format`. Setiap ekspor dicatat di riwayat.",
      parameters: [
        { in: "query", name: "format", required: false, schema: { type: "string", enum: ["csv", "json", "pdf"], default: "csv" } },
        { in: "query", name: "priority", required: false, schema: { type: "string", enum: ["high", "medium", "low"] }, description: "Filter prioritas (opsional)" },
        { in: "query", name: "columnId", required: false, schema: { type: "integer" }, description: "Filter kolom (opsional)" },
        { in: "query", name: "requestedBy", required: false, schema: { type: "integer" }, example: 1, description: "ID user yang meminta ekspor, dicatat di riwayat" },
      ],
      responses: {
        200: {
          description: "File ekspor",
          content: {
            "text/csv": { schema: { type: "string", format: "binary" } },
            "application/json": { schema: { type: "string", format: "binary" } },
            "application/pdf": { schema: { type: "string", format: "binary" } },
          },
        },
        400: {
          description: "Format tidak didukung",
          content: { "application/json": { schema: { type: "object", properties: { message: { type: "string", example: "Format ekspor \"xml\" tidak didukung. Pilihan yang tersedia: csv, json, pdf" } } } } },
        },
      },
    },
  },

  "/api/reports/history": {
    get: {
      tags: ["Reports"],
      summary: "Riwayat ekspor laporan",
      responses: {
        200: {
          description: "Daftar ekspor terbaru",
          content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { type: "object" } } } } } },
        },
      },
    },
  },
};
