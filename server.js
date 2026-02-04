const express = require("express");
const path = require("path");
const fs = require("fs");
const { createClient } = require("@supabase/supabase-js");

function loadEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnv();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || "50");
const PORT = Number(process.env.PORT || "3000");

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("❌ Lipsesc variabilele din .env (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY).");
  process.exit(1);
}

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// endpoint: semnează upload (generează token + path)
app.post("/api/sign-upload", async (req, res) => {
  try {
    const { mime, size } = req.body || {};
    if (typeof mime !== "string" || typeof size !== "number") {
      return res.status(400).json({ error: "Bad request." });
    }
    const isOk = mime.startsWith("image/") || mime.startsWith("video/");
    if (!isOk) return res.status(400).json({ error: "Doar image/video." });

    const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;
    if (size > maxBytes) return res.status(413).json({ error: `Fisier prea mare (max ${MAX_UPLOAD_MB}MB).` });

    const ext = (mime.split("/")[1] || "bin").replace(/[^a-z0-9]/gi, "");
    const id = crypto.randomUUID();
    const day = new Date().toISOString().slice(0, 10);
    const filePath = `${day}/${id}.${ext}`;

    const { data, error } = await supabaseAdmin.storage
      .from("gallery")
      .createSignedUploadUrl(filePath);

    if (error) return res.status(500).json({ error: error.message });

    res.json({ path: filePath, token: data.token });
  } catch (e) {
    res.status(500).json({ error: "Server error." });
  }
});

// endpoint: confirmă în BD (introduce rând în media)
app.post("/api/commit-upload", async (req, res) => {
  try {
    const { path: filePath, mime, size } = req.body || {};
    if (typeof filePath !== "string" || typeof mime !== "string" || typeof size !== "number") {
      return res.status(400).json({ error: "Bad request." });
    }

    const type = mime.startsWith("video/") ? "video" : "image";

    const { data, error } = await supabaseAdmin
      .from("media")
      .insert({ path: filePath, mime, size, type })
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });

    res.json({ item: data });
  } catch (e) {
    res.status(500).json({ error: "Server error." });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Pornit: http://localhost:${PORT}`);
});
