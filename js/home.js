import { db } from "./firebase.js";
import { getCatalog, esc, slug } from "./catalog.js";
import { userReady, listProgress } from "./progress.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const mangaUrl = (m) => `manga/${slug(m.title)}.html`;

const card = (m) => `
    <a href="${mangaUrl(m)}" class="manga-card" title="${esc(m.title)}">
        <img referrerpolicy="no-referrer" src="${esc(m.cover)}" alt="${esc(m.title)}" loading="lazy">
        <div class="manga-card-info"><h3 class="manga-card-title">${esc(m.title)}</h3></div>
    </a>`;

// --- Portada giratoria ---
function renderHero(items) {
    if (!items.length) return;
    $("heroSlides").innerHTML = items.map((m, i) => `
        <article class="hero-slide${i ? "" : " active"}">
            <img class="hero-bg" src="${esc(m.cover)}" alt="" referrerpolicy="no-referrer">
            <div class="hero-inner">
                <div>
                    <span class="hero-kicker">DESTACADO</span>
                    <h2>${esc(m.title)}</h2>
                    <div class="hero-tags">${m.genres.slice(0, 4).map(g => `<span>${esc(g)}</span>`).join("")}</div>
                    <p class="hero-desc">${esc(m.description)}</p>
                    <div class="hero-actions">
                        <a class="primary" href="${mangaUrl(m)}">▶ Leer ahora</a>
                        <a href="directory.html">Explorar catálogo</a>
                    </div>
                </div>
                <div class="hero-art"><img referrerpolicy="no-referrer" src="${esc(m.cover)}" alt="Portada de ${esc(m.title)}"></div>
            </div>
        </article>`).join("");

    $("heroDots").innerHTML = items.map((m, i) =>
        `<button type="button" aria-label="Ver ${esc(m.title)}" class="${i ? "" : "active"}"></button>`).join("");

    const slides = [...document.querySelectorAll(".hero-slide")];
    const dots = [...$("heroDots").children];
    let current = 0, paused = false;
    const show = (n) => {
        slides[current].classList.remove("active"); dots[current].classList.remove("active");
        current = (n + slides.length) % slides.length;
        slides[current].classList.add("active"); dots[current].classList.add("active");
    };
    dots.forEach((d, i) => d.onclick = () => show(i));
    $("hero").onmouseenter = () => paused = true;
    $("hero").onmouseleave = () => paused = false;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setInterval(() => { if (!paused && !document.hidden) show(current + 1); }, 6000);
    }
}

function renderGenres(all) {
    const used = new Set();
    $("genre-tiles").innerHTML = ["Acción", "Romance", "Fantasía", "Comedia", "Isekai", "Seinen", "Horror", "Deporte"].map(g => {
        const m = all.find(x => x.cover && x.genres.includes(g) && !used.has(x.id));
        if (!m) return "";
        used.add(m.id);
        return `<a class="genre-tile" href="directory.html?genre=${encodeURIComponent(g)}">
                    <img referrerpolicy="no-referrer" src="${esc(m.cover)}" alt="" loading="lazy"><span>${g}</span></a>`;
    }).join("");
}

async function loadHome() {
    try {
        const [all, featuredSnap] = await Promise.all([getCatalog(), getDoc(doc(db, "settings", "featured"))]);
        const ids = featuredSnap.exists() ? (featuredSnap.data().ids || []) : [];
        const featured = ids.map(id => all.find(m => m.id === id)).filter(Boolean);
        const recent = [...all].sort((a, b) => b.createdAt - a.createdAt);

        renderHero((featured.length ? featured : recent).slice(0, 5));
        renderGenres(all);
        $("new-rail").innerHTML = recent.slice(0, 14).map(card).join("");
        $("action-rail").innerHTML = all.filter(m => m.genres.includes("Acción")).sort(() => Math.random() - 0.5).slice(0, 14).map(card).join("");
        $("featured-manga-grid").innerHTML = featured.map(card).join("") || "<p>Aún no hay destacados.</p>";
    } catch (e) {
        console.error("Error al cargar la portada:", e);
        $("featured-manga-grid").innerHTML = "<p>Error al cargar el contenido.</p>";
    }
}

// --- Seguir leyendo ---
async function renderContinue() {
    let items = [], user = null;
    try {
        user = await userReady;
        items = await listProgress(user);
    } catch (e) { console.error(e); }

    $("continue-container").style.display = items.length ? "block" : "none";
    $("continue-all").hidden = !user;
    $("continue-track").innerHTML = items.map(m => `
        <a href="reader.html?manga=${encodeURIComponent(m.id)}&number=${encodeURIComponent(m.chapter)}" class="history-item">
            <img referrerpolicy="no-referrer" src="${esc(m.image)}" alt="">
            <div class="history-text">
                <small>REANUDAR</small>
                <h3>${esc(m.title)}</h3>
                <p>Capítulo ${esc(m.chapter)}${m.pages ? ` · pág. ${(m.imageIndex || 0) + 1}/${m.pages}` : ""}</p>
                ${m.pages ? `<div class="history-bar"><i style="width:${Math.round(((m.imageIndex || 0) + 1) / m.pages * 100)}%"></i></div>` : ""}
            </div>
        </a>`).join("");
}

renderContinue();
// Al volver con el botón "atrás" el navegador no recarga la página: se actualiza aquí
addEventListener("pageshow", (e) => { if (e.persisted) renderContinue(); });

// Los módulos corren en orden, así que Firebase ya está iniciado por navbar.js
loadHome();
