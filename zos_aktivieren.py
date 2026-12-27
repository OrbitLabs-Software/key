#!/usr/bin/env python3
"""Z-OS Aktivierung. Aufruf: sudo python3 zos_aktivieren.py [--pruefen]"""
import hashlib, json, sys, urllib.error, urllib.request
from pathlib import Path

API_KEY = "AIzaSyBRhn1IflPfQTsLkcGFG4gxK69SqkENspM"  # öffentlicher Web-Schlüssel von zos-key
BASIS = "https://firestore.googleapis.com/v1/projects/zos-key/databases/(default)/documents/keys/"
LIZENZ = Path("/etc/zos/lizenz.json")

def geraet():
    mid = Path("/etc/machine-id").read_text().strip()
    return hashlib.sha256(("zos:" + mid).encode()).hexdigest()

def aktiviert():
    try:
        return json.loads(LIZENZ.read_text())["geraet"] == geraet()
    except (OSError, ValueError, KeyError):
        return False

def aktivieren(key):
    url = f"{BASIS}{key}?updateMask.fieldPaths=device&currentDocument.exists=true&key={API_KEY}"
    daten = json.dumps({"fields": {"device": {"stringValue": geraet()}}}).encode()
    anfrage = urllib.request.Request(url, daten, {"Content-Type": "application/json"}, method="PATCH")
    urllib.request.urlopen(anfrage, timeout=20).close()
    LIZENZ.parent.mkdir(parents=True, exist_ok=True)
    LIZENZ.write_text(json.dumps({"key": key, "geraet": geraet()}))

def main():
    if aktiviert():
        print("Z-OS ist aktiviert.")
        return 0
    if "--pruefen" in sys.argv:
        print("Z-OS ist nicht aktiviert.")
        return 1
    for _ in range(3):
        key = input("Produktkey: ").strip().upper()
        if not key or not all(c.isalnum() or c == "-" for c in key):
            print("Ungültige Eingabe.")
            continue
        try:
            aktivieren(key)
            print("Z-OS wurde aktiviert.")
            return 0
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                print("Key ungültig, noch nicht auf der Webseite eingelöst oder auf einem anderen Gerät aktiv.")
            else:
                print("Serverfehler:", e.code)
        except urllib.error.URLError:
            print("Keine Internetverbindung.")
        except PermissionError:
            print("Bitte mit sudo starten.")
            return 1
    return 1

if __name__ == "__main__":
    sys.exit(main())
