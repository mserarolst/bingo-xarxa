# Instruccions per configurar Firebase

Per fer funcionar aquesta aplicació, necessites configurar Firebase.

## ⚡ Opció ràpida: script automàtic (recomanat)

Crea un projecte nou i gratuït (pla Spark), escriu `.env.local` i publica les regles de `firestore.rules`:

```bash
./scripts/setup-firebase.sh                  # nom de projecte automàtic
./scripts/setup-firebase.sh bingo-fedac-2026  # o amb un nom triat
```

Només cal un compte de Google. Si és el primer cop que fas servir Firebase, entra abans a
https://console.firebase.google.com i accepta les condicions.

Si ja tens un projecte i només falla per permisos (les regles del "mode test" caduquen als 30 dies),
n'hi ha prou amb publicar les regles permanents:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project EL_TEU_PROJECT_ID
```

O copia el contingut de `firestore.rules` a Firebase Console > Firestore > Rules.

---

## Opció manual

Segueix aquests passos:

## 1. Crear un projecte Firebase

1. Ves a https://console.firebase.google.com/
2. Clica "Afegir projecte" o "Add project"
3. Dona-li un nom (per exemple: "bingo-escola")
4. Segueix els passos fins crear el projecte

## 2. Afegir una aplicació web

1. A la pàgina del projecte, clica la icona "</>" (Web)
2. Registra l'aplicació amb un nom (per exemple: "Bingo Solidari")
3. NO cal activar Firebase Hosting ara
4. Clica "Registrar app"

## 3. Copiar les credencials

Veuràs un codi com aquest:

```javascript
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "bingo-escola.firebaseapp.com",
  projectId: "bingo-escola",
  storageBucket: "bingo-escola.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
```

Copia aquests valors al fitxer `.env.local` del projecte.

## 4. Activar Firestore Database

1. Al menú lateral, ves a "Build" > "Firestore Database"
2. Clica "Create database"
3. Selecciona la ubicació (per exemple: "europe-west1" per Europa)
4. Tria mode "Start in test mode" per començar

**IMPORTANT**: El mode test permet accés complet durant 30 dies. Per a producció, configura regles de seguretat adequades.

### Regles de seguretat recomanades

Després de crear la base de dades, ves a la pestanya "Rules" i pots usar aquestes regles:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Permet llegir a tothom, però només escriure des de localhost o el teu domini
    match /packs/{packId} {
      allow read: if true;
      allow write: if request.auth != null || 
                     request.headers.origin.matches('http://localhost.*') ||
                     request.headers.origin == 'https://el-teu-domini.vercel.app';
    }
    // Bingo virtual: document bingo/current amb les boles extretes
    match /bingo/{docId} {
      allow read: if true;
      allow write: if true;
    }
  }
}
```

O si prefereixes que qualsevol pugui editar (menys segur però més simple):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```

## 5. Verificar que funciona

Després de configurar tot:

1. Executa `npm run dev`
2. Obre http://localhost:3000
3. Ves a http://localhost:3000/admin
4. Afegeix un pack de prova
5. Torna a la pàgina principal i hauries de veure el pack

Si hi ha errors, revisa:
- Les variables d'entorn al `.env.local`
- Que Firestore estigui activat
- La consola del navegador per veure errors específics

## Quina virtual (1-90)

- **Pantalla pública**: `/quina` — es refresca sola en temps real (Firestore `onSnapshot`).
- **Presentador**: `/admin/quina` — botó **Treure bola** (o tecla Espai), desfer l'última bola i començar partida nova.
- L'estat es guarda al document `bingo/current` (`drawn: number[]`). Recorda afegir la regla `match /bingo/{docId}` de més amunt, o la pàgina mostrarà "Missing or insufficient permissions".
