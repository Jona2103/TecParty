# TecParty — Plataforma Social de Eventos Universitarios

Proyecto final · Laboratorio de Servicios Web · ITT 2026

## Arquitectura

```
Navegador → API Gateway (:5000/graphql)
              ├── auth-service    REST :3000  (usersDB)
              ├── event-service   REST :3001  (eventsDB)
              └── confirm-service GraphQL :4001 (confirmsDB)
```

El frontend NUNCA llama directamente a los servicios internos; solo habla con `:5000/graphql`.

## Requisitos

- Docker y Docker Compose v2
- Cuenta en [MongoDB Atlas](https://cloud.mongodb.com) con un cluster M0 gratuito

## Configuración

1. Copia `.env.example` a `.env`:
   ```bash
   cp .env.example .env
   ```

2. Edita `.env` con tus URIs reales de MongoDB Atlas:
   ```env
   AUTH_MONGO_URI=mongodb+srv://user:pass@cluster.xxx.mongodb.net/usersDB?retryWrites=true&w=majority
   EVENT_MONGO_URI=mongodb+srv://user:pass@cluster.xxx.mongodb.net/eventsDB?retryWrites=true&w=majority
   CONFIRM_MONGO_URI=mongodb+srv://user:pass@cluster.xxx.mongodb.net/confirmsDB?retryWrites=true&w=majority
   JWT_SECRET=pon_aqui_un_secreto_largo_y_aleatorio
   ```

3. En Atlas, habilita acceso desde cualquier IP: **Network Access → Add IP → 0.0.0.0/0**

## Levantar con Docker Compose

```bash
# Primer arranque (construye las imágenes)
docker compose up --build

# Arranques posteriores
docker compose up

# Ver logs del gateway
docker compose logs -f api-gateway

# Apagar todo
docker compose down
```

| Servicio | URL |
|---|---|
| Frontend | http://localhost:8080 |
| API Gateway GraphQL | http://localhost:5000/graphql |

## Smoke test

```bash
# 1. Registrar usuario
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation { register(name:\"Ana\", email:\"ana@itt.edu\", password:\"1234\") { id name email } }"}'

# 2. Login
TOKEN=$(curl -s -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"mutation { login(email:\"ana@itt.edu\", password:\"1234\") { token } }"}' \
  | jq -r .data.login.token)

# 3. Crear evento
curl -X POST http://localhost:5000/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"query":"mutation { createEvent(title:\"Fiesta\", description:\"Desc\", category:\"fiesta\", location:\"Patio\", startDate:\"2026-06-01T20:00:00Z\") { id title } }"}'
```

## Variables de entorno

| Variable | Descripción |
|---|---|
| `AUTH_MONGO_URI` | URI Atlas para la base `usersDB` |
| `EVENT_MONGO_URI` | URI Atlas para la base `eventsDB` |
| `CONFIRM_MONGO_URI` | URI Atlas para la base `confirmsDB` |
| `JWT_SECRET` | Secreto para firmar/verificar tokens JWT |

## Estructura del proyecto

```
TecParty/
├── docker-compose.yml
├── .env.example
├── auth-service/      # REST :3000 — registro, login, verify
├── event-service/     # REST :3001 — CRUD de eventos
├── confirm-service/   # GraphQL :4001 — RSVP
├── api-gateway/       # GraphQL :5000 — gateway unificado
└── frontend/          # HTML+CSS+JS servido por nginx :8080
```
