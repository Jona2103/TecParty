# TecParty — Plataforma Social de Eventos Universitarios

**Spec de construcción para Claude Code** · Proyecto final · Laboratorio de Servicios Web · ITT 2026

> Este documento es un prompt-spec autosuficiente. Léelo de principio a fin **antes** de generar código. Sigue el orden de construcción de la Sección 9. No omitas pasos, no inventes funcionalidades fuera de scope, y respeta los puertos / nombres de servicios exactamente como están definidos.

---

## 0. Resumen del proyecto

| Campo | Valor |
|---|---|
| **Escenario** | Los estudiantes quieren enterarse de eventos, fiestas y actividades sociales cerca de ellos sin depender solo de Instagram o WhatsApp. |
| **Objetivo** | Crear una plataforma social de eventos universitarios. |
| **Funciones elegidas** | (1) Creación de eventos · (2) Confirmación de asistencia (RSVP) |
| **API de eventos** | **REST** (CRUD tradicional) |
| **API de RSVP** | **GraphQL** (queries + mutations) |
| **Auth** | JWT verificado por el API Gateway delegando al `auth-service` |
| **Persistencia** | MongoDB Atlas (3 bases: `usersDB`, `eventsDB`, `confirmsDB`) |
| **Orquestación** | Docker Compose, red interna `tecparty-net` |
| **Frontend** | HTML + CSS + JS puro, una sola página con vistas conmutables vía JS |

### Criterios de evaluación que este spec debe cumplir

- [x] Presentación en página web (conectada al microservicio vía API Gateway)
- [x] Autenticación JWT (aplicada en el API Gateway)
- [x] GraphQL y REST (una función en cada uno — ver tabla arriba)
- [x] Docker Compose (levanta todos los microservicios)
- [x] MongoDB Atlas (ambos microservicios de negocio persisten en la nube)
- [x] API Gateway (único punto de entrada para el frontend)
- [x] Código comentado en español

---

## 1. Arquitectura

```
┌──────────────────────────────────────────────────────────────┐
│                       NAVEGADOR DEL USUARIO                   │
│  index.html (vistas: auth, eventos, crear, mis-confirmaciones, perfil) │
└──────────────────┬───────────────────────────────────────────┘
                   │  HTTP / GraphQL  (puerto 5000)
                   ▼
┌──────────────────────────────────────────────────────────────┐
│  API GATEWAY  (Express + Apollo Server)            :5000     │
│  • Schema GraphQL unificado                                   │
│  • verifyAuthToken() → delega a auth-service /verify          │
│  • Proxy REST → event-service                                 │
│  • Proxy GraphQL → confirm-service                               │
└──┬────────────────┬──────────────────────┬──────────────────┘
   │                │                      │
   ▼                ▼                      ▼
┌──────────┐  ┌──────────────┐    ┌──────────────────┐
│ auth-svc │  │ event-svc    │    │ confirm-service     │
│ REST     │  │ REST         │    │ GraphQL          │
│ :3000    │  │ :3001        │    │ :4001            │
│ usersDB  │  │ eventsDB     │    │ confirmsDB          │
└────┬─────┘  └──────┬───────┘    └────────┬─────────┘
     │               │                     │
     └───────────────┴─────────┬───────────┘
                               ▼
                    ┌─────────────────────┐
                    │   MongoDB Atlas     │
                    │  (3 BDs en la nube) │
                    └─────────────────────┘
```

**Regla de oro:** el frontend **nunca** llama a 3000, 3001 ni 4001. Sólo habla con `http://localhost:5000/graphql`.

---

## 2. Stack y versiones

| Capa | Tecnología | Versión sugerida |
|---|---|---|
| Runtime | Node.js | 20-alpine |
| Framework HTTP | Express | ^4.19 |
| GraphQL server | `@apollo/server` + `@apollo/server/express4` | ^4.10 |
| HTTP client | `axios` | ^1.7 |
| ORM | `mongoose` | ^8.5 |
| Auth | `jsonwebtoken` + `bcrypt` | ^9 / ^5 |
| Env | `dotenv` | ^16 |
| Contenedores | Docker + Docker Compose | v2 |

**Prohibido en este proyecto:** TypeScript, frameworks SPA (React/Vue/etc.), ORMs distintos a Mongoose, librerías de UI. El frontend es HTML + CSS + JS puro porque así lo pide la rúbrica y el ejemplo.

