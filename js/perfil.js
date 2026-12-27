import { db } from "./firebase.js";
import { getAuth, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, updateDoc } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { esc } from "./catalog.js";
import { userReady, listProgress, clearProgress } from "./progress.js";
import { EMBLEMS, MISSIONS, emblem, emblemImg, level, buy, equip, openChest, getState, ready } from "./rewards.js";

const $ = (id) => document.getElementById(id);
const DEFAULT_AVATAR = "assets/mascota/daruma.webp";

// ---------- Pestañas ----------
const TABS = ["summary", "emblems", "history", "favs", "settings"];
function showTab(name) {
    if (!TABS.includes(name)) name = "summary";
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    document.querySelectorAll(".pane").forEach(p => p.classList.toggle("active", p.id === "tab-" + name));
}
$("tabs").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) { history.replaceState(null, "", "#" + b.dataset.tab); showTab(b.dataset.tab); }
};
addEventListener("hashchange", () => showTab(location.hash.slice(1)));
showTab(location.hash.slice(1));

// ---------- Puntos y emblemas ----------
let user = null;

function emblemCard(e, s) {
    const owned = s.owned.includes(e.id);
    const secret = !e.cost && !owned;
    let action;
    if (owned) action = s.equipped === e.id ? "<button disabled>Equipado</button>" : `<button data-equip="${e.id}">Equipar</button>`;
    else if (!e.cost) action = `<p>${e.hint}</p>`;
    else if (!user) action = `<button disabled>${e.cost} puntos</button>`;
    else action = `<button data-buy="${e.id}" ${s.points < e.cost ? "disabled" : ""}>Canjear · ${e.cost}</button>`;
    return `<article class="emblem ${e.tier} ${owned ? "owned" : "locked"}">
        <div class="medal">${secret ? "<b>?</b>" : `<img src="${emblemImg(e.id)}" alt="" loading="lazy">`}</div>
        <strong>${secret ? "???" : e.name}</strong><small>${e.tier.replace("comun", "común").replace("epico", "épico")}</small>${action}</article>`;
}

function paintRewards() {
    const s = getState();
    if (!s) return;
    const lv = level(s);
    $("userTitle").textContent = `Nivel ${lv.n} · ${lv.title}`;
    $("levelBar").style.width = lv.percent + "%";
    $("levelText").textContent = `Faltan ${lv.missing} puntos para el nivel ${lv.n + 1}`;
    $("numPoints").textContent = s.points;
    $("numStreak").textContent = s.streak;
    $("numEmblems").textContent = `${s.owned.length}/${EMBLEMS.length}`;
    const worn = emblem(s.equipped);
    $("avatarEmblem").hidden = !worn;
    if (worn) $("avatarEmblem").src = emblemImg(worn.id);

    $("missionList").innerHTML = MISSIONS.map(m => {
        const done = s.day.claimed.includes(m.id);
        return `<li class="${done ? "done" : ""}"><span>${done ? "✅" : "⬜"} ${m.text} (${Math.min(m.value(s), m.goal)}/${m.goal})</span><em>+${m.reward}</em></li>`;
    }).join("");
    $("chestBtn").disabled = s.day.chest;
    $("chestBtn").textContent = s.day.chest ? "Vuelve mañana por otro cofre" : "🎁 Abrir cofre diario";
    $("statList").innerHTML = [
        ["Páginas leídas", s.total.pages], ["Capítulos terminados", s.total.chapters],
        ["Mangas distintos", s.mangas.length], ["Cofres abiertos", s.total.chests], ["Puntos ganados en total", s.earned]
    ].map(([k, v]) => `<li><span>${k}</span><em>${v}</em></li>`).join("");

    $("shopGrid").innerHTML = EMBLEMS.filter(e => e.cost).map(e => emblemCard(e, s)).join("");
    $("secretGrid").innerHTML = EMBLEMS.filter(e => !e.cost).map(e => emblemCard(e, s)).join("");
}

