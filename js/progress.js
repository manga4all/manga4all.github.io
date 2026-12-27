// "Seguir leyendo": un solo manga para visitantes, todos los que quiera para usuarios registrados
import { db } from "./firebase.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, updateDoc, deleteField } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const LOCAL_KEY = "manga_last_seen"; // visitante: se reemplaza al empezar otro manga

// Se resuelve cuando Firebase ya sabe si hay una sesión iniciada
export const userReady = new Promise(resolve => {
    const off = onAuthStateChanged(getAuth(), user => { off(); resolve(user); });
});

function readLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch (e) { return null; }
}

export async function listProgress(user) {
    if (!user) {
        const item = readLocal();
        return item ? [item] : [];
    }
    const snap = await getDoc(doc(db, "users", user.uid));
    const history = snap.exists() ? (snap.data().readingHistory || {}) : {};
    return Object.values(history).sort((a, b) => b.time - a.time);
}

export async function getProgress(user, mangaId) {
    return (await listProgress(user)).find(p => p.id === mangaId) || null;
}

export async function saveProgress(user, info) {
    if (!user) return localStorage.setItem(LOCAL_KEY, JSON.stringify(info));
    await updateDoc(doc(db, "users", user.uid), { ["readingHistory." + info.id]: info });
}

export async function clearProgress(user, mangaId) {
    if (!user) {
        if (readLocal()?.id === mangaId) localStorage.removeItem(LOCAL_KEY);
        return;
    }
    await updateDoc(doc(db, "users", user.uid), { ["readingHistory." + mangaId]: deleteField() });
}
