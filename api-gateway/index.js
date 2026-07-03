// api-gateway/index.js
// Gateway GraphQL unificado: punto del frontend (puerto 5000)
// Responsabilidades:
//   1. Verificar JWT delegando a auth-service antes de ejecutar mutaciones protegidas
//   2. Exponer un schema GraphQL unificado al frontend
//   3. Proxy REST → event-service | Proxy GraphQL → confirm-service | REST → auth-service

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const axios      = require('axios');
const { ApolloServer }      = require('@apollo/server');
const { expressMiddleware } = require('@apollo/server/express4');

const app = express();

// URLs internas de los microservicios; resueltas por DNS interno de Docker Compose
const AUTH_SERVICE_URL    = process.env.AUTH_SERVICE_URL    || 'http://localhost:3000';
const EVENT_SERVICE_URL   = process.env.EVENT_SERVICE_URL   || 'http://localhost:3001';
const CONFIRM_SERVICE_URL = process.env.CONFIRM_SERVICE_URL || 'http://localhost:4001';

//    Verificación de JWT  
// Delega la validación al auth-service; lanza Error si el token falta o es inválido.
// Se aplica en TODAS las mutations excepto register y login.
async function verifyAuthToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Autenticación requerida: proporciona un token Bearer válido');
  }
  const respuesta = await axios.get(`${AUTH_SERVICE_URL}/verify`, {
    headers: { Authorization: authHeader },
  });
  if (!respuesta.data.valid) throw new Error('Token inválido o expirado');
  return respuesta.data.user; // { userId, email, name, role }
}

// Schema GraphQL unificado  
// El frontend solo conoce este schema; los servicios internos quedan ocultos
const typeDefs = `#graphql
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

  # Agrupa confirmaciones de un evento con conteo por tipo de respuesta
  type EventAttendance {
    eventId: ID!
    asistire: Int!
    talVez: Int!
    noIre: Int!
    confirms: [Confirm]
  }

  type DeleteResponse {
    success: Boolean!
    message: String
  }

  type Query {
    events(category: String, organizerId: String, upcoming: Boolean): [Event]
    event(id: ID!): Event
    confirmsByEvent(eventId: ID!): EventAttendance
    confirmsByUser(userId: ID!): [Confirm]
  }

  type Mutation {
    # Sin autenticación — operaciones públicas
    register(name: String!, email: String!, password: String!): User
    login(email: String!, password: String!): AuthPayload

    # Requieren JWT válido — gestión de eventos
    createEvent(title: String!, description: String!, category: String!,
                location: String!, startDate: String!, endDate: String,
                imageUrl: String, capacity: Int): Event
    updateEvent(id: ID!, title: String, description: String, category: String,
                location: String, startDate: String, endDate: String,
                imageUrl: String, capacity: Int, status: String): Event
    deleteEvent(id: ID!): DeleteResponse

    # Requieren JWT válido — confirmaciones de asistencia
    addConfirm(eventId: ID!, status: String!, note: String): Confirm
    updateConfirm(id: ID!, status: String!, note: String): Confirm
    cancelConfirm(id: ID!): Boolean
  }
`;