addEventListener("rewards", paintRewards);
$("chestBtn").onclick = () => openChest();
$("tab-emblems").onclick = (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.equip) equip(b.dataset.equip);
    if (b?.dataset.buy && confirm(`¿Canjear ${emblem(b.dataset.buy).name} por ${emblem(b.dataset.buy).cost} puntos?`)) buy(b.dataset.buy);
};
$("guestLogin").onclick = (e) => { e.stopPropagation(); window.openAuth?.(); };

// ---------- Lecturas y favoritos ----------
async function loadHistory() {
    const items = await listProgress(user);
    $("historyGrid").innerHTML = items.map(m => `
        <article class="book">
            <a href="reader.html?manga=${encodeURIComponent(m.id)}&number=${encodeURIComponent(m.chapter)}">
                <img referrerpolicy="no-referrer" src="${esc(m.image)}" alt="">
                <h3>${esc(m.title)}</h3><p>Capítulo ${esc(m.chapter)}</p>
            </a>
            <button type="button" data-drop="${esc(m.id)}" aria-label="Quitar ${esc(m.title)}">×</button>
        </article>`).join("") || "<p class='hint'>No tienes ningún manga a medias.</p>";
}
$("historyGrid").onclick = async (e) => {
    const id = e.target.dataset.drop;
    if (!id || !confirm("¿Quitar de Seguir leyendo?")) return;
    await clearProgress(user, id);
    loadHistory();
};

async function loadFavorites(ids) {
    $("favCount").textContent = `(${ids.length})`;
    const snaps = await Promise.all(ids.map(id => getDoc(doc(db, "mangas", id))));
    $("favsGrid").innerHTML = snaps.filter(s => s.exists()).map(s => {
        const m = s.data();
        return `<article class="book"><a href="manga.html?id=${s.id}"><img referrerpolicy="no-referrer" src="${esc(m.cover || m.image)}" alt=""><h3>${esc(m.title)}</h3></a></article>`;
    }).join("") || "<p class='hint'>Aún no tienes favoritos.</p>";
}

// ---------- Cuenta ----------
let newAvatar = null;
$("avatarUpload").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 250 * 1024) return alert("❌ Imagen muy pesada (límite 250 KB)");
    const reader = new FileReader();
    reader.onload = async () => {
        newAvatar = reader.result;
        $("profileAvatar").src = newAvatar;
        try { await updateDoc(doc(db, "users", user.uid), { photoURL: newAvatar }); }
        catch (err) { alert("No se pudo guardar la foto"); }
    };
    reader.readAsDataURL(file);
};
$("saveProfileBtn").onclick = async () => {
    const displayName = $("editName").value.trim();
    if (!displayName) return alert("Escribe un nombre");
    try {
        await updateDoc(doc(db, "users", user.uid), { displayName, country: $("editCountry").value });
        $("userName").textContent = displayName;
        alert("✅ Perfil actualizado");
    } catch (e) { alert("Error al guardar"); }
};
$("sendResetBtn").onclick = async () => {
    try {
        await sendPasswordResetEmail(getAuth(), user.email);
        alert("✅ Correo enviado. Revisa tu bandeja de entrada.");
    } catch (e) { alert("Error al enviar el correo: " + e.message); }
};

async function start() {
    user = await userReady;
    document.body.classList.toggle("guest", !user);
    $("guestNote").hidden = !!user;
    $("profileAvatar").src = DEFAULT_AVATAR;
    // Al iniciar sesión desde aquí se recarga para mostrar la cuenta
    if (!user) {
        $("userName").textContent = "Visitante";
        $("favsGrid").innerHTML = "<p class='hint'>Inicia sesión para guardar favoritos.</p>";
        const { onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js");
        onAuthStateChanged(getAuth(), u => { if (u) location.reload(); });
    }
    await ready;
    paintRewards();
    loadHistory().catch(console.error);
    if (!user) return;

    const snap = await getDoc(doc(db, "users", user.uid));
    const d = snap.exists() ? snap.data() : {};
    const name = d.displayName || user.displayName || "Usuario";
    $("userName").textContent = name;
    $("editName").value = name;
    $("editCountry").value = d.country || "";
    $("userEmail").textContent = user.email;
    $("profileAvatar").src = d.photoURL || user.photoURL || DEFAULT_AVATAR;
    loadFavorites(d.favorites || []).catch(console.error);
}
start();
