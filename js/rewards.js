// Puntos de tinta, misiones diarias y emblemas.
// Visitante: se guarda en el navegador. Registrado: en users/{uid}.rewards (lo del visitante se traspasa).
import { db } from "./firebase.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const LOCAL_KEY = "m4a_rewards";
const PAGE_CAP = 100; // páginas que dan puntos cada día

export const EMBLEMS = [
    // Se canjean con puntos
    { id: "brote", name: "Brote Lector", tier: "comun", cost: 100 },
    { id: "onigiri", name: "Grulla de la Suerte", tier: "comun", cost: 100 },
    { id: "gato", name: "Gato de Biblioteca", tier: "comun", cost: 150 },
    { id: "ramen", name: "Noche Nevada", tier: "comun", cost: 150 },
    { id: "katana", name: "Filo del Samurái", tier: "raro", cost: 300 },
    { id: "sakura", name: "Sakura", tier: "raro", cost: 300 },
    { id: "zorro", name: "Fuegos del Zorro", tier: "raro", cost: 450 },
    { id: "ola", name: "Gran Ola", tier: "raro", cost: 450 },
    { id: "oni", name: "Oni Azul", tier: "epico", cost: 700 },
    { id: "rayo", name: "Dios del Trueno", tier: "epico", cost: 900 },
    { id: "dragon", name: "Dragón de Tinta", tier: "legendario", cost: 1500 },
    { id: "corona", name: "Fénix Imperial", tier: "legendario", cost: 2500 },
    // Secretos: se descubren jugando
    { id: "s-primero", name: "Primer Capítulo", tier: "secreto", hint: "Termina un capítulo", test: s => s.total.chapters >= 1 },
    { id: "s-devorador", name: "Devorador", tier: "secreto", hint: "Lee 500 páginas", test: s => s.total.pages >= 500 },
    { id: "s-explorador", name: "Explorador", tier: "secreto", hint: "Termina capítulos de 10 mangas distintos", test: s => s.mangas.length >= 10 },
    { id: "s-constante", name: "Constante", tier: "secreto", hint: "Entra 7 días seguidos", test: s => s.streak >= 7 },
    { id: "s-leyenda", name: "Leyenda Viva", tier: "secreto", hint: "Entra 30 días seguidos", test: s => s.streak >= 30 },
    { id: "s-cofres", name: "Cazatesoros", tier: "secreto", hint: "Abre 15 cofres diarios", test: s => s.total.chests >= 15 }
];
export const emblem = (id) => EMBLEMS.find(e => e.id === id);
// Las imágenes están en assets/emblems (ver CREDITOS.md)
export const emblemImg = (id) => new URL(`../assets/emblems/${id}.webp`, import.meta.url).href;

export const MISSIONS = [
    { id: "pages", text: "Lee 10 páginas", goal: 10, reward: 20, value: s => s.day.pages },
    { id: "chapter", text: "Termina un capítulo", goal: 1, reward: 20, value: s => s.day.chapters },
    { id: "fav", text: "Guarda un favorito", goal: 1, reward: 15, value: s => s.day.favs }
];

const TITLES = ["Novato", "Aprendiz", "Lector", "Otaku", "Veterano", "Sensei", "Maestro", "Leyenda"];
export function level(s) {
    const n = Math.floor(Math.sqrt(s.earned / 60)) + 1;
    const from = 60 * (n - 1) ** 2, to = 60 * n ** 2;
    return { n, title: TITLES[Math.min(TITLES.length - 1, Math.floor((n - 1) / 2))], percent: Math.round((s.earned - from) / (to - from) * 100), missing: to - s.earned };
}

const dayKey = (offset = 0) => {
    const d = new Date(Date.now() + offset * 864e5);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

function normalize(raw) {
    const s = {
        points: 0, earned: 0, owned: [], equipped: "", streak: 0, lastDay: "", mangas: [], done: [],
        ...raw
    };
    s.total = { pages: 0, chapters: 0, chests: 0, ...s.total };
    if (s.day?.d !== dayKey()) s.day = { d: dayKey(), pages: 0, chapters: 0, favs: 0, chest: false, claimed: [] };
    return s;
}

let user = null, state = null;
let resolveReady;
export const ready = new Promise(r => resolveReady = r);
export const getState = () => state;
export const getUser = () => user;

function readLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch (e) { return null; }
}

