// app.js — TecParty
// Lógica del frontend de una sola página (SPA manual sin frameworks)
// Toda comunicación con el backend pasa por el API Gateway en :5000/graphql

//  Constante de la URL del gateway  
const GATEWAY_URL = 'http://localhost:5000/graphql';

//  Utilidad GraphQL 
// Función central para hacer peticiones GraphQL al API Gateway.
// Añade el token JWT del localStorage al header Authorization cuando existe.
async function gql(query, variables = {}) {
  const token = localStorage.getItem('token');
  const respuesta = await fetch(GATEWAY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // Adjuntar token solo si el usuario tiene sesión activa
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const datos = await respuesta.json();
  if (datos.errors) throw new Error(datos.errors[0].message);
  return datos.data;
}

//   Display de estado RSVP   
const RSVP_LABEL = {
  asistire: 'Asistiré', tal_vez: 'Tal vez', no_ire: 'No iré',
  going: 'Asistiré', maybe: 'Tal vez', not_going: 'No iré',
};
function labelRsvp(status) { return RSVP_LABEL[status] || status; }

//   Navegación entre vistas    
// Oculta todas las vistas y muestra solo la indicada por su ID
function showView(idVista) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const vista = document.getElementById(idVista);
  if (vista) vista.classList.add('active');
}

//   Estado de sesión    
// Actualiza la visibilidad de los botones de navegación según si hay sesión activa
function actualizarNav() {
  const hayToken = !!localStorage.getItem('token');

  // Botones solo visibles cuando hay sesión
  document.getElementById('nav-create').style.display     = hayToken ? 'inline-block' : 'none';
  document.getElementById('nav-myconfirms').style.display = hayToken ? 'inline-block' : 'none';
  document.getElementById('nav-profile').style.display    = hayToken ? 'inline-block' : 'none';
  document.getElementById('nav-logout').style.display     = hayToken ? 'inline-block' : 'none';

  // Botón de login solo visible cuando NO hay sesión
  document.getElementById('nav-login').style.display = hayToken ? 'none' : 'inline-block';
}

//   Tabs de autenticación   ─
// Alterna entre los paneles de Login y Registro
function switchAuthTab(panel) {
  document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));

  // Activar el tab y panel seleccionados
  const tabActivo = panel === 'login' ? 0 : 1;
  document.querySelectorAll('.auth-tab')[tabActivo].classList.add('active');
  document.getElementById(`panel-${panel}`).classList.add('active');
}

//   Mostrar / ocultar error    
function mostrarError(idElemento, mensaje) {
  const el = document.getElementById(idElemento);
  if (!el) return;
  el.textContent = mensaje;
  el.classList.add('visible');
}

function ocultarError(idElemento) {
  const el = document.getElementById(idElemento);
  if (el) el.classList.remove('visible');
}

//   Registro de usuario    ─
// Llama a la mutation register del gateway y muestra la lista de eventos
async function register() {
  ocultarError('register-error');
  const name     = document.getElementById('registerName').value.trim();
  const email    = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;

  if (!name || !email || !password) {
    mostrarError('register-error', 'Completa todos los campos');
    return;
  }

  const query = `
    mutation Register($name: String!, $email: String!, $password: String!) {
      register(name: $name, email: $email, password: $password) {
        id name email
      }
    }`;

  try {
    await gql(query, { name, email, password });
    // Registro exitoso → cambiar al tab de login con mensaje de éxito
    switchAuthTab('login');
    document.getElementById('loginEmail').value = email;
  } catch (e) {
    mostrarError('register-error', e.message);
  }
}

// Inicio de sesión
// Llama a la mutation login; guarda token y datos del usuario en localStorage
async function login() {
  ocultarError('login-error');
  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
    mostrarError('login-error', 'Ingresa tu correo y contraseña');
    return;
  }

  const query = `
    mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) {
        token userId name email role
      }
    }`;

  try {
    const datos = await gql(query, { email, password });
    // Persistir datos de sesión en localStorage para reusarlos entre vistas
    localStorage.setItem('token',  datos.login.token);
    localStorage.setItem('userId', datos.login.userId);
    localStorage.setItem('name',   datos.login.name);
    localStorage.setItem('email',  datos.login.email);
    localStorage.setItem('role',   datos.login.role);

    actualizarNav();
    showView('view-events');
    loadEvents();
  } catch (e) {
    mostrarError('login-error', 'Correo o contraseña incorrectos');
  }
}

//  Cierre de sesión 
// Elimina todos los datos de sesión y regresa a la vista de eventos
function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('userId');
  localStorage.removeItem('name');
  localStorage.removeItem('email');
  localStorage.removeItem('role');

  actualizarNav();
  showView('view-events');
  loadEvents();
}

