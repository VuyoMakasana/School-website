require("dotenv").config(); // added

const express = require("express");
const path = require("path");
const multer = require("multer");
const fs = require("fs");
const sqlite3 = require("sqlite3").verbose(); // improved logging
const nodemailer = require("nodemailer");
const basicAuth = require("express-basic-auth");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

const app = express();

// security & middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// paths
const PUBLIC = path.join(__dirname, "public");
const UPLOADS = path.join(__dirname, "uploads");

// ensure uploads folder exists
if (!fs.existsSync(UPLOADS)) {
  fs.mkdirSync(UPLOADS, { recursive: true });
}

// admin auth (defined here so it can also protect /uploads below)
const adminUser = process.env.ADMIN_USER || "admin";
const adminPass = process.env.ADMIN_PASS || "changeme";

const adminAuth = basicAuth({
  users: { [adminUser]: adminPass },
  challenge: true,
});

const adminRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(express.static(PUBLIC));
// uploaded documents contain applicant PII - require admin auth to read them
app.use("/uploads", adminAuth, express.static(UPLOADS));

// sqlite DB
const dbFile = path.join(__dirname, "db.sqlite");
const db = new sqlite3.Database(dbFile, (err) => {
  if (err) console.error("DB connection error:", err);
});

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
});

// multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => {
    const safe =
      Date.now() + "-" + file.originalname.replace(/[^a-z0-9.\-\_]/gi, "_");
    cb(null, safe);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
});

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
        files: Object.keys(files).reduce((acc, k) => {
          acc[k] = files[k].map((f) => ({
            path: f.path,
            originalname: f.originalname,
          }));
          return acc;
        }, {}),
      };

      db.run(
        "INSERT INTO applications (data) VALUES (?)",
        JSON.stringify(payload),
        function (err) {
          if (err) {
            console.error("DB insert error:", err);
            return res.status(500).json({ error: "db error" });
          }

          // email (only if configured)
          if (process.env.SMTP_HOST && body.email) {
            const transporter = nodemailer.createTransport({
              host: process.env.SMTP_HOST,
              port: process.env.SMTP_PORT || 587,
              secure: process.env.SMTP_SECURE === "true",
              auth: process.env.SMTP_USER
                ? {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASS,
                  }
                : undefined,
            });

            const mail = {
              from: process.env.SMTP_FROM || "no-reply@prestige.school",
              to: body.email,
              subject: "Application Received",
              text: `Dear ${
                body.studentFullName || "Applicant"
              },\n\nThank you for your application. We received it successfully.`,
            };

            transporter.sendMail(mail).catch((err) => {
              console.error("Email error:", err);
            });
          }

          res.json({ ok: true, id: this.lastID });
        },
      );
    } catch (e) {
      console.error("Unexpected error:", e);
      res.status(500).json({ error: "unexpected" });
    }
  },
);

app.use("/admin", adminRateLimit, adminAuth);

// admin dashboard
app.get("/admin", (req, res) => {
  db.all(
    "SELECT id, data, created_at FROM applications ORDER BY created_at DESC LIMIT 200",
    (err, rows) => {
      if (err) {
        console.error("DB read error:", err);
        return res.status(500).send("db error");
      }

      let list = rows
        .map((r) => {
          const d = JSON.parse(r.data);
          return `<div class="app">
            <h3>Application #${r.id} - ${r.created_at}</h3>
            <pre>${JSON.stringify(d.body, null, 2)}</pre>
            ${renderFiles(d.files)}
          </div>`;
        })
        .join("\n");

      res.send(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Applications</title>
<style>
body{font-family:Inter,Arial;padding:20px}
pre{background:#f7f7f7;padding:12px}
</style>
</head>
<body>
<h1>Applications</h1>
${list}
</body>
</html>`);
    },
  );
});

// render uploaded files
function renderFiles(files) {
  if (!files) return "";
  return Object.keys(files)
    .map((k) =>
      files[k]
        .map(
          (f) =>
            `<div><a href="/uploads/${path.basename(
              f.path,
            )}" target="_blank">Download ${k}: ${
              f.originalname
            }</a></div>`,
        )
        .join(""),
    )
    .join("");
}

// start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on ${PORT}`));