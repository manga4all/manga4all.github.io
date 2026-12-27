// El daruma de la esquina: muestra puntos, racha, misiones y el cofre diario
import { ready, getState, getUser, level, openChest, emblem, emblemImg, MISSIONS } from "./rewards.js";

const prefix = location.pathname.includes("/manga/") ? "../" : "";
const inReader = !!document.getElementById("mangaPages");

const DARUMA = new URL("../assets/mascota/daruma.webp", import.meta.url).href;

let root, panel, bubble;

function paint() {
    const s = getState();
    if (!s) return;

    // Emblema equipado junto al nombre en el menú
    const equipped = emblem(s.equipped);
    document.querySelectorAll(".user-capsule").forEach(c => {
        let badge = c.querySelector(".nav-emblem");
        if (!badge) { badge = Object.assign(document.createElement("img"), { className: "nav-emblem", alt: "" }); c.querySelector("img:not(.nav-emblem)")?.after(badge); }
        badge.hidden = !equipped;
        if (equipped) { badge.src = emblemImg(equipped.id); badge.title = equipped.name; }
    });

    if (!root) return;
    const lv = level(s);
    root.classList.toggle("has-chest", !s.day.chest);
    panel.innerHTML = `
        <header>
            <div><strong>Nivel ${lv.n} · ${lv.title}</strong><small>Faltan ${lv.missing} puntos para subir</small></div>
            <button type="button" class="mascot-close" aria-label="Cerrar">×</button>
        </header>
        <div class="bar"><i style="width:${lv.percent}%"></i></div>
        <div class="mascot-stats">
            <div><b>${s.points}</b><span>puntos de tinta</span></div>
            <div><b>🔥 ${s.streak}</b><span>${s.streak === 1 ? "día seguido" : "días seguidos"}</span></div>
        </div>
        <button type="button" class="chest-btn" ${s.day.chest ? "disabled" : ""}>${s.day.chest ? "Vuelve mañana por otro cofre" : "🎁 Abrir cofre diario"}</button>
        <h4>Misiones de hoy</h4>
        <ul>${MISSIONS.map(m => {
            const done = s.day.claimed.includes(m.id);
            return `<li class="${done ? "done" : ""}"><span>${done ? "✅" : "⬜"} ${m.text}</span><em>${Math.min(m.value(s), m.goal)}/${m.goal} · +${m.reward}</em></li>`;
        }).join("")}</ul>
        <a class="mascot-link" href="${prefix}perfil.html#emblems">Ver emblemas →</a>
        ${getUser() ? "" : `<p class="mascot-note">Inicia sesión para guardar tus puntos y canjear emblemas.</p>`}`;
}

function say(text) {
    if (!root || root.classList.contains("open")) return;
    bubble.textContent = text;
    root.classList.add("talking");
    setTimeout(() => root.classList.remove("talking"), 6000);
}

async function init() {
    await ready;
    if (!inReader) {
        root = document.createElement("div");
        root.id = "mascot";
        root.innerHTML = `
            <div class="mascot-panel"></div>
            <div class="mascot-bubble"></div>
            <button type="button" class="mascot-btn" aria-label="Mis puntos y misiones"><img src="${DARUMA}" alt=""><span class="mascot-dot">!</span></button>`;
        document.body.appendChild(root);
        panel = root.querySelector(".mascot-panel");
        bubble = root.querySelector(".mascot-bubble");

        root.addEventListener("click", (e) => {
            e.stopPropagation();
            if (e.target.closest(".mascot-btn")) { root.classList.toggle("open"); root.classList.remove("talking"); }
            if (e.target.closest(".mascot-close")) root.classList.remove("open");
            if (e.target.closest(".chest-btn")) openChest();
        });
        document.addEventListener("click", () => root.classList.remove("open"));
        document.addEventListener("keydown", (e) => { if (e.key === "Escape") root.classList.remove("open"); });

        setTimeout(() => say(getState()?.day.chest ? "¡Lee un poco y gana puntos!" : "¡Tienes un cofre sin abrir! 🎁"), 3500);
    }
    paint();
}

addEventListener("rewards", paint);
// El menú dibuja el usuario más tarde: se vuelve a pintar el emblema cuando aparece
const area = document.getElementById("auth-content");
if (area) new MutationObserver(() => { if (area.querySelector(".user-capsule") && !area.querySelector(".nav-emblem")) paint(); }).observe(area, { childList: true, subtree: true });
init();
