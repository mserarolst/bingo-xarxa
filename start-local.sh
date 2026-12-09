#!/usr/bin/env bash
# Engega la Quina Solidària en local.
# Ús:  ./start-local.sh            (mode desenvolupament)
#      ./start-local.sh --prod     (compila i engega en mode producció, més fluid per a l'acte)
#      PORT=4000 ./start-local.sh  (canviar el port)
#      NO_OPEN=1 ./start-local.sh  (no obrir el navegador)

set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-3000}"
MODE="dev"
[[ "${1:-}" == "--prod" ]] && MODE="prod"

green() { printf "\033[32m%s\033[0m\n" "$1"; }
red()   { printf "\033[31m%s\033[0m\n" "$1"; }

# 1. Node.js
if ! command -v node >/dev/null 2>&1; then
  red "✗ No s'ha trobat Node.js. Instal·la'l des de https://nodejs.org (versió 20 o superior)."
  exit 1
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if (( NODE_MAJOR < 20 )); then
  red "✗ Cal Node.js 20 o superior (tens $(node -v))."
  exit 1
fi
green "✓ Node.js $(node -v)"

# 2. Variables d'entorn de Firebase
if [[ ! -f .env.local ]]; then
  red "✗ Falta el fitxer .env.local amb les credencials de Firebase. Mira FIREBASE_SETUP.md."
  exit 1
fi
for VAR in NEXT_PUBLIC_FIREBASE_API_KEY NEXT_PUBLIC_FIREBASE_PROJECT_ID NEXT_PUBLIC_FIREBASE_APP_ID; do
  if ! grep -qE "^${VAR}=.+" .env.local; then
    red "✗ La variable ${VAR} no està definida a .env.local."
    exit 1
  fi
done
green "✓ Configuració de Firebase trobada"

# 3. Dependències (només si falten o han canviat)
if [[ ! -d node_modules || package-lock.json -nt node_modules/.package-lock.json ]]; then
  echo "→ Instal·lant dependències..."
  npm install
fi
green "✓ Dependències a punt"

# 4. Port lliure
if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  red "✗ El port $PORT ja està en ús. Prova amb: PORT=3001 ./start-local.sh"
  exit 1
fi

URL="http://localhost:$PORT"
echo
green "Quina Solidària"
echo "  Pantalla pública:   $URL/quina"
echo "  Presentador:        $URL/admin/quina"
echo "  Packs de regals:    $URL"
echo "  Administració:      $URL/admin"
echo
echo "  Prem Ctrl+C per aturar-lo."
echo

# 5. Obre el navegador quan el servidor respongui
[[ -z "${NO_OPEN:-}" ]] && (
  for _ in $(seq 1 180); do
    if curl -s -o /dev/null "$URL"; then
      if command -v open >/dev/null 2>&1; then
        open "$URL/admin/quina"
        open "$URL/quina"
      elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL/admin/quina"
        xdg-open "$URL/quina"
      fi
      break
    fi
    sleep 1
  done
) &

# 6. Engega
if [[ "$MODE" == "prod" ]]; then
  echo "→ Compilant per a producció..."
  npm run build
  exec npx next start -p "$PORT"
else
  exec npx next dev -p "$PORT"
fi
