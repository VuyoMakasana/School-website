const express = require("express");
const path = require("path");
const multer = require("multer");
const fs = require("fs");
const sqlite3 = require("sqlite3");
const nodemailer = require("nodemailer");
const basicAuth = require("express-basic-auth");
const helmet = require("helmet");
const cors = require("cors");

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const PUBLIC = path.join(__dirname, "public");
const UPLOADS = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS);

app.use(express.static(PUBLIC));
app.use("/uploads", express.static(UPLOADS));

// Simple sqlite DB
const dbFile = path.join(__dirname, "db.sqlite");
const db = new sqlite3.Database(dbFile);
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
});

// Multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => {
    const safe =
      Date.now() + "-" + file.originalname.replace(/[^a-z0-9.\-\_]/gi, "_");
    cb(null, safe);
  },
});
const upload = multer({ storage, limits: { fileSize: 12 * 1024 * 1024 } });

// API: submit application
app.post(
  "/api/apply",
  upload.fields([
    { name: "studentIdFile", maxCount: 1 },
    { name: "guardianIdFile", maxCount: 1 },
    { name: "reportFile", maxCount: 1 },
  ]),
  (req, res) => {
    try {
      const body = req.body || {};
      const files = req.files || {};
      const payload = {
        body,
        files: Object.keys(files).reduce(
          (acc, k) => (
            (acc[k] = files[k].map((f) => ({
              path: f.path,
              originalname: f.originalname,
            }))),
            acc
          ),
          {},
        ),
      };
      db.run(
        "INSERT INTO applications (data) VALUES (?)",
        JSON.stringify(payload),
        function (err) {
          if (err) return res.status(500).json({ error: "db error" });
          // send confirmation email if configured
          if (process.env.SMTP_HOST && body.email) {
            const transporter = nodemailer.createTransport({
              host: process.env.SMTP_HOST,
              port: process.env.SMTP_PORT || 587,
              secure: process.env.SMTP_SECURE === "true",
              auth: process.env.SMTP_USER
                ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
                : undefined,
            });
            const mail = {
              from: process.env.SMTP_FROM || "no-reply@prestige.school",
              to: body.email,
              subject: "Application Received",
              text: `Dear ${body.studentFullName || "Applicant"},\n\nThank you for your application. We received it successfully.`,
            };
            transporter.sendMail(mail).catch(() => {});
          }
          res.json({ ok: true, id: this.lastID });
        },
      );
    } catch (e) {
      res.status(500).json({ error: "unexpected" });
    }
  },
);

// Admin dashboard basic auth
const adminUser = process.env.ADMIN_USER || "admin";
const adminPass = process.env.ADMIN_PASS || "changeme";
app.use(
  "/admin",
  basicAuth({ users: { [adminUser]: adminPass }, challenge: true }),
);

app.get("/admin", (req, res) => {
  db.all(
    "SELECT id, data, created_at FROM applications ORDER BY created_at DESC LIMIT 200",
    (err, rows) => {
      if (err) return res.status(500).send("db error");
      let list = rows
        .map((r) => {
          const d = JSON.parse(r.data);
          return `<div class="app"><h3>Application #${r.id} - ${r.created_at}</h3><pre>${JSON.stringify(d.body, null, 2)}</pre>${renderFiles(d.files)}</div>`;
        })
        .join("\n");
      res.send(
        `<!doctype html><html><head><meta charset="utf-8"><title>Applications</title><style>body{font-family:Inter,Arial;padding:20px}pre{background:#f7f7f7;padding:12px}</style></head><body><h1>Applications</h1>${list}</body></html>`,
      );
    },
  );
});

function renderFiles(files) {
  if (!files) return "";
  return Object.keys(files)
    .map((k) => {
      return files[k]
        .map(
          (f) =>
            `<div><a href="/uploads/${path.basename(f.path)}" target="_blank">Download ${k}: ${f.originalname}</a></div>`,
        )
        .join("");
    })
    .join("");
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on ${PORT}`));
