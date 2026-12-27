import { db } from "./firebase.js";
import { collection, query, where, getDocs, doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { userReady, getProgress, saveProgress, clearProgress } from "./progress.js";
import { recordPages, recordChapter } from "./rewards.js";

const params = new URLSearchParams(location.search);
const mangaId = params.get("manga");
const number = parseFloat(params.get("number"));
const $ = (id) => document.getElementById(id);
const each = (sel, fn) => document.querySelectorAll(sel).forEach(fn);

let user = null, manga = null, pages = [];
let isLastChapter = false;
let tracking = false;   // solo se guarda cuando ya estamos en la página correcta
let saveTimer, lastY = 0, lastSaved = -1;

const chapterUrl = (n) => `reader.html?manga=${encodeURIComponent(mangaId)}&number=${encodeURIComponent(n)}`;

// Primera página que todavía se ve debajo de las barras
function currentPage() {
    const i = pages.findIndex(img => img.getBoundingClientRect().bottom > 200);
    return i === -1 ? pages.length - 1 : i;
}

function reachedEnd() {
    const last = pages[pages.length - 1];
    return !!last && last.complete && last.naturalHeight > 0 && last.getBoundingClientRect().bottom <= innerHeight + 150;
}

function paintProgress() {
    if (!pages.length) return;
    const page = reachedEnd() ? pages.length : currentPage() + 1;
    $("pageCounter").textContent = `${page} / ${pages.length}`;
    const max = document.documentElement.scrollHeight - innerHeight;
    $("readBar").style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + "%";
}

async function save(index = currentPage()) {
    if (!manga || !pages.length) return;
    try {
        // Terminó el último capítulo: ya no queda nada a medias
        if (tracking && isLastChapter && reachedEnd()) return await clearProgress(user, mangaId);
        lastSaved = index;
        await saveProgress(user, {
            id: mangaId, title: manga.title, image: manga.cover || manga.image || "",
            chapter: String(number), imageIndex: index, pages: pages.length, time: Date.now()
        });
    } catch (e) { console.error("No se pudo guardar el progreso:", e); }
}

function addPages(urls) {
    const box = $("mangaPages");
    pages = urls.map((url, i) => {
        const img = document.createElement("img");
        img.referrerPolicy = "no-referrer"; // Drive rechaza algunas imágenes si ve desde dónde se piden
        img.alt = `Página ${i + 1}`;
        img.dataset.src = url;
        box.appendChild(img);
        return img;
    });
}

// Carga por tandas para no saturar el servidor de imágenes; devuelve una promesa por página
function loadPages() {
    return pages.map((img, i) => new Promise(resolve => {
        let retried = false;
        img.onload = () => { img.classList.add("loaded"); paintProgress(); resolve(); };
        img.onerror = () => {
            if (retried) { img.classList.add("loaded"); return resolve(); }
            retried = true;
            setTimeout(() => { img.src = img.dataset.src; }, 1500);
        };
        setTimeout(() => { img.src = img.dataset.src; }, Math.floor(i / 8) * 350);
    }));
}

async function resume(target, loading) {
    const notice = $("resumeNotice");
    notice.hidden = false;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    const events = ["wheel", "touchstart", "keydown", "mousedown"];
    events.forEach(e => addEventListener(e, cancel, { passive: true, once: true }));

    // Espera a que carguen las páginas anteriores (máximo 15 s) para saltar al sitio exacto
    await Promise.race([Promise.all(loading.slice(0, target + 1)), new Promise(r => setTimeout(r, 15000))]);
    if (!cancelled) scrollTo({ top: pages[target].getBoundingClientRect().top + scrollY - 85, behavior: "instant" });
    events.forEach(e => removeEventListener(e, cancel));
    notice.hidden = true;
}

function setupNav(chapters, idx) {
    const prev = chapters[idx - 1], next = chapters[idx + 1];
    each(".prev-btn", b => prev ? b.href = chapterUrl(prev.number) : b.classList.add("disabled"));
    each(".next-btn", b => {
        if (next) b.href = chapterUrl(next.number);
        else { b.textContent = "Fin"; b.classList.add("disabled"); }
    });
    each(".chapter-select", select => {
        select.replaceChildren(...chapters.map(c => new Option("Capítulo " + parseFloat(c.number), c.number, false, parseFloat(c.number) === number)));
        select.onchange = () => go(chapterUrl(select.value));
    });
}

// Guarda antes de cambiar de página (sin esperar más de 1.5 s)
async function go(url) {
    if (tracking) await Promise.race([save(), new Promise(r => setTimeout(r, 1500))]);
    location.href = url;
}

async function start() {
    if (!mangaId || Number.isNaN(number)) { $("mangaPages").textContent = "Capítulo no encontrado."; return; }
    document.title = `Capítulo ${number} | Manga 4 All`;
    each(".list-btn", b => b.href = "manga.html?id=" + encodeURIComponent(mangaId));

    try {
        const [mangaSnap, chaptersSnap, sessionUser] = await Promise.all([
            getDoc(doc(db, "mangas", mangaId)),
            getDocs(query(collection(db, "tomos"), where("mangaId", "==", mangaId))),
            userReady
        ]);
        user = sessionUser;
        manga = mangaSnap.exists() ? mangaSnap.data() : null;
        const chapters = chaptersSnap.docs.map(d => d.data()).sort((a, b) => parseFloat(a.number) - parseFloat(b.number));
        const idx = chapters.findIndex(c => parseFloat(c.number) === number);
        const chapter = chapters[idx];
        if (!chapter?.images?.length) { $("mangaPages").textContent = "Capítulo no encontrado."; return; }

        isLastChapter = idx === chapters.length - 1;
        if (manga) {
            document.title = `${manga.title} - Capítulo ${number} | Manga 4 All`;
            $("mangaName").textContent = manga.title;
            $("mangaName").href = "manga.html?id=" + encodeURIComponent(mangaId);
        }
        setupNav(chapters, idx);

        const saved = await getProgress(user, mangaId).catch(() => null);
        const target = saved && parseFloat(saved.chapter) === number
            ? Math.min(saved.imageIndex || 0, chapter.images.length - 1) : 0;

        addPages(chapter.images);
        await save(target); // queda en "Seguir leyendo" desde que se abre
        const loading = loadPages();
        if (target > 0) await resume(target, loading);
        tracking = true;
        paintProgress();
    } catch (e) {
        console.error(e);
        $("mangaPages").textContent = "No se pudo cargar el capítulo. Recarga la página.";
    }
}

addEventListener("scroll", () => {
    const y = scrollY;
    $("readerNav").classList.toggle("nav-hide", y > 160 && y > lastY);
    $("toTop").classList.toggle("show", y > 800);
    lastY = Math.max(0, y);
    paintProgress();
    if (!tracking) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        if (currentPage() !== lastSaved || (isLastChapter && reachedEnd())) save();
    }, 600);
}, { passive: true });

addEventListener("pagehide", () => { if (tracking) save(); });

document.addEventListener("click", (e) => {
    const link = e.target.closest("a[href]");
    if (!link || link.getAttribute("href") === "#" || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go(link.href);
});

// Puntos: cuenta las páginas en las que de verdad te detienes
const seen = new Set();
let pending = 0, seconds = 0, finished = false;
const flushPages = () => { if (pending) { recordPages(pending); pending = 0; } };

setInterval(() => {
    if (!tracking || document.hidden) return;
    seconds += 1.5;
    const page = currentPage();
    if (!seen.has(page)) { seen.add(page); pending++; }
    if (pending >= 5) flushPages();
    if (!finished && reachedEnd() && seconds >= 20 && seen.size >= Math.ceil(pages.length * 0.3)) {
        finished = true;
        flushPages();
        recordChapter(mangaId, number);
    }
}, 1500);
addEventListener("pagehide", flushPages);

$("toTop").onclick = () => scrollTo({ top: 0, behavior: "smooth" });

start();
