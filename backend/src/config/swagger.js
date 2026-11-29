const swaggerJsdoc = require("swagger-jsdoc");
const path = require("path");
const extraPaths = require("./openapi.extra");

// Dokumentasi diambil dari komentar @openapi di modules/**/*.js.
const spec = swaggerJsdoc({
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Task Manager API",
      version: "0.1.0",
      description: "UAS Pola Desain: Observer + Strategy",
    },
    tags: [
      { name: "Tasks", description: "Anggota 1" },
      { name: "Notifications", description: "Anggota 2" },
      { name: "Sorting", description: "Anggota 3" },
      { name: "Activity Log", description: "Anggota 4" },
      { name: "Reports", description: "Anggota 5" },
    ],
  },
  apis: [path.join(__dirname, "../modules/**/*.js")],
});

// Endpoint yang tidak punya komentar @openapi di route-nya, atau perlu body yang lebih lengkap.
// Method yang sama di file ini menggantikan yang dari komentar route.
for (const [route, operations] of Object.entries(extraPaths)) {
  spec.paths = spec.paths || {};
  spec.paths[route] = { ...spec.paths[route], ...operations };
}

module.exports = spec;
