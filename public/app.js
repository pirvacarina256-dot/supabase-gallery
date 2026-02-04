import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://rpjbddceazecarljlsrj.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_auekdvz_v1RyoJ5YPasUHg_hi-c_ZWB";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const fileEl = document.getElementById("file");
const btn = document.getElementById("btn");
const status = document.getElementById("status");
const gallery = document.getElementById("gallery");

function tileFor(item) {
  const wrap = document.createElement("div");
  wrap.className = "tile";

  const publicUrl = supabase.storage.from("gallery").getPublicUrl(item.path).data.publicUrl;

  if (item.type === "video") {
    const v = document.createElement("video");
    v.src = publicUrl;
    v.controls = true;
    v.playsInline = true;
    wrap.appendChild(v);
  } else {
    const img = document.createElement("img");
    img.src = publicUrl;
    wrap.appendChild(img);
  }

  return wrap;
}

async function loadGallery() {
  const { data, error } = await supabase
    .from("media")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) { status.textContent = "Eroare la load"; return; }

  gallery.innerHTML = "";
  data.forEach(item => gallery.appendChild(tileFor(item)));
}

fileEl.addEventListener("change", () => {
  btn.disabled = !fileEl.files?.[0];
  status.textContent = "";
});

btn.addEventListener("click", async () => {
  const f = fileEl.files?.[0];
  if (!f) return;

  btn.disabled = true;
  status.textContent = "Uploading...";

  try {
    // A) cere token + path de la server
    const signRes = await fetch("/api/sign-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mime: f.type, size: f.size })
    });
    const sign = await signRes.json();
    if (!signRes.ok) throw new Error(sign.error || "Eroare sign.");

    // B) upload cu token
    const { error: upErr } = await supabase.storage
      .from("gallery")
      .uploadToSignedUrl(sign.path, sign.token, f);
    if (upErr) throw new Error(upErr.message);

    // C) commit în BD (server-side)
    const commitRes = await fetch("/api/commit-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: sign.path, mime: f.type, size: f.size })
    });
    const commit = await commitRes.json();
    if (!commitRes.ok) throw new Error(commit.error || "Eroare commit.");

    status.textContent = "✅ OK";
    fileEl.value = "";
  } catch (e) {
    status.textContent = "❌ " + (e.message || "Eroare.");
  } finally {
    btn.disabled = true;
  }
});

// LIVE: ascultă INSERT pe tabela media
supabase.channel("media-live")
  .on("postgres_changes", { event: "INSERT", schema: "public", table: "media" }, payload => {
    const item = payload.new;
    gallery.prepend(tileFor(item));
  })
  .subscribe();

loadGallery();