// Aplica un cambio, reparte misiones y logros, guarda y avisa
function apply(s, change, notes) {
    const give = (n, text) => { s.points += n; s.earned += n; notes.push({ text: `+${n} · ${text}` }); };
    change(s, give, notes);
    MISSIONS.forEach(m => {
        if (!s.day.claimed.includes(m.id) && m.value(s) >= m.goal) {
            s.day.claimed.push(m.id);
            give(m.reward, `Misión: ${m.text}`);
        }
    });
    EMBLEMS.filter(e => e.test && !s.owned.includes(e.id) && e.test(s)).forEach(e => {
        s.owned.push(e.id);
        notes.push({ text: `Emblema descubierto: ${e.name}`, big: true, image: emblemImg(e.id) });
    });
}

let queue = Promise.resolve();
function mutate(change) {
    const run = async () => {
        await ready;
        let notes = [];
        if (user) {
            const ref = doc(db, "users", user.uid);
            await runTransaction(db, async (tx) => {
                const snap = await tx.get(ref);
                if (!snap.exists()) return;
                notes = [];
                const s = normalize(snap.data().rewards || readLocal() || {});
                apply(s, change, notes);
                tx.update(ref, { rewards: s });
                state = s;
            });
            localStorage.removeItem(LOCAL_KEY);
        } else {
            const s = normalize(readLocal() || {});
            apply(s, change, notes);
            localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
            state = s;
        }
        dispatchEvent(new CustomEvent("rewards"));
        notes.forEach(toast);
    };
    queue = queue.then(run).catch(e => console.error("Puntos:", e));
    return queue;
}

const checkIn = () => mutate((s, give) => {
    if (s.lastDay === dayKey()) return;
    s.streak = s.lastDay === dayKey(-1) ? s.streak + 1 : 1;
    s.lastDay = dayKey();
    give(10 + Math.min((s.streak - 1) * 5, 40), `Visita diaria (racha ${s.streak})`);
});

export const recordPages = (count) => mutate((s, give) => {
    const paid = Math.max(0, Math.min(count, PAGE_CAP - s.day.pages));
    s.day.pages += count;
    s.total.pages += count;
    if (paid) give(paid, paid === 1 ? "página leída" : "páginas leídas");
});

export const recordChapter = (mangaId, number) => mutate((s, give) => {
    const key = `${mangaId}:${number}`;
    if (s.done.includes(key)) return;
    s.done = [...s.done, key].slice(-600);
    s.day.chapters++;
    s.total.chapters++;
    give(15, "Capítulo terminado");
    if (!s.mangas.includes(mangaId)) {
        s.mangas = [...s.mangas, mangaId].slice(-500);
        give(20, "Manga nuevo");
    }
});

export const openChest = () => mutate((s, give) => {
    if (s.day.chest) return;
    s.day.chest = true;
    s.total.chests++;
    give(10 + Math.floor(Math.random() * 41), "Cofre diario");
});

export const buy = (id) => mutate((s, give, notes) => {
    const e = emblem(id);
    if (!user || !e?.cost || s.owned.includes(id) || s.points < e.cost) return;
    s.points -= e.cost;
    s.owned.push(id);
    s.equipped = id;
    notes.push({ text: `¡Conseguiste ${e.name}!`, big: true, image: emblemImg(e.id) });
});

export const equip = (id) => mutate((s) => { if (s.owned.includes(id)) s.equipped = id; });

// ---------- Avisos ----------
function toast({ text, big, image }) {
    let box = document.getElementById("m4aToasts");
    if (!box) {
        box = Object.assign(document.createElement("div"), { id: "m4aToasts" });
        box.setAttribute("role", "status");
        document.body.appendChild(box);
    }
    const t = Object.assign(document.createElement("div"), { className: "m4a-toast" + (big ? " big" : ""), textContent: text });
    if (image) t.prepend(Object.assign(document.createElement("img"), { src: image, alt: "" }));
    box.appendChild(t);
    setTimeout(() => t.remove(), big ? 5000 : 3000);
}

// ---------- Inicio ----------
onAuthStateChanged(getAuth(), (u) => {
    user = u;
    resolveReady();
    // Un usuario recién registrado puede tardar un momento en tener su documento
    setTimeout(checkIn, 800);
});

// Favoritos: el botón lo maneja cada ficha; aquí solo se comprueba el resultado
document.addEventListener("click", (e) => {
    if (!e.target.closest("#favBtn")) return;
    setTimeout(() => {
        if (document.querySelector("#favBtn.is-fav")) mutate(s => { s.day.favs = 1; });
    }, 1500);
});
