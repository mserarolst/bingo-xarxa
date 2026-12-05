#!/usr/bin/env bash
# Crea un projecte de Firebase NOU i GRATUÏT (pla Spark) per al Bingo Solidari
# i deixa l'aplicació configurada:
#   1. inicia sessió amb el teu compte de Google (s'obre el navegador)
#   2. crea el projecte i una app web
#   3. escriu les credencials a .env.local (l'antic es guarda a .env.local.bak)
#   4. crea la base de dades Firestore a Europa
#   5. publica les regles de firestore.rules (no caduquen)
#
# Ús:  ./scripts/setup-firebase.sh                 (nom de projecte automàtic)
#      ./scripts/setup-firebase.sh bingo-fedac-2026 (nom triat: 6-30 caràcters, minúscules, números i guions)

set -euo pipefail
cd "$(dirname "$0")/.."

FB="npx -y firebase-tools@latest"
LOCATION="${LOCATION:-europe-west1}"

green() { printf "\033[32m%s\033[0m\n" "$1"; }
red()   { printf "\033[31m%s\033[0m\n" "$1"; }
step()  { printf "\n\033[1m→ %s\033[0m\n" "$1"; }

if ! command -v node >/dev/null 2>&1; then
  red "✗ Cal Node.js (https://nodejs.org)."
  exit 1
fi

PROJECT_ID="${1:-bingo-solidari-$(LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | head -c 6)}"
if ! [[ "$PROJECT_ID" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]]; then
  red "✗ Nom de projecte no vàlid: $PROJECT_ID (6-30 caràcters, minúscules, números i guions; ha de començar per lletra)."
  exit 1
fi

# Extreu un camp d'una resposta --json de firebase-tools
json_field() {
  node -e '
    let s = require("fs").readFileSync(0, "utf8");
    s = s.slice(s.indexOf("{"));
    const find = (o, k) => {
      if (!o || typeof o !== "object") return undefined;
      if (k in o) return o[k];
      for (const v of Object.values(o)) { const r = find(v, k); if (r !== undefined) return r; }
    };
    const v = find(JSON.parse(s), process.argv[1]);
    if (v === undefined) process.exit(1);
    process.stdout.write(typeof v === "string" ? v : JSON.stringify(v));
  ' "$1"
}

step "1/5 Inici de sessió a Firebase (s'obrirà el navegador si cal)"
$FB login

step "2/5 Creant el projecte \"$PROJECT_ID\" (pla gratuït Spark)"
if ! $FB projects:create "$PROJECT_ID" --display-name "Bingo Solidari"; then
  red "✗ No s'ha pogut crear el projecte."
  echo "  Si és el primer cop que fas servir Firebase amb aquest compte, entra a"
  echo "  https://console.firebase.google.com, accepta les condicions i torna a executar l'script."
  echo "  Si el nom ja existeix, prova amb un altre: ./scripts/setup-firebase.sh un-altre-nom"
  exit 1
fi

step "3/5 Creant l'app web i desant les credencials a .env.local"
APP_JSON=$($FB apps:create WEB "Bingo Solidari" --project "$PROJECT_ID" --json)
APP_ID=$(printf '%s' "$APP_JSON" | json_field appId)
CFG_JSON=$($FB apps:sdkconfig WEB "$APP_ID" --project "$PROJECT_ID" --json)

if [[ -f .env.local ]]; then
  cp .env.local .env.local.bak
  echo "  (l'antic .env.local s'ha guardat com a .env.local.bak)"
fi
{
  echo "# Generat per scripts/setup-firebase.sh — projecte $PROJECT_ID"
  echo "NEXT_PUBLIC_FIREBASE_API_KEY=$(printf '%s' "$CFG_JSON" | json_field apiKey)"
  echo "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$(printf '%s' "$CFG_JSON" | json_field authDomain)"
  echo "NEXT_PUBLIC_FIREBASE_PROJECT_ID=$(printf '%s' "$CFG_JSON" | json_field projectId)"
  echo "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=$(printf '%s' "$CFG_JSON" | json_field storageBucket || true)"
  echo "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=$(printf '%s' "$CFG_JSON" | json_field messagingSenderId)"
  echo "NEXT_PUBLIC_FIREBASE_APP_ID=$(printf '%s' "$CFG_JSON" | json_field appId)"
} > .env.local
printf '{\n  "projects": {\n    "default": "%s"\n  }\n}\n' "$PROJECT_ID" > .firebaserc
green "✓ .env.local actualitzat"

step "4/5 Creant la base de dades Firestore ($LOCATION)"
$FB firestore:databases:create "(default)" --location "$LOCATION" --project "$PROJECT_ID"

step "5/5 Publicant les regles de seguretat (firestore.rules)"
for i in 1 2 3 4 5; do
  if $FB deploy --only firestore:rules --project "$PROJECT_ID"; then break; fi
  if (( i == 5 )); then
    red "✗ No s'han pogut publicar les regles. Torna-ho a provar amb:"
    echo "  npx firebase-tools deploy --only firestore:rules --project $PROJECT_ID"
    exit 1
  fi
  echo "  La base de dades encara s'està preparant; ho torno a provar d'aquí 10 s..."
  sleep 10
done

echo
green "✓ Tot a punt! Projecte: $PROJECT_ID"
echo "  Consola: https://console.firebase.google.com/project/$PROJECT_ID/firestore"
echo "  Ara engega l'app amb: ./start-local.sh"
echo "  Recorda tornar a crear els packs de regals des de /admin (la base de dades és nova)."
echo "  Si publiques a Vercel, copia les variables de .env.local a la configuració del projecte."