---

## 3. Estructura de carpetas

Genera **exactamente** esta estructura en la raíz del repo:

```
tecparty/
├── docker-compose.yml
├── .env                         # NO commitear (ver .env.example)
├── .env.example
├── README.md
│
├── frontend/
│   ├── Dockerfile
│   ├── index.html
│   ├── styles.css
│   └── app.js
│
├── auth-service/
│   ├── Dockerfile
│   ├── package.json
│   └── index.js
│
├── event-service/
│   ├── Dockerfile
│   ├── package.json
│   └── index.js
│
├── confirm-service/
│   ├── Dockerfile
│   ├── package.json
│   └── index.js
│
└── api-gateway/
    ├── Dockerfile
    ├── package.json
    └── index.js
```

Cada microservicio en Node se construye igual:

**`Dockerfile` plantilla (úsalo en los 4 servicios Node, ajustando `EXPOSE`):**
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "index.js"]
```

**`Dockerfile` del frontend (sirve estáticos con `nginx:alpine`):**
```dockerfile
FROM nginx:alpine
COPY . /usr/share/nginx/html
EXPOSE 80
```

---

## 4. Variables de entorno

**`.env.example`** (commit) y **`.env`** (gitignore) en la raíz:

```env
# MongoDB Atlas — un cluster, 3 bases distintas
AUTH_MONGO_URI=mongodb+srv://USER:PASS@cluster.xxx.mongodb.net/usersDB?retryWrites=true&w=majority
EVENT_MONGO_URI=mongodb+srv://USER:PASS@cluster.xxx.mongodb.net/eventsDB?retryWrites=true&w=majority
CONFIRM_MONGO_URI=mongodb+srv://USER:PASS@cluster.xxx.mongodb.net/confirmsDB?retryWrites=true&w=majority

# Secreto JWT (¡no usar este valor en producción!)
JWT_SECRET=cambia_este_valor_por_uno_aleatorio_largo

