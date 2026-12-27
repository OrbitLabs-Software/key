import csv, html, webbrowser
from pathlib import Path
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

ordner = Path(__file__).parent

def main():
    cred = service_account.Credentials.from_service_account_file(
        str(ordner / "serviceAccount.json"), scopes=["https://www.googleapis.com/auth/datastore"])
    session = AuthorizedSession(cred)
    url = "https://firestore.googleapis.com/v1/projects/zos-key/databases/(default)/documents/keys"
    frei, benutzt, seite = [], [], None
    while True:
        r = session.get(url, params={"pageSize": 300, "pageToken": seite}, timeout=60)
        r.raise_for_status()
        antwort = r.json()
        for d in antwort.get("documents", []):
            key = d["name"].rsplit("/", 1)[1]
            f = d.get("fields", {})
            wer = f.get("usedBy", {}).get("stringValue", "")
            if wer:
                benutzt.append((f.get("usedAt", {}).get("timestampValue", "")[:10], key, wer,
                                "ja" if "device" in f else "nein"))
            else:
                frei.append(key)
        seite = antwort.get("nextPageToken")
        if not seite:
            break
    with (ordner / "freie_keys.csv").open("w", newline="", encoding="utf-8") as datei:
        csv.writer(datei).writerows([["key"]] + [[k] for k in frei])
    zeilen = "".join("<tr>" + "".join(f"<td>{html.escape(w)}</td>" for w in z) + "</tr>"
                     for z in sorted(benutzt, reverse=True))
    bericht = ordner / "uebersicht.html"
    bericht.write_text(f"""<!doctype html><meta charset="utf-8"><title>Z-OS Keys</title>
<style>body{{font:16px system-ui;background:#04050d;color:#eef;padding:30px}}b{{font-size:2rem}}td,th{{padding:8px 14px;border-bottom:1px solid #334;text-align:left}}</style>
<h1>Z-OS Keys</h1><p><b>{len(benutzt)}</b> eingelöst &nbsp; <b>{len(frei)}</b> frei</p>
<table><tr><th>Datum (UTC)</th><th>Key</th><th>Nutzer-ID</th><th>Aktiviert</th></tr>{zeilen}</table>""", encoding="utf-8")
    webbrowser.open(bericht.as_uri())

try:
    main()
except Exception as e:
    print("Fehler:", e)
    input("Enter zum Schließen ...")