//    Resolvers del Gateway     
const resolvers = {
  Query: {
    // Lista eventos con filtros opcionales → delega a event-service REST
    events: async (_, { category, organizerId, upcoming }) => {
      const params = {};
      if (category)    params.category    = category;
      if (organizerId) params.organizerId = organizerId;
      if (upcoming)    params.upcoming    = 'true';

      const r = await axios.get(`${EVENT_SERVICE_URL}/events`, { params });
      // Mapear _id de MongoDB al campo id que espera GraphQL
      return r.data.map(e => ({ ...e, id: e._id }));
    },

    // Detalle de un evento → delega a event-service REST
    event: async (_, { id }) => {
      const r = await axios.get(`${EVENT_SERVICE_URL}/events/${id}`);
      const e = r.data;
      return { ...e, id: e._id };
    },

    // Confirmaciones de un evento con conteo → delega a confirm-service GraphQL
    confirmsByEvent: async (_, { eventId }) => {
      const consulta = {
        query: `query GetConfirmsByEvent($eventId: ID!) {
          getConfirmsByEvent(eventId: $eventId) {
            eventId asistire talVez noIre
            confirms { id eventId userId userName status note createdAt }
          }
        }`,
        variables: { eventId },
      };
      const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, consulta);
      if (r.data.errors) throw new Error(r.data.errors[0].message);
      return r.data.data.getConfirmsByEvent;
    },

    // Todas las confirmaciones de un usuario → delega a confirm-service GraphQL
    confirmsByUser: async (_, { userId }) => {
      const consulta = {
        query: `query GetConfirmsByUser($userId: ID!) {
          getConfirmsByUser(userId: $userId) {
            id eventId userId userName status note createdAt
          }
        }`,
        variables: { userId },
      };
      const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, consulta);
      if (r.data.errors) throw new Error(r.data.errors[0].message);
      return r.data.data.getConfirmsByUser;
    },
  },

  Mutation: {
    // Registra un nuevo usuario → delega a auth-service REST (sin JWT)
    register: async (_, { name, email, password }) => {
      const r = await axios.post(`${AUTH_SERVICE_URL}/register`, { name, email, password });
      return { ...r.data, id: r.data.userId };
    },

    // Inicia sesión y devuelve JWT → delega a auth-service REST (sin JWT previo)
    login: async (_, { email, password }) => {
      const r = await axios.post(`${AUTH_SERVICE_URL}/login`, { email, password });
      return r.data; // { token, userId, name, email, role }
    },

    // Crea un evento → valida JWT + delega a event-service REST
    createEvent: async (_, args, context) => {
      const usuario = await verifyAuthToken(context.token); // 1) valida JWT
      const respuesta = await axios.post(                    // 2) llama REST interno
        `${EVENT_SERVICE_URL}/events`,
        { ...args },
        { headers: { Authorization: context.token } }        // reenvía token al event-service
      );
      const e = respuesta.data.event;
      return { ...e, id: e._id };
    },

    // Actualiza un evento → valida JWT + delega a event-service REST
    updateEvent: async (_, { id, ...args }, context) => {
      await verifyAuthToken(context.token);
      const respuesta = await axios.put(
        `${EVENT_SERVICE_URL}/events/${id}`,
        { ...args },
        { headers: { Authorization: context.token } }
      );
      const e = respuesta.data.event;
      return { ...e, id: e._id };
    },

    // Elimina un evento → valida JWT + delega a event-service REST
    deleteEvent: async (_, { id }, context) => {
      await verifyAuthToken(context.token);
      const respuesta = await axios.delete(
        `${EVENT_SERVICE_URL}/events/${id}`,
        { headers: { Authorization: context.token } }
      );
      return { success: true, message: respuesta.data.message };
    },

    // Confirma asistencia → valida JWT + delega a confirm-service GraphQL
    // El userId y userName se extraen del JWT, no del cliente (seguridad)
    addConfirm: async (_, { eventId, status, note }, context) => {
      const usuario = await verifyAuthToken(context.token);
      const mutacion = {
        query: `mutation AddConfirm($eventId: ID!, $userId: ID!, $userName: String,
                                    $status: String!, $note: String) {
          addConfirm(eventId: $eventId, userId: $userId, userName: $userName,
                     status: $status, note: $note) {
            id eventId userId userName status note createdAt
          }
        }`,
        variables: { eventId, userId: usuario.userId, userName: usuario.name, status, note },
      };
      const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, mutacion);
      if (r.data.errors) throw new Error(r.data.errors[0].message);
      return r.data.data.addConfirm;
    },

    // Actualiza una confirmación → valida JWT + delega a confirm-service GraphQL
    updateConfirm: async (_, { id, status, note }, context) => {
      await verifyAuthToken(context.token);
      const mutacion = {
        query: `mutation UpdateConfirm($id: ID!, $status: String!, $note: String) {
          updateConfirm(id: $id, status: $status, note: $note) {
            id eventId userId userName status note createdAt
          }
        }`,
        variables: { id, status, note },
      };
      const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, mutacion);
      if (r.data.errors) throw new Error(r.data.errors[0].message);
      return r.data.data.updateConfirm;
    },

    // Cancela una confirmación → valida JWT + delega a confirm-service GraphQL
    cancelConfirm: async (_, { id }, context) => {
      await verifyAuthToken(context.token);
      const mutacion = {
        query: `mutation CancelConfirm($id: ID!) {
          cancelConfirm(id: $id)
        }`,
        variables: { id },
      };
      const r = await axios.post(`${CONFIRM_SERVICE_URL}/graphql`, mutacion);
      if (r.data.errors) throw new Error(r.data.errors[0].message);
      return r.data.data.cancelConfirm;
    },
  },
};

//    Iniciar Apollo Server y Express                                           
async function iniciarGateway() {
  const server = new ApolloServer({ typeDefs, resolvers });
  await server.start();

  app.use(cors());
  app.use(express.json());

  // Montar GraphQL en /graphql e inyectar el header Authorization en el contexto
  // para que todos los resolvers puedan acceder al token con context.token
  app.use(
    '/graphql',
    expressMiddleware(server, {
      context: async ({ req }) => ({ token: req.headers.authorization || '' }),
    })
  );

  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () =>
    console.log(`[api-gateway] Escuchando en puerto ${PORT} — GraphQL en http://localhost:${PORT}/graphql`)
  );
}

iniciarGateway();