# Puertos internos (no cambiar)
AUTH_PORT=3000
EVENT_PORT=3001
CONFIRM_PORT=4001
GATEWAY_PORT=5000
```

> En MongoDB Atlas, crea **un** cluster gratuito M0 y deja que las 3 bases de datos (`usersDB`, `eventsDB`, `confirmsDB`) se creen al primer `insert`. Whitelist `0.0.0.0/0` para que los contenedores conecten.

---

## 5. Microservicios — Especificación detallada

### 5.1 `auth-service` (REST, puerto 3000)

**Responsabilidad:** registro, login, verificación de JWT.

**Modelo Mongoose (`User`):**
```js
const userSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true }, // hash bcrypt, nunca texto plano
  role:     { type: String, enum: ['student', 'admin'], default: 'student' }
}, { timestamps: true });
```

**Endpoints:**

| Método | Ruta | Body / Headers | Respuesta |
|---|---|---|---|
| `POST` | `/register` | `{ name, email, password }` | `{ userId, name, email }` |
| `POST` | `/login` | `{ email, password }` | `{ token, userId, name, email, role }` |
| `GET`  | `/verify` | Header `Authorization: Bearer <jwt>` | `{ valid: true, user: { userId, email, name, role } }` |

**Reglas:**
- Hashear contraseña con `bcrypt.hash(password, 10)` antes de guardar.
- JWT firmado con `process.env.JWT_SECRET`, payload `{ userId, email, name, role }`, expiración **24h**.
- `/verify` debe usarse **sólo** desde el API Gateway (no se expone públicamente).

**Patrón de generación de JWT (referencia obligatoria):**
```js
const token = jwt.sign(
  { userId: user._id, email: user.email, name: user.name, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: '24h' }
);
```

---

### 5.2 `event-service` (REST, puerto 3001)

**Responsabilidad:** CRUD de eventos universitarios.

**Modelo Mongoose (`Event`):**
```js
const eventSchema = new mongoose.Schema({
  title:        { type: String, required: true, trim: true },
  description:  { type: String, required: true },
  category:     { type: String, enum: ['fiesta','academico','deportivo','cultural','otro'], required: true },
  location:     { type: String, required: true },     // p.ej. "Auditorio ITT"
  startDate:    { type: Date, required: true },        // ISO 8601
  endDate:      { type: Date },
  imageUrl:     { type: String, default: '' },
  organizerId:  { type: String, required: true },      // userId del creador
  organizerName:{ type: String, default: '' },
  capacity:     { type: Number, default: 0 },          // 0 = ilimitado
  status:       { type: String, enum: ['activo','cancelado','finalizado'], default: 'activo' }
}, { timestamps: true });
```

**Endpoints REST:**

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| `GET`    | `/events`           | No  | Listar eventos. Query params opcionales: `?category=fiesta`, `?organizerId=...`, `?upcoming=true` |
| `GET`    | `/events/:id`       | No  | Detalle de un evento |
| `POST`   | `/events`           | JWT | Crear evento |
| `PUT`    | `/events/:id`       | JWT | Editar (sólo el `organizerId` puede) |
| `DELETE` | `/events/:id`       | JWT | Eliminar (sólo el `organizerId` puede) |

**Middleware `verifyToken`** — debe vivir en este servicio y llamar a `GET ${AUTH_SERVICE_URL}/verify` con el header `Authorization` recibido. Si la respuesta es `valid: true`, inyecta `req.user = response.data.user` y llama `next()`. Si no, `401`.

**Patrón POST (referencia):**
```js
// POST /events — Crea un nuevo evento (requiere JWT)
app.post('/events', verifyToken, async (req, res) => {
  try {
    const { title, description, category, location, startDate, endDate,
            imageUrl, capacity } = req.body;

    const newEvent = new Event({
      title, description, category, location,
      startDate: new Date(startDate),
      endDate:   endDate ? new Date(endDate) : undefined,
      imageUrl:  imageUrl || '',
      organizerId:   req.user.userId,     // viene del JWT decodificado
      organizerName: req.user.name || '',
      capacity:      capacity || 0,
    });
    await newEvent.save();
    res.status(201).json({ message: 'Evento creado exitosamente', event: newEvent });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
```

---

### 5.3 `confirm-service` (GraphQL, puerto 4001)

**Responsabilidad:** registrar y consultar confirmaciones de asistencia a eventos.

**Modelo Mongoose (`Confirm`):**
```js
const confirmSchema = new mongoose.Schema({
  eventId:   { type: String, required: true },                 // _id del evento
  userId:    { type: String, required: true },                 // quien confirma
  userName:  { type: String, default: '' },
  status:    { type: String, enum: ['going','maybe','not_going'], default: 'going' },
  note:      { type: String, default: '', trim: true }
}, { timestamps: true });

// Índice único: un usuario sólo puede tener una confirmación por evento
confirmSchema.index({ eventId: 1, userId: 1 }, { unique: true });

// IMPORTANTE: el 3er argumento fuerza el nombre EXACTO de la colección en Atlas.
// Sin él, Mongoose pluralizaría a "confirms" (minúsculas). La queremos como "Confirms".
const Confirm = mongoose.model('Confirm', confirmSchema, 'Confirms');
```

**Schema GraphQL (local al servicio):**
```graphql
type Confirm {
  id: ID!
  eventId: ID!
  userId: ID!
  userName: String
  status: String!         # "going" | "maybe" | "not_going"
  note: String
  createdAt: String
}

type EventAttendance {
  eventId: ID!
  going: Int!
  maybe: Int!
  notGoing: Int!
  confirms: [Confirm]
}

type Query {
  getConfirmsByEvent(eventId: ID!): EventAttendance
  getConfirmsByUser(userId: ID!): [Confirm]
  getAllConfirms: [Confirm]
}

type Mutation {
  addConfirm(eventId: ID!, userId: ID!, userName: String, status: String!, note: String): Confirm
  updateConfirm(id: ID!, status: String!, note: String): Confirm
  cancelConfirm(id: ID!): Boolean
}
```

**Resolver de `addConfirm` (referencia):**
```js
addConfirm: async (_, { eventId, userId, userName, status, note }) => {
  // upsert: si ya existía un RSVP para (eventId, userId), lo actualiza
  const confirmDoc = await Confirm.findOneAndUpdate(
    { eventId, userId },
    { eventId, userId, userName: userName || '', status, note: note || '' },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return confirmDoc;
},
```

**Importante:** este servicio **NO** verifica JWT directamente. La autenticación la aplica el API Gateway antes de hacer el proxy.

---

### 5.4 `api-gateway` (puerto 5000) — único punto de contacto

**Responsabilidad:**
1. Centralizar entrada de peticiones del frontend.
2. Verificar JWT delegando a `auth-service /verify` antes de ejecutar mutaciones protegidas.
3. Exponer un **schema GraphQL unificado** que internamente:
   - Llama por **HTTP REST** al `event-service` para operaciones de eventos.
   - Llama por **HTTP GraphQL** al `confirm-service` para operaciones de RSVP.
   - Llama por **HTTP REST** al `auth-service` para `register` / `login`.

**Schema GraphQL unificado:**
```graphql
type User {
  id: ID!
  name: String!
  email: String!
  role: String
}

type AuthPayload {
  token: String!
  userId: ID!
  name: String!
  email: String!
  role: String
}

type Event {
  id: ID!
  title: String!
  description: String!
  category: String!
  location: String!
  startDate: String!
  endDate: String
  imageUrl: String
  organizerId: String!
  organizerName: String
  capacity: Int
  status: String
  createdAt: String
}

type Confirm {
  id: ID!
  eventId: ID!
  userId: ID!
  userName: String
  status: String!
  note: String
  createdAt: String
}

type EventAttendance {
  eventId: ID!
  going: Int!
  maybe: Int!
  notGoing: Int!
  confirms: [Confirm]
}

type DeleteResponse { success: Boolean!, message: String }

type Query {
  events(category: String, organizerId: String, upcoming: Boolean): [Event]
  event(id: ID!): Event
  confirmsByEvent(eventId: ID!): EventAttendance
  confirmsByUser(userId: ID!): [Confirm]
}

type Mutation {
  register(name: String!, email: String!, password: String!): User
  login(email: String!, password: String!): AuthPayload

  createEvent(title: String!, description: String!, category: String!,
              location: String!, startDate: String!, endDate: String,
              imageUrl: String, capacity: Int): Event
  updateEvent(id: ID!, title: String, description: String, category: String,
              location: String, startDate: String, endDate: String,
              imageUrl: String, capacity: Int, status: String): Event
  deleteEvent(id: ID!): DeleteResponse

  addConfirm(eventId: ID!, status: String!, note: String): Confirm
  updateConfirm(id: ID!, status: String!, note: String): Confirm
  cancelConfirm(id: ID!): Boolean
}
```

**Función `verifyAuthToken` (referencia obligatoria — aplica en TODAS las mutations excepto `register` y `login`):**
```js
async function verifyAuthToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Autenticación requerida: proporciona un token Bearer válido');
  }
  const response = await axios.get(`${AUTH_SERVICE_URL}/verify`, {
    headers: { Authorization: authHeader },
  });
  if (!response.data.valid) throw new Error('Token inválido o expirado');
  return response.data.user; // { userId, email, name, role }
}
```

**Context de Apollo** (para inyectar el header en cada resolver):
```js
const server = new ApolloServer({ typeDefs, resolvers });
await server.start();
app.use('/graphql', cors(), express.json(),
  expressMiddleware(server, {
    context: async ({ req }) => ({ token: req.headers.authorization || '' }),
  })
);
```

**Resolver `createEvent` (patrón que se repite para todas las mutaciones protegidas que delegan a REST):**
```js
createEvent: async (_, args, context) => {
  const user = await verifyAuthToken(context.token);   // 1) valida JWT
  const response = await axios.post(                    // 2) llama REST interno
    `${EVENT_SERVICE_URL}/events`,
    { ...args, userId: user.userId, sellerName: user.name },
    { headers: { Authorization: context.token } }       // reenvía token al event-service
  );
  const e = response.data.event;
  return { ...e, id: e._id };                           // mapea _id → id para GraphQL
},
```

**Resolver `addConfirm` (patrón GraphQL → GraphQL):**
```js
addConfirm: async (_, { eventId, status, note }, context) => {
  const user = await verifyAuthToken(context.token);
  const mutation = {
    query: `mutation AddConfirm($eventId: ID!, $userId: ID!, $userName: String,
                              $status: String!, $note: String) {
      addConfirm(eventId: $eventId, userId: $userId, userName: $userName,
              status: $status, note: $note) {
        id eventId userId userName status note createdAt
      }
    }`,
    variables: { eventId, userId: user.userId, userName: user.name, status, note },
  };
  const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, mutation);
  if (r.data.errors) throw new Error(r.data.errors[0].message);
  return r.data.data.addConfirm;
},
```

**Resolver `register` / `login` (delegan REST, no requieren JWT):**
```js
login: async (_, { email, password }) => {
  const r = await axios.post(`${AUTH_SERVICE_URL}/login`, { email, password });
  return r.data; // { token, userId, name, email, role }
},
```

---

## 6. Frontend (`frontend/`)

**Una sola página `index.html`** con vistas que se muestran/ocultan vía clases CSS (`.view.active`).

### 6.1 Vistas requeridas

| ID de vista | Pantalla | Acciones |
|---|---|---|
| `view-auth`     | Login / Registro (tabs) | Login → guarda JWT en `localStorage` |
| `view-events`   | Lista de eventos próximos | Filtro por categoría, botón "Ver detalle" |
| `view-detail`   | Detalle de un evento | Botón "Confirmar asistencia" (RSVP) con selector de status |
| `view-create`   | Formulario "Crear evento" | Campos: título, descripción, categoría, ubicación, fechas, imagen, capacidad |
| `view-myconfirms`  | "Mis confirmaciones" | Lista de eventos a los que el usuario dijo `going`/`maybe` |
| `view-profile`  | Perfil del usuario logueado | Mostrar nombre, email, rol, botón "Cerrar sesión" |

### 6.2 Funciones JS clave (en `app.js`)

Implementa al menos:

- `register()`, `login()`, `logout()`
- `loadEvents(category)` — query `events`
- `loadEventDetail(id)` — query `event(id)` + query `confirmsByEvent`
- `createEvent(formData)` — mutation `createEvent` (envía JWT en `Authorization`)
- `submitConfirm(eventId, status, note)` — mutation `addConfirm`
- `loadMyConfirms()` — query `confirmsByUser(userId)`
- `showView(id)` — utilidad para conmutar vistas

**Patrón obligatorio de llamada GraphQL desde el frontend:**
```js
async function gql(query, variables = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch('http://localhost:5000/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const data = await res.json();
  if (data.errors) throw new Error(data.errors[0].message);
  return data.data;
}
```

**Función `login` de referencia:**
```js
// Inicia sesión vía GraphQL y guarda el token JWT
async function login() {
  const email    = document.getElementById('loginEmail').value;
  const password = document.getElementById('loginPassword').value;
  const query = `
    mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) {
        token userId name email role
      }
    }`;
  try {
    const data = await gql(query, { email, password });
    localStorage.setItem('token',  data.login.token);
    localStorage.setItem('userId', data.login.userId);
    localStorage.setItem('name',   data.login.name);
    showView('view-events');
    loadEvents();
  } catch (e) {
    alert('Credenciales incorrectas');
  }
}
```

### 6.3 Diseño visual — Minimalismo estilo Apple

**Filosofía:** claridad, jerarquía por tipografía y espacio, color contenido. **Prohibido:** gradientes, sombras pronunciadas, colores fosforescentes/saturados, emojis decorativos, glassmorphism, neon, bordes gruesos, animaciones llamativas.

#### Tokens de diseño (definirlos como CSS custom properties al inicio de `styles.css`)

```css
:root {
  /* Color — superficies en escala de grises, sin tinte */
  --bg:            #ffffff;   /* fondo principal de la app */
  --bg-elevated:   #fbfbfd;   /* fondo de secciones y cards */
  --surface:       #ffffff;   /* tarjetas sobre bg-elevated */
  --border:        #d2d2d7;   /* bordes sutiles (1px) */
  --divider:       #f5f5f7;   /* separadores aún más sutiles */

  /* Color — texto */
  --text:          #1d1d1f;   /* texto principal, casi negro */
  --text-secondary:#6e6e73;   /* metadatos, labels secundarios */
  --text-tertiary: #86868b;   /* texto menos importante */

  /* Color — acento (uno solo, restringido) */
  --accent:        #0071e3;   /* azul de sistema, usar con moderación */
  --accent-hover:  #0077ed;
  --danger:        #b00020;   /* errores, eliminar */

  /* Tipografía — pila del sistema (SF en Apple, Segoe en Windows, etc.) */
  --font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text",
          "Helvetica Neue", system-ui, "Segoe UI", Roboto, sans-serif;

  /* Tamaños — escala restringida */
  --fs-display: 40px;   /* hero / títulos de página */
  --fs-title:   24px;   /* títulos de card */
  --fs-body:    15px;   /* cuerpo */
  --fs-meta:    13px;   /* metadatos */

  /* Pesos — Apple usa pocos */
  --fw-regular: 400;
  --fw-medium:  500;
  --fw-semi:    600;

  /* Radios — siempre suaves, nunca cuadrados, nunca circulares en cards */
  --r-sm: 8px;     /* botones, inputs */
  --r-md: 12px;    /* cards */
  --r-lg: 18px;    /* hero / containers grandes */

  /* Espaciado — escala generosa, mucho aire */
  --s-1: 4px;  --s-2: 8px;  --s-3: 12px; --s-4: 16px;
  --s-5: 24px; --s-6: 32px; --s-7: 48px; --s-8: 64px;

  /* Sombras — casi imperceptibles, sólo en hover */
  --shadow-hover: 0 4px 16px rgba(0, 0, 0, 0.06);
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: var(--font);
  font-size: var(--fs-body);
  font-weight: var(--fw-regular);
  color: var(--text);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
  line-height: 1.5;
}
```

#### Reglas de implementación

| Elemento | Especificación |
|---|---|
| **Header** | Fondo `var(--bg)` con `backdrop-filter: saturate(180%) blur(20px)` opcional, **sin gradiente**. Altura ~52px. Borde inferior `1px solid var(--border)`. Logo en texto: **"TecParty"** en `var(--fw-semi)`, **sin emoji**. |
| **Navegación** | Botones de texto plano (sin fondo) en `var(--text-secondary)`. El activo en `var(--text)`. Hover: cambio sutil de color, sin underline ni caja. |
| **Botón primario** | Fondo `var(--accent)`, texto blanco, radio `var(--r-sm)`, padding `12px 22px`, `font-weight: var(--fw-medium)`. Hover: `var(--accent-hover)`. **Sin sombra, sin gradiente.** |
| **Botón secundario** | Fondo transparente, borde `1px solid var(--border)`, texto `var(--text)`. Mismo radio y padding. |
| **Botón destructivo** | Texto `var(--danger)`, fondo transparente. |
| **Inputs** | Fondo `var(--bg-elevated)`, borde `1px solid var(--border)`, radio `var(--r-sm)`, padding `12px 14px`, `fs: var(--fs-body)`. Focus: borde `var(--accent)`, **sin outline glow**. |
| **Cards de evento** | Fondo `var(--surface)`, borde `1px solid var(--border)`, radio `var(--r-md)`, padding `var(--s-5)`. Transición: `transform .2s ease, box-shadow .2s ease`. Hover: `transform: translateY(-2px)` + `box-shadow: var(--shadow-hover)`. **No usar bordes de colores ni fondos teñidos.** |
| **Badge de categoría** | Texto en `var(--fs-meta)` con `var(--fw-medium)`, color `var(--text-secondary)`, **sin fondo**, en mayúsculas con `letter-spacing: 0.08em`. |
| **Títulos de página** | `var(--fs-display)`, `var(--fw-semi)`, `letter-spacing: -0.02em` (tracking ajustado como Apple). |
| **Grid de eventos** | `display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--s-5);` |
| **Layout general** | Contenedor máx. `1080px`, centrado, padding lateral `var(--s-6)`. |
| **Imágenes** | Aspect ratio fijo (16:9 en cards), `object-fit: cover`, radio igual al card. Si no hay imagen: fondo `var(--divider)` y placeholder en texto. |
| **Selector de status RSVP** | Tres botones segmentados estilo iOS: container con fondo `var(--bg-elevated)`, radio `var(--r-sm)`, los hijos sin borde; el activo con fondo blanco y sombra muy sutil. |
| **Estados vacíos** | Texto centrado en `var(--text-tertiary)`, **sin ilustraciones**, mensaje breve y directo. |
| **Errores** | Banner inline con texto `var(--danger)` y fondo `#fef2f2`. Sin iconos llamativos. |

**Sin frameworks CSS.** Todo en `styles.css` siguiendo los tokens de arriba.

#### Anti-patrones (NO hacer)

- ❌ Gradientes en headers, botones, hero o cards.
- ❌ Paletas violeta/rosa/neón. El acento único es el azul de sistema, y sólo donde se necesita acción.
- ❌ Emojis en logos, headers o navegación (sí pueden aparecer en contenido de usuario si los escribe).
- ❌ Sombras grandes o coloridas (`box-shadow: 0 20px 40px rgba(...)`).
- ❌ Bordes >1px o de color saturado.
- ❌ Animaciones de entrada exageradas, parallax, partículas.
- ❌ Fuentes con personalidad fuerte (Pacifico, Lobster, etc.). Sólo pila del sistema.

---

## 7. Docker Compose

**`docker-compose.yml`** en la raíz:

```yaml
# TecParty — orquestación de microservicios
services:

  # ── Auth Service ────────────────────────────────────────────
  # Registro, login y verificación de JWT (REST)
  auth-service:
    build: ./auth-service
    container_name: auth-service
    ports:
      - "3000:3000"
    environment:
      - MONGO_URI=${AUTH_MONGO_URI}
      - JWT_SECRET=${JWT_SECRET}
      - PORT=3000
    networks:
      - tecparty-net
    restart: unless-stopped

  # ── Event Service ───────────────────────────────────────────
  # CRUD REST de eventos; requiere JWT para escritura
  event-service:
    build: ./event-service
    container_name: event-service
    ports:
      - "3001:3001"
    environment:
      - MONGO_URI=${EVENT_MONGO_URI}
      - AUTH_SERVICE_URL=http://auth-service:3000
      - PORT=3001
    networks:
      - tecparty-net
    depends_on:
      - auth-service
    restart: unless-stopped

  # ── Confirm Service ─────────────────────────────────────────
  # Confirmaciones de asistencia (RSVP) vía GraphQL
  confirm-service:
    build: ./confirm-service
    container_name: confirm-service
    ports:
      - "4001:4001"
    environment:
      - MONGO_URI=${CONFIRM_MONGO_URI}
      - PORT=4001
    networks:
      - tecparty-net
    restart: unless-stopped

  # ── API Gateway ─────────────────────────────────────────────
  # Único punto de entrada: GraphQL unificado + verificación JWT
  api-gateway:
    build: ./api-gateway
    container_name: api-gateway
    ports:
      - "5000:5000"
    environment:
      - PORT=5000
      - AUTH_SERVICE_URL=http://auth-service:3000
      - EVENT_SERVICE_URL=http://event-service:3001
      - CONFIRM_SERVICE_URL=http://confirm-service:4001
    networks:
      - tecparty-net
    depends_on:
      - auth-service
      - event-service
      - confirm-service
    restart: unless-stopped

  # ── Frontend (nginx estático) ───────────────────────────────
  frontend:
    build: ./frontend
    container_name: tecparty-frontend
    ports:
      - "8080:80"
    networks:
      - tecparty-net
    depends_on:
      - api-gateway
    restart: unless-stopped

networks:
  tecparty-net:
    driver: bridge
```

**Comandos:**
```bash
docker compose up --build         # primer arranque
docker compose logs -f api-gateway
docker compose down               # apagar todo
```

Frontend en `http://localhost:8080`, GraphQL Playground del Gateway en `http://localhost:5000/graphql`.

---

## 8. MongoDB Atlas

| Servicio | Base de datos | Colección |
|---|---|---|
| `auth-service`  | `usersDB`  | `users`  |
| `event-service` | `eventsDB` | `events` |
| `confirm-service`  | `confirmsDB`  | `Confirms`  |

**Patrón de conexión idéntico en los 3 servicios:**
```js
// Conexión a MongoDB Atlas (URI desde variable de entorno)
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('[event-service] Conectado a MongoDB Atlas'))
  .catch(err => console.error('[event-service] Error MongoDB:', err.message));
```

---

## 9. Orden de construcción para Claude Code

Ejecuta paso a paso. **No avances al siguiente paso si el actual no compila/corre.**

1. **Inicializar el repo** — `tecparty/` con `.gitignore` (`node_modules`, `.env`).
2. **Crear `.env.example` y `.env`** con las variables de la Sección 4.
3. **Construir `auth-service`** completo:
   - `package.json` con `express`, `mongoose`, `bcrypt`, `jsonwebtoken`, `dotenv`, `cors`.
   - `index.js` con modelo `User` + rutas `/register`, `/login`, `/verify`.
   - `Dockerfile`.
   - Probar localmente con `node index.js` (apuntando a Atlas) → `POST /register` y `POST /login` con `curl`.
4. **Construir `event-service`** completo:
   - Modelo `Event`, middleware `verifyToken` que llama a `auth-service /verify`, las 5 rutas REST.
   - Probar con un token obtenido del paso 3.
5. **Construir `confirm-service`** completo:
   - Modelo `Confirm`, schema + resolvers GraphQL, Apollo Server montado en `/graphql`.
   - Probar con queries directas a `:4001/graphql`.
6. **Construir `api-gateway`** completo:
   - Schema unificado, todos los resolvers, `verifyAuthToken`, context con `token`.
   - Probar end-to-end: login → guardar token → createEvent → addConfirm → confirmsByEvent.
7. **Construir `frontend`** completo:
   - `index.html` con las 6 vistas, `styles.css`, `app.js` con todas las funciones.
   - Abrir `http://localhost:8080` y validar flujo completo manualmente.
8. **`docker-compose.yml`** y `docker compose up --build`. Iterar hasta que los 5 contenedores queden `Up`.
9. **Comentar el código** en español en todos los archivos `.js` (al menos un comentario por función pública y por bloque relevante).
10. **`README.md`** en la raíz con: instrucciones de instalación, variables de entorno, comandos Docker, capturas de pantalla.

---

## 10. Pruebas de aceptación (smoke test end-to-end)

Después de `docker compose up --build`, los siguientes pasos deben funcionar **sin tocar puertos internos**:

```bash
# 1. Registrar usuario
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation { register(name:\"Ana\", email:\"ana@itt.edu\", password:\"1234\") { id name email } }"}'

# 2. Login → guarda el token devuelto
TOKEN=$(curl -s -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation { login(email:\"ana@itt.edu\", password:\"1234\") { token } }"}' \
  | jq -r .data.login.token)

# 3. Crear evento (REST interno vía gateway)
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"mutation { createEvent(title:\"Fiesta de bienvenida\", description:\"Música y comida\", category:\"fiesta\", location:\"Patio central\", startDate:\"2026-06-01T20:00:00Z\", capacity:200) { id title } }"}'

# 4. Confirmar asistencia (GraphQL interno vía gateway)
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"mutation { addConfirm(eventId:\"<ID_DEL_EVENTO>\", status:\"going\", note:\"¡Allí estaré!\") { id status } }"}'

# 5. Listar asistencia
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"query { confirmsByEvent(eventId:\"<ID_DEL_EVENTO>\") { going maybe confirms { userName status } } }"}'
```

Los 5 pasos deben pasar antes de considerar el proyecto terminado.

---

## 11. Capturas requeridas para la entrega

El reporte final (separado del código) debe incluir capturas de:

1. Vista de autenticación (login + registro).
2. Vista de lista de eventos con al menos 2 eventos creados.
3. Vista de detalle de evento con asistentes confirmados.
4. Vista del formulario de creación de eventos.
5. Vista "Mis confirmaciones" mostrando confirmaciones.
6. Terminal con `docker compose ps` mostrando los 5 contenedores `Up`.
7. MongoDB Atlas con las 3 bases de datos pobladas (`usersDB.users`, `eventsDB.events`, `confirmsDB.Confirms`).

---

## 12. Checklist final antes de entregar

- [ ] Los 5 contenedores arrancan con un solo `docker compose up --build`.
- [ ] El frontend (`:8080`) sólo llama a `:5000/graphql` — nunca a `:3000/:3001/:4001`.
- [ ] `register` y `login` funcionan y devuelven JWT válido.
- [ ] `createEvent`, `updateEvent`, `deleteEvent` rechazan peticiones sin JWT (`401`).
- [ ] `addConfirm`, `updateConfirm`, `cancelConfirm` rechazan peticiones sin JWT.
- [ ] `events` y `confirmsByEvent` funcionan sin JWT (lectura pública).
- [ ] El usuario sólo puede editar/borrar sus propios eventos (validación por `organizerId`).
- [ ] Un usuario sólo puede tener un RSVP por evento (índice único).
- [ ] Las 3 bases en Atlas están pobladas con datos reales después del smoke test.
- [ ] Todo el código `.js` tiene comentarios en español.
- [ ] `README.md` con instrucciones reproducibles.
- [ ] No hay credenciales hardcodeadas en el código (todo vía `.env`).

---

**Fin del spec.** Si algo en este documento es ambiguo, pregunta **antes** de generar código. No inventes endpoints, no agregues funciones fuera de scope, no cambies puertos. La rúbrica del profesor evalúa exactamente las 7 funcionalidades de la Sección 0.
