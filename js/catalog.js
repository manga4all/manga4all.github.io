// Catálogo compartido: lee los mangas una vez y los reutiliza durante 10 minutos
import { db, collection, getDocs } from "./firebase.js";

const KEY = "m4a_catalog_v1";
const TTL = 10 * 60 * 1000;

export async function getCatalog() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY));
        if (saved && Date.now() - saved.at < TTL) return saved.items;
    } catch (e) {}

    const snap = await getDocs(collection(db, "mangas"));
    const items = snap.docs.map(d => {
        const m = d.data();
        const genres = Array.isArray(m.genres) ? m.genres : String(m.genres || "").split(",");
        return {
            id: d.id,
            title: m.title || "Sin título",
            cover: m.cover || "",
            description: m.description || "",
            genres: genres.map(g => g.trim()).filter(Boolean),
            createdAt: m.createdAt?.seconds || 0
        };
    });
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), items })); } catch (e) {}
    return items;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const slug = (t) => t.toLowerCase().trim()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 -]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
