const $ = (s) => document.querySelector(s);
const MAX = 12;
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const DATA_IMG = /^data:image\/(jpeg|png|webp);base64,/;
const valid = (p) =>
    p &&
    typeof p.id === "string" &&
    typeof p.title === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.date) &&
    Array.isArray(p.photos) &&
    p.photos.length > 0 &&
    p.photos.length <= MAX &&
    p.photos.every((u) => typeof u === "string" && DATA_IMG.test(u));
const dbp = new Promise((ok, no) => {
    const r = indexedDB.open("postcards", 1);
    r.onupgradeneeded = () =>
        r.result.createObjectStore("posts", { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
});
async function tx(mode, fn) {
    const d = await dbp;
    return new Promise((ok, no) => {
        const t = d.transaction("posts", mode);
        const q = fn(t.objectStore("posts"));
        t.oncomplete = () => ok(q && q.result);
        t.onerror = () => no(t.error);
    });
}
const allPosts = async () =>
    (await tx("readonly", (s) => s.getAll())).sort(
        (a, b) => b.date.localeCompare(a.date) || b.created - a.created,
    );
const putPost = (p) => tx("readwrite", (s) => s.put(p));
const delPost = (id) => tx("readwrite", (s) => s.delete(id));
let urls = [];
const url = (b) => {
    const u = URL.createObjectURL(b);
    urls.push(u);
    return u;
};
const h = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
};
const fmt = (d) =>
    new Date(d + "T12:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
    });
let tt;
function toast(m) {
    const t = $("#toast");
    t.textContent = m;
    t.classList.add("show");
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove("show"), 2800);
}
function lightbox(src) {
    const l = $("#lb");
    l.querySelector("img").src = src;
    l.hidden = false;
}
$("#lb").onclick = () => {
    $("#lb").hidden = true;
};

function show(v) {
    document
        .querySelectorAll("[data-v]")
        .forEach((s) => (s.hidden = s.id !== v));
    document
        .querySelectorAll("nav button")
        .forEach((b) => b.classList.toggle("on", b.dataset.go === v));
    if (v === "feed" || v === "posts") render();
    if (v === "backup") storage();
    scrollTo(0, 0);
}
document
    .querySelectorAll("nav button")
    .forEach((b) => (b.onclick = () => show(b.dataset.go)));

function card(p) {
    const a = h("article", "post");
    a.id = "p-" + p.id;
    const f = h("div", "frame"),
        s = h("div", "strip");
    p.photos.forEach((b) => {
        const i = h("img");
        i.src = url(b);
        i.alt = p.title;
        i.loading = "lazy";
        i.onclick = () => lightbox(i.src);
        s.append(i);
    });
    f.append(s);
    if (p.photos.length > 1) {
        const n = h("span", "n", "1 / " + p.photos.length);
        s.onscroll = () => {
            n.textContent =
                Math.round(s.scrollLeft / s.clientWidth) +
                1 +
                " / " +
                p.photos.length;
        };
        f.append(n);
    }
    const info = h("div", "info");
    info.append(h("h2", 0, p.title), h("p", "date", fmt(p.date)));
    if (p.caption) info.append(h("p", "cap", p.caption));
    const acts = h("div", "acts"),
        sh = h("button", "link", "Share"),
        del = h("button", "link del", "Delete");
    sh.onclick = () => exportPosts([p], safeName(p) + ".json");
    del.onclick = async () => {
        if (
            confirm(
                'Delete "' +
                p.title +
                "\" from this phone? Your partner's copy is not affected.",
            )
        ) {
            await delPost(p.id);
            render();
        }
    };
    const edit = h("button", "link", "Edit");
    edit.onclick = async () => {
    const title = prompt("Title", p.title);
    if (title === null) return;
    const date = prompt("Date (YYYY-MM-DD)", p.date);
    if (date === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date))) {
        return toast("Date must look like 2026-10-14");
    }
    const caption = prompt("Caption", p.caption || "");
    if (caption === null) return;
    await putPost({
        ...p,
        title: title.trim().slice(0, 80) || p.title,
        date,
        caption: caption.trim().slice(0, 500),
    });
    render();
    };
    acts.append(sh, edit, del);
    info.append(acts);
    a.append(f, info);
    return a;
}
const safeName = (p) =>
    "postcard-" +
    p.date +
    "-" +
    p.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

async function render() {
    urls.forEach(URL.revokeObjectURL);
    urls = [];
    const posts = await allPosts();
    $("#count").textContent = posts.length
        ? posts.length + (posts.length === 1 ? " post" : " posts")
        : "";
    const feed = $("#feed"),
        post = $("#posts");
    feed.replaceChildren();
    post.replaceChildren();
    if (!posts.length) {
        const m =
            "No posts yet. Make one under New post, or import one from your partner under Back up.";
        feed.append(h("p", "empty", m));
        post.append(h("p", "empty", m));
        return;
    }
    posts.forEach((p) => feed.append(card(p)));
    let yr = null;
    let g = null;
    posts.forEach((p) => {
        const y = p.date.slice(0, 4);
        if (y !== yr) {
            yr = y;
            post.append(h("h2", "year", y));
            g = h("div", "grid");
            post.append(g);
        }
        const t = h("button", "tile"),
            i = h("img");
        i.src = url(p.photos[0]);
        i.alt = "";
        t.append(i, h("span", 0, p.title));
        t.onclick = () => {
            show("feed");
            document.getElementById("p-" + p.id).scrollIntoView();
        };
        g.append(t);
    });
}