//   Cargar lista de eventos    
// Consulta la query events con filtro opcional de categoría y renderiza las tarjetas
async function loadEvents(categoria = '') {
  const contenedor = document.getElementById('events-grid');
  contenedor.innerHTML = '<div class="loading">Cargando eventos...</div>';

  // Construir variables de la query según si hay filtro de categoría
  const variables = categoria ? { category: categoria } : {};
  const query = `
    query Events($category: String) {
      events(category: $category) {
        id title description category location startDate imageUrl organizerName capacity status
      }
    }`;

  try {
    const datos = await gql(query, variables);
    const eventos = datos.events;

    if (!eventos || eventos.length === 0) {
      contenedor.innerHTML = '<div class="empty-state">No hay eventos en esta categoria.</div>';
      return;
    }

    // Renderizar una tarjeta por cada evento recibido
    contenedor.innerHTML = eventos.map(e => tarjetaEvento(e)).join('');
  } catch (e) {
    contenedor.innerHTML = `<div class="empty-state">Error cargando eventos: ${e.message}</div>`;
  }
}

//   Filtrar eventos por categoría   ─
// Actualiza el botón activo y recarga la lista con el filtro seleccionado
function filterEvents(boton, categoria) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  boton.classList.add('active');
  loadEvents(categoria);
}

