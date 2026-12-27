import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
  setPersistence, browserLocalPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { getFirestore, doc, getDoc, updateDoc, serverTimestamp, collection, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// 1) Bestehendes OrbitLabs-Projekt: nur für die Anmeldung
const loginConfig = {
  apiKey: "AIzaSyAlOjxvjZvwmjQ0o1aKfRb9AF05ORVFiNk",
  authDomain: "orbitlabs-12650.firebaseapp.com",
  projectId: "orbitlabs-12650",
  appId: "1:725034844631:web:dae075dfdd21b72b5a0b92"
};
// 2) Eigenes Projekt: nur für die Produktkeys
const keyConfig = {
  apiKey: "AIzaSyBRhn1IflPfQTsLkcGFG4gxK69SqkENspM",
  projectId: "zos-key",
  appId: "1:792514406051:web:579ba03817cbbea27dc116"
};

const loginApp = initializeApp(loginConfig);
const auth = getAuth(loginApp);
const accountDb = getFirestore(loginApp); // Keys pro Konto
const db = getFirestore(initializeApp(keyConfig, "keys"));
const $ = id => document.getElementById(id);
// Key aus einem Link wie .../key/#ORBIT-XXXX-XXXX-XXXX
const linkKey = location.hash.slice(1).toUpperCase().match(/^ORBIT(-[A-Z0-9]{4}){3}$/)?.[0];
let redeemed = "";
const say = text => $("msg").textContent = text;

function show(view) {
  for (const id of ["loginView", "keyView", "downloadView"]) $(id).hidden = id !== view;
  $("logout").hidden = view === "loginView";
}

onAuthStateChanged(auth, user => {
  say("");
  $("download").removeAttribute("href");
  $("key").value = "";
  show(user ? "keyView" : "loginView");
  $("who").hidden = !user;
  $("who").textContent = user ? "Angemeldet als " + user.email : "";
  $("password").value = "";
  $("changepw").hidden = !user;
  document.body.classList.toggle("dash", !!user);
  loadKeys(user);
  if (user && linkKey) $("key").value = linkKey;

});

const errors = {
  "auth/email-already-in-use": "Für diese E-Mail gibt es schon ein Konto.",
  "auth/invalid-credential": "E-Mail oder Passwort ist falsch.",
  "auth/invalid-email": "Diese E-Mail-Adresse ist ungültig.",
  "auth/weak-password": "Das Passwort ist zu schwach.",
  "auth/too-many-requests": "Zu viele Versuche. Bitte warte kurz.",
  "auth/network-request-failed": "Keine Internetverbindung."
};

async function run(action, errorText) {
  say("");
  document.querySelectorAll("button").forEach(b => b.disabled = true);
  try { await action(); }
  catch (e) { say(errors[e.code] || errorText + " (" + e.code + ")"); }
  finally { document.querySelectorAll("button").forEach(b => b.disabled = false); }
}

let creating = false;
function setMode(create) {
  creating = create;
  say("");
  $("repeatLabel").hidden = !create;
  $("repeat").disabled = !create;
  $("repeat").required = create;
  $("repeat").value = "";
  $("reset").hidden = create;
  $("password").autocomplete = create ? "new-password" : "current-password";
  $("submit").textContent = create ? "Konto erstellen" : "Anmelden";
  $("toggle").textContent = create ? "Ich habe schon ein Konto" : "Neues Konto erstellen";
}
$("toggle").onclick = () => setMode(!creating);

$("loginView").onsubmit = e => {
  e.preventDefault();
  const email = $("email").value, password = $("password").value;
  if (creating && password !== $("repeat").value) return say("Die Passwörter stimmen nicht überein.");
  if (creating) {
    run(async () => {
      await keep();
      await createUserWithEmailAndPassword(auth, email, password);
      setMode(false);
    }, "Konto konnte nicht erstellt werden. Vielleicht gibt es die E-Mail schon.");
  } else {
    run(async () => { await keep(); await signInWithEmailAndPassword(auth, email, password); },
        "Anmeldung fehlgeschlagen. Prüfe E-Mail und Passwort.");
  }
};
$("reset").onclick = () => {
  if (!$("email").value) return say("Gib zuerst deine E-Mail ein.");
  run(async () => {
    await sendPasswordResetEmail(auth, $("email").value);
    say("Falls das Konto existiert, wurde eine E-Mail gesendet.");
  }, "E-Mail konnte nicht gesendet werden.");
};
$("logout").onclick = () => signOut(auth);

$("keyView").onsubmit = e => {
  e.preventDefault();
  const key = $("key").value.trim().toUpperCase();
  if (!/^[A-Z0-9-]{8,40}$/.test(key)) return say("So sieht kein gültiger Key aus.");
  if (!confirm("Diesen Key jetzt einlösen? Das geht nur ein einziges Mal.")) return;
  run(async () => {
    const uid = auth.currentUser.uid;
    const ref = doc(db, "keys", key);
    try {
      // Zuerst verbrauchen: die Regeln erlauben das nur einmal
      await updateDoc(ref, { usedBy: uid, usedAt: serverTimestamp() });
    } catch (e) {
      if (e.code === "permission-denied" || e.code === "not-found") return say("Key ungültig oder schon benutzt.");
      throw e;
    }
    const snap = await getDoc(ref);
    $("download").href = snap.data().url;
    show("downloadView");
    redeemed = `Z-OS – Einlösebestätigung\nKey: ${key}\nKonto: ${auth.currentUser.email}\nDatum: ${new Date().toLocaleString("de-AT")}\n`;
    // Erst im Browser vormerken, damit das Speichern nachgeholt werden kann
    try { localStorage.setItem("pending:" + uid, JSON.stringify({ key, url: snap.data().url })); } catch {}try { localStorage.setItem("pending:" + uid, key); } catch {}
    await loadKeys(auth.currentUser);
  }, "Key konnte nicht geprüft werden.");
};

$("showpw").onchange = () => {
  for (const id of ["password", "repeat"]) $(id).type = $("showpw").checked ? "text" : "password";
};
// Bindestriche beim Tippen und Einfügen automatisch setzen
$("key").oninput = () => {
  const raw = $("key").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  $("key").value = raw.startsWith("ORBIT")
    ? ["ORBIT", ...(raw.slice(5, 17).match(/.{1,4}/g) || [])].join("-")
    : $("key").value.toUpperCase();
};

const keep = () => setPersistence(auth, $("remember").checked ? browserLocalPersistence : browserSessionPersistence);

$("changepw").onclick = () => run(async () => {
  await sendPasswordResetEmail(auth, auth.currentUser.email);
  say("Wir haben dir eine E-Mail zum Ändern des Passworts geschickt.");
}, "E-Mail konnte nicht gesendet werden.");

$("receipt").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([redeemed], { type: "text/plain" }));
  a.download = "Z-OS-Bestaetigung.txt";
  a.click();
  URL.revokeObjectURL(a.href);
};