/* new post */
let picked = [];
$("#date").value = today();
$("#files").onchange = (e) => {
    picked = [...e.target.files].slice(0, MAX);
    sel = -1;
    if (e.target.files.length > MAX)
        toast("Only the first " + MAX + " photos are kept");
    drawPreview();
};
let previewUrls = [],
    sel = -1;
function drawPreview() {
    previewUrls.forEach(URL.revokeObjectURL);
    previewUrls = [];
    if (sel >= picked.length) sel = -1;
    const pv = $("#preview");
    pv.replaceChildren();
    picked.forEach((f, i) => {
        const im = h("img", i === sel ? "sel" : ""),
            u = URL.createObjectURL(f);
        previewUrls.push(u);
        im.src = u;
        im.alt = "Photo " + (i + 1);
        im.onclick = () => {
            sel = i === sel ? -1 : i;
            drawPreview();
        };
        pv.append(im);
    });
    $("#pctl").hidden = sel < 0;
}
function movePhoto(d) {
    const j = sel + d;
    if (sel < 0 || j < 0 || j >= picked.length) return;
    [picked[sel], picked[j]] = [picked[j], picked[sel]];
    sel = j;
    drawPreview();
}
$("#earlier").onclick = () => movePhoto(-1);
$("#later").onclick = () => movePhoto(1);
$("#remove").onclick = () => {
    picked.splice(sel, 1);
    sel = -1;
    drawPreview();
};
async function resize(file) {
    const bm = await createImageBitmap(file, {
        imageOrientation: "from-image",
    });
    const k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bm.width * k);
    c.height = Math.round(bm.height * k);
    c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
    bm.close && bm.close();
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
}
$("#form").onsubmit = async (e) => {
    e.preventDefault();
    if (!picked.length) {
        toast("Choose at least one photo");
        return;
    }
    const b = $("#save");
    b.disabled = true;
    b.textContent = "Saving…";
    try {
        const photos = [];
        for (const f of picked) photos.push(await resize(f));
        await putPost({
            id: crypto.randomUUID(),
            title: $("#title").value.trim(),
            date: $("#date").value,
            caption: $("#caption").value.trim(),
            created: Date.now(),
            photos,
        });
        e.target.reset();
        picked = [];
        drawPreview();
        $("#date").value = today();
        show("feed");
        toast("Post saved");
    } catch (err) {
        toast("Could not save: " + err.message);
    }
    b.disabled = false;
    b.textContent = "Save post";
};

/* share, export, import */
const toB64 = (b) =>
    new Promise((r) => {
        const f = new FileReader();
        f.onload = () => r(f.result);
        f.readAsDataURL(b);
    });
async function exportPosts(list, name) {
    toast("Preparing file…");
    const parts = ['{"app":"postcards","v":1,"posts":['];
    for (let i = 0; i < list.length; i++) {
        const p = list[i];
        parts.push(
            (i ? "," : "") +
            JSON.stringify({
                id: p.id,
                title: p.title,
                date: p.date,
                caption: p.caption,
                created: p.created,
                photos: await Promise.all(p.photos.map(toB64)),
            }),
        );
    }
    parts.push("]}");
    const blob = new Blob(parts, { type: "application/json" }),
        file = new File([blob], name, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: name });
            return;
        } catch (e) {
            if (e.name === "AbortError") return;
        }
    }
    const a = h("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast("Saved to Downloads");
}
$("#expAll").onclick = async () => {
    const l = await allPosts();
    if (!l.length) return toast("Nothing to export yet");
    exportPosts(l, "postcards-backup-" + today() + ".json");
};
$("#imp").onchange = async (e) => {
    let n = 0;
    const have = new Set((await allPosts()).map((p) => p.id));
    for (const f of e.target.files) {
        try {
            const j = JSON.parse(await f.text());
            if (j.app !== "postcards" || !Array.isArray(j.posts)) throw 0;
            for (const p of j.posts) {
                if (!valid(p) || have.has(p.id)) continue;
                const photos = await Promise.all(
                    p.photos.map(async (u) => (await fetch(u)).blob()),
                );
                await putPost({
                    id: p.id,
                    title: p.title.slice(0, 80),
                    date: p.date,
                    caption: String(p.caption || "").slice(0, 500),
                    created: Number(p.created) || Date.now(),
                    photos,
                });
                have.add(p.id);
                n++;
            }
        } catch (err) {
            toast("Could not read " + f.name);
        }
    }
    e.target.value = "";
    toast(n + (n === 1 ? " new post added" : " new posts added"));
    show("feed");
};

/* storage status */
async function storage() {
    let t = "";
    try {
        const ok = await navigator.storage.persist();
        const est = await navigator.storage.estimate();
        t =
            (ok
                ? "Storage is protected from automatic clearing. "
                : "Storage may be cleared if the phone runs very low on space. ") +
            "Using " +
            (est.usage / 1048576).toFixed(0) +
            " MB.";
    } catch (e) {
        t = "";
    }
    $("#stor").textContent = t;
}
if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("sw.js").catch(() => { });
render();