//   Generar HTML de tarjeta de evento     
function tarjetaEvento(evento) {
  // Formatear la fecha de inicio de ISO a formato legible en español
  const fecha = new Date(evento.startDate).toLocaleDateString('es-MX', {
    weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  // Bloque de imagen: mostrar img si hay URL, o placeholder de texto
  const imagenHtml = evento.imageUrl
    ? `<div class="event-card-image"><img src="${evento.imageUrl}" alt="${evento.title}" onerror="this.parentElement.textContent='Sin imagen'" /></div>`
    : `<div class="event-card-image">Sin imagen</div>`;

  return `
    <div class="event-card" onclick="loadEventDetail('${evento.id}')">
      ${imagenHtml}
      <div class="event-category">${evento.category}</div>
      <div class="event-title">${evento.title}</div>
      <div class="event-meta">${fecha}</div>
      <div class="event-meta">${evento.location}</div>
      ${evento.capacity > 0 ? `<div class="event-meta">Capacidad: ${evento.capacity}</div>` : ''}
    </div>`;
}

//   Cargar detalle de un evento    ─
// Consulta la query event(id) y confirmsByEvent para mostrar asistentes
async function loadEventDetail(idEvento) {
  showView('view-detail');
  const contenedor = document.getElementById('detail-content');
  contenedor.innerHTML = '<div class="loading">Cargando evento...</div>';

  const query = `
    query EventDetail($id: ID!, $eventId: ID!) {
      event(id: $id) {
        id title description category location startDate endDate
        imageUrl organizerName organizerId capacity status
      }
      confirmsByEvent(eventId: $eventId) {
        asistire talVez noIre
        confirms { id userId userName status note }
      }
    }`;

  try {
    const datos = await gql(query, { id: idEvento, eventId: idEvento });
    const e = datos.event;
    const asistencia = datos.confirmsByEvent;

    // Formatear fechas de inicio y fin
    const fechaInicio = new Date(e.startDate).toLocaleDateString('es-MX', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });

    // Bloque de imagen del detalle
    const imagenHtml = e.imageUrl
      ? `<div class="detail-image"><img src="${e.imageUrl}" alt="${e.title}" onerror="this.parentElement.textContent=''" /></div>`
      : `<div class="detail-image">Sin imagen</div>`;

    // Verificar si el usuario autenticado es el organizador del evento
    const userId = localStorage.getItem('userId');
    const esOrganizador = userId && e.organizerId === userId;
    const hayToken = !!localStorage.getItem('token');

    // Sección de RSVP (solo si hay sesión activa)
    const seccionRsvp = hayToken ? `
      <hr class="divider" />
      <h3 style="font-size:var(--fs-title); font-weight:var(--fw-semi); margin-bottom:var(--s-3);">
        Confirmar asistencia
      </h3>
      <div class="rsvp-segment" id="rsvp-segment">
        <button onclick="seleccionarRsvp('asistire')" class="selected" data-status="asistire">Asistiré</button>
        <button onclick="seleccionarRsvp('tal_vez')" data-status="tal_vez">Tal vez</button>
        <button onclick="seleccionarRsvp('no_ire')" data-status="no_ire">No iré</button>
      </div>
      <div class="form-group" style="max-width:400px">
        <label for="rsvpNote">Nota (opcional)</label>
        <input type="text" id="rsvpNote" placeholder="Agrega un comentario..." />
      </div>
      <div class="action-row">
        <button class="btn-primary" onclick="submitConfirm('${idEvento}')">Confirmar</button>
      </div>` : '';

    // Botones de edición/eliminación para el organizador
    const botonesOrganizador = esOrganizador ? `
      <button class="btn-danger" onclick="deleteEvent('${idEvento}')">Eliminar evento</button>` : '';

    // Lista de asistentes confirmados
    const listaAsistentes = asistencia && asistencia.confirms && asistencia.confirms.length > 0
      ? asistencia.confirms.map(c => `
          <div style="padding:var(--s-2) 0; border-bottom:1px solid var(--divider)">
            <span style="font-weight:var(--fw-medium)">${c.userName || 'Anónimo'}</span>
            <span class="confirm-status" style="margin-left:var(--s-3)">${labelRsvp(c.status)}</span>
            ${c.note ? `<span style="color:var(--text-secondary); font-size:var(--fs-meta); margin-left:var(--s-2)">— ${c.note}</span>` : ''}
          </div>`).join('')
      : '<div style="color:var(--text-tertiary); font-size:var(--fs-meta)">Nadie ha confirmado aún.</div>';

    contenedor.innerHTML = `
      <button class="btn-secondary" onclick="showView('view-events')" style="margin-bottom:var(--s-5)">
        Volver
      </button>
      ${imagenHtml}
      <div class="event-category">${e.category}</div>
      <h1 class="page-title" style="margin-bottom:var(--s-3)">${e.title}</h1>
      <div class="event-meta">${fechaInicio}</div>
      <div class="event-meta">${e.location}</div>
      <div class="event-meta">Organizado por ${e.organizerName || 'Desconocido'}</div>
      <p class="detail-description">${e.description}</p>
      ${botonesOrganizador}

      <hr class="divider" />
      <div class="attendance-section">
        <h3 style="font-size:var(--fs-title); font-weight:var(--fw-semi); margin-bottom:var(--s-4)">
          Asistentes
        </h3>
        <div class="attendance-counts">
          <div class="attendance-count-item">
            <div class="count">${asistencia ? asistencia.asistire : 0}</div>
            <div class="label">Asistiran</div>
          </div>
          <div class="attendance-count-item">
            <div class="count">${asistencia ? asistencia.talVez : 0}</div>
            <div class="label">Tal vez</div>
          </div>
          <div class="attendance-count-item">
            <div class="count">${asistencia ? asistencia.noIre : 0}</div>
            <div class="label">No iran</div>
          </div>
        </div>
        ${listaAsistentes}
      </div>

      ${seccionRsvp}`;
  } catch (e) {
    contenedor.innerHTML = `<div class="empty-state">Error: ${e.message}</div>`;
  }
}

//   Seleccionar estado RSVP en el segmento     
// Marca visualmente el botón seleccionado en el control segmentado
function seleccionarRsvp(estado) {
  document.querySelectorAll('#rsvp-segment button').forEach(b => {
    b.classList.toggle('selected', b.dataset.status === estado);
  });
}

//   Enviar confirmación de asistencia     ─
// Llama a la mutation addConfirm; el gateway inyecta userId desde el JWT
async function submitConfirm(idEvento) {
  // Leer el status seleccionado en el segmento
  const botonSeleccionado = document.querySelector('#rsvp-segment button.selected');
  const estado = botonSeleccionado ? botonSeleccionado.dataset.status : 'asistire';
  const nota   = document.getElementById('rsvpNote')?.value || '';

  const query = `
    mutation AddConfirm($eventId: ID!, $status: String!, $note: String) {
      addConfirm(eventId: $eventId, status: $status, note: $note) {
        id status
      }
    }`;

  try {
    await gql(query, { eventId: idEvento, status: estado, note: nota });
    // Recargar el detalle para mostrar la confirmación actualizada
    loadEventDetail(idEvento);
  } catch (e) {
    alert(`Error al confirmar: ${e.message}`);
  }
}

//   Crear un evento    ─
// Recoge los datos del formulario y llama a la mutation createEvent
async function crearEvento() {
  ocultarError('create-error');

  const titulo      = document.getElementById('evTitle').value.trim();
  const descripcion = document.getElementById('evDescription').value.trim();
  const categoria   = document.getElementById('evCategory').value;
  const ubicacion   = document.getElementById('evLocation').value.trim();
  const fechaInicio = document.getElementById('evStartDate').value;
  const fechaFin    = document.getElementById('evEndDate').value;
  const urlImagen   = document.getElementById('evImageUrl').value.trim();
  const capacidad   = parseInt(document.getElementById('evCapacity').value) || 0;

  // Validar campos obligatorios antes de enviar
  if (!titulo || !descripcion || !categoria || !ubicacion || !fechaInicio) {
    mostrarError('create-error', 'Completa los campos obligatorios: titulo, descripcion, categoria, ubicacion y fecha de inicio');
    return;
  }

  const query = `
    mutation CreateEvent(
      $title: String!, $description: String!, $category: String!,
      $location: String!, $startDate: String!, $endDate: String,
      $imageUrl: String, $capacity: Int
    ) {
      createEvent(
        title: $title, description: $description, category: $category,
        location: $location, startDate: $startDate, endDate: $endDate,
        imageUrl: $imageUrl, capacity: $capacity
      ) {
        id title
      }
    }`;

  try {
    const datos = await gql(query, {
      title:       titulo,
      description: descripcion,
      category:    categoria,
      location:    ubicacion,
      startDate:   new Date(fechaInicio).toISOString(),
      endDate:     fechaFin ? new Date(fechaFin).toISOString() : null,
      imageUrl:    urlImagen || null,
      capacity:    capacidad,
    });

    // Redirigir al detalle del evento recién creado
    loadEventDetail(datos.createEvent.id);
  } catch (e) {
    mostrarError('create-error', e.message);
  }
}

//   Eliminar un evento     
// Solo accesible para el organizador del evento
async function deleteEvent(idEvento) {
  if (!confirm('¿Seguro que quieres eliminar este evento? Esta acción no se puede deshacer.')) return;

  const query = `
    mutation DeleteEvent($id: ID!) {
      deleteEvent(id: $id) { success message }
    }`;

  try {
    await gql(query, { id: idEvento });
    showView('view-events');
    loadEvents();
  } catch (e) {
    alert(`Error al eliminar: ${e.message}`);
  }
}

//   Cargar mis confirmaciones   ─
// Consulta la query confirmsByUser y muestra la lista de RSVPs del usuario
async function loadMyConfirms() {
  const contenedor = document.getElementById('myconfirms-list');
  const userId = localStorage.getItem('userId');

  if (!userId) {
    contenedor.innerHTML = '<div class="empty-state">Inicia sesion para ver tus confirmaciones.</div>';
    return;
  }

  contenedor.innerHTML = '<div class="loading">Cargando...</div>';

  const query = `
    query ConfirmsByUser($userId: ID!) {
      confirmsByUser(userId: $userId) {
        id eventId userName status note createdAt
      }
    }`;

  try {
    const datos = await gql(query, { userId });
    const confirmaciones = datos.confirmsByUser;

    if (!confirmaciones || confirmaciones.length === 0) {
      contenedor.innerHTML = '<div class="empty-state">No has confirmado asistencia a ningun evento.</div>';
      return;
    }

    // Renderizar cada confirmación como tarjeta
    contenedor.innerHTML = confirmaciones.map(c => `
      <div class="confirm-card">
        <div>
          <div style="font-weight:var(--fw-medium); margin-bottom:var(--s-1)">Evento ${c.eventId}</div>
          ${c.note ? `<div style="font-size:var(--fs-meta); color:var(--text-secondary)">${c.note}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div class="confirm-status">${labelRsvp(c.status)}</div>
          <button class="btn-danger" style="padding:4px 0; font-size:var(--fs-meta)"
                  onclick="cancelConfirm('${c.id}')">Cancelar</button>
        </div>
      </div>`).join('');
  } catch (e) {
    contenedor.innerHTML = `<div class="empty-state">Error: ${e.message}</div>`;
  }
}

//   Cancelar una confirmación   ─
// Llama a la mutation cancelConfirm y recarga la lista
async function cancelConfirm(idConfirm) {
  if (!confirm('¿Cancelar esta confirmacion de asistencia?')) return;

  const query = `
    mutation CancelConfirm($id: ID!) {
      cancelConfirm(id: $id)
    }`;

  try {
    await gql(query, { id: idConfirm });
    loadMyConfirms(); // recargar la lista actualizada
  } catch (e) {
    alert(`Error al cancelar: ${e.message}`);
  }
}

//   Cargar perfil del usuario   ─
// Muestra los datos almacenados en localStorage (no requiere petición de red)
function loadProfile() {
  const contenedor = document.getElementById('profile-content');
  const nombre = localStorage.getItem('name');
  const correo = localStorage.getItem('email');
  const rol    = localStorage.getItem('role');

  if (!nombre) {
    contenedor.innerHTML = '<div class="empty-state">No hay sesion activa.</div>';
    return;
  }

  contenedor.innerHTML = `
    <div class="profile-card">
      <div class="profile-name">${nombre}</div>
      <div class="profile-field">${correo}</div>
      <div class="profile-field" style="text-transform:capitalize">${rol}</div>
      <hr class="divider" />
      <button class="btn-danger" onclick="logout()">Cerrar sesion</button>
    </div>`;
}

//   Inicialización     
// Al cargar la página: actualizar nav y cargar lista de eventos
actualizarNav();
loadEvents();