$("password").addEventListener("keyup", e => $("caps").hidden = !e.getModifierState?.("CapsLock"));
$("password").addEventListener("input", () => {
  const p = $("password").value;
  const score = [p.length >= 8, /[a-z]/.test(p) && /[A-Z]/.test(p), /\d/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
  $("strengthBox").hidden = !creating || !p;
  $("strength").value = score;
  $("strengthText").textContent = " Passwort: " + ["sehr schwach", "schwach", "mittel", "gut", "stark"][score];
});

const online = () => $("offline").hidden = navigator.onLine;
addEventListener("online", online);
addEventListener("offline", online);
online();

const setTheme = light => document.body.classList.toggle("light", light);
try { setTheme(localStorage.getItem("theme") === "light"); } catch {}
$("theme").onclick = () => {
  const light = !document.body.classList.contains("light");
  setTheme(light);
  try { localStorage.setItem("theme", light ? "light" : "dark"); } catch {}
};

// Nach 15 Minuten ohne Eingabe abmelden
let idle;
const resetIdle = () => {
  clearTimeout(idle);
  idle = setTimeout(() => { if (auth.currentUser) signOut(auth); }, 15 * 60 * 1000);
};
for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, resetIdle);
resetIdle();

async function loadKeys(user) {
  $("mykeys").hidden = true;
  $("keylist").textContent = "";
  if (!user) return;
  try {
    const raw = localStorage.getItem("pending:" + user.uid);
    if (raw) {
      // Ältere Versionen haben nur den Key als Text vorgemerkt
      const pending = raw.startsWith("{") ? JSON.parse(raw) : { key: raw };
      const ref = doc(accountDb, "zosKeys", user.uid, "keys", pending.key);
      if (!(await getDoc(ref)).exists()) await setDoc(ref, { ...pending, date: serverTimestamp() });
      localStorage.removeItem("pending:" + user.uid);
    }
  } catch (e) {
    say("Key noch nicht im Konto gespeichert (" + (e.code || e.name) + "). Wird beim nächsten Laden erneut versucht.");
  }
  try {
    const snap = await getDocs(collection(accountDb, "zosKeys", user.uid, "keys"));
    if (auth.currentUser?.uid !== user.uid) return;
    $("keylist").textContent = "";
    snap.forEach(d => $("keylist").append(entry(d.id, d.data())));
    $("mykeys").hidden = false;
  } catch (e) {
    console.error(e);
    say("Deine gespeicherten Keys konnten nicht geladen werden. Fehlercode: " + (e.code || e.message));
  }
}

// Ein Eintrag im Dashboard: Download ohne den Key erneut einzulösen
function entry(key, data) {
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text, className: cls || "" });
  const item = el("li", "");
  const date = data.date?.toDate().toLocaleDateString("de-AT") ?? "";
  item.append(el("strong", "Z-OS"), el("code", key), el("small", "Eingelöst am " + date));
  if (data.gesperrt) {
    item.append(el("strong", "⛔ Gesperrt"));
    return item;
  }
  // Alte Einträge ohne eigenen Link führen zum neuesten GitHub-Release
  const saved = data.url?.startsWith("https://") && !data.url.includes("example.com");
  const link = el("a", "⬇ Neu herunterladen", "button");
  link.href = saved ? data.url : "https://github.com/OrbitLabs-Software/key/releases/latest";
  link.rel = "noopener";
  item.append(link);
  const copy = el("button", "Key kopieren", "link");
  copy.type = "button";
  copy.onclick = () => navigator.clipboard.writeText(key).then(() => say("Key kopiert."), () => say("Kopieren nicht möglich."));
  item.append(copy);
  return item;
}
