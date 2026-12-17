# GDA · Ministerio de alabanza (versión tipo Setlio)

Nueva versión de *Cadenas GDA*. Usa el **mismo proyecto de Firebase (gda-alabanzas)**, así que las canciones que ya subieron siguen ahí.

## Qué trae

- **Canciones con acordes**: acordes sobre la letra o dentro de corchetes (`Cris[G]to`). Sirven C D E… y Do Re Mi…
- **Cambiar de tono** con − / + en cada canción, y un tono distinto por canción dentro de cada cadena.
- **Vista para cantantes**: el botón *Acordes* los oculta y deja solo la letra.
- **Varias cadenas guardadas en la nube**, con duplicar, PDF, TXT, imprimir y copiar para WhatsApp (con o sin acordes).
- **Modo escenario** (*Tocar cadena*): pantalla oscura, canción por canción, desplazamiento automático, deslizar para cambiar de canción y compatible con pedal bluetooth (AvPág / flechas).
- **Agenda** de cultos, ensayos y eventos especiales, con la cadena asignada, quién sirve y en qué; cada músico confirma o avisa que no puede, y puede añadirlo a su calendario.
- **Usuarios con rol**, creados por el administrador con usuario y contraseña:
  - **Administrador**: edita canciones, cadenas, agenda y usuarios.
  - **Músico**: ve las letras **con acordes**, cambia el tono para tocar y confirma su asistencia.
  - **Corista**: ve **solo las letras**, sin acordes ni tonos, y confirma su asistencia.
- **Modo en vivo** como antes (salas con código, partes y avisos), y ahora los músicos pueden abrir la hoja con acordes y seguir al director canción por canción.
- **Funciona sin internet** después de abrirla una vez: lo que cambies se sube al volver la conexión.

## Pasos en Firebase (una sola vez, unos 10 minutos)

Entra a <https://console.firebase.google.com> → proyecto **gda-alabanzas**.

1. **Activar el inicio de sesión**
   *Authentication* → *Comenzar* (si aparece) → pestaña *Método de acceso*:
   - Activa **Google** (elige un correo de asistencia y guarda).
   - Activa **Correo electrónico/contraseña** y guarda. Es necesario para los usuarios que tú creas.

2. **Autorizar el dominio donde está la app**
   *Authentication* → *Configuración* → *Dominios autorizados* → *Agregar dominio*.
   Agrega el dominio donde publicas la app, por ejemplo `tuusuario.github.io` (sin `https://` ni carpetas). `localhost` ya viene incluido.

3. **Publicar las reglas de seguridad**
   *Firestore Database* → pestaña *Reglas* → borra lo que haya, pega todo el contenido de `firestore.rules` → *Publicar*.

## Controles (diseño profesional)

- **Hoja de canción:** arriba solo tono, Acordes y el botón de ajustes (tamaño de letra, capo, escuchar). Abajo: Ensayar, Tocar en vivo y el menú **⋯** (agregar a cadena, editar, borrar).
- **Escenario:** abajo solo ◀, Acordes, Desplazar, ajustes y ▶. El botón de ajustes abre tamaño de letra, capo, metrónomo y dos columnas. Al tocar la letra se cierra.

## Novedades v31
- Arreglado: en computadora, tableta y algunos teléfonos, el perfil (panel del administrador) no abría y el En vivo se trababa después de una actualización. El aparato mezclaba la página guardada de la versión anterior con el código nuevo. Ahora la app lo detecta, borra lo guardado y se recarga sola una vez.

## Novedades v30
- Nuevo: el administrador puede cambiar, quitar y agregar los mensajes rápidos del chat del En vivo (Perfil → "Mensajes rápidos del chat del En vivo", uno por renglón, hasta 12). Todo el equipo los ve al momento. Si se deja vacío, vuelven los de siempre.

## Novedades v29
- Arreglado: con el modo proyector activado no se podían tocar las partes (Estrofa, Coro…) ni cambiar de canción en el En vivo. Ahora quien dirige siempre ve esos botones, y el proyector empieza apagado cada vez que se abre el En vivo.

## Novedades v28
- Nuevo: si alguien cambia una canción mientras tú la editas, la app te avisa antes de guardar y te deja elegir: "Guardar mi versión" o "Cancelar" (para revisar primero).
- Nuevo: aviso una hora antes de un culto o ensayo en el que estás asignado (mientras la app esté abierta en el celular o la computadora).
- Mejorado: el repertorio se muestra de 40 en 40, con el botón "Mostrar más", para que abra más rápido cuando hay muchas canciones.
- Mejorado: la cadena vacía muestra una guía clara en lugar de un texto suelto.

## Novedades v27
- Nuevo: modo proyector en el En vivo. El botón con icono de pantalla (en la barra de arriba) deja solo la letra, en blanco, grande y centrada, sin acordes, botones ni burbuja de chat. Para la iglesia o para proyectar en pantalla. Se recuerda en este dispositivo.

## Novedades v26
- Arreglado: en algunos navegadores (el de la app de Claude, el de WhatsApp o Facebook) el botón "Terminar" del En vivo y otras acciones que piden confirmación no hacían nada, porque esos navegadores bloquean las ventanitas del navegador. Ahora todas las preguntas ("¿Terminar el En vivo?", "¿Borrar…?", etc.) usan una ventana propia de la app.

## Novedades v25 (revisión completa)
**Cómo se publica ahora:** `publicar.bat` primero prepara la versión optimizada en la carpeta `www` (con `construir.mjs`, que usa esbuild) y luego la sube. El código que se edita sigue en la carpeta principal; `www` se genera sola, no se edita a mano.

Técnico
- La app abre al instante: los archivos de cada versión se guardan en el teléfono y se sirven desde ahí; cuando hay versión nueva, avisa para recargar.
- Código empaquetado y comprimido: al abrir se cargan 5 archivos en vez de 11, el código pesa la mitad (≈200 KB en vez de 404 KB) y se descargan ≈89 KB en vez de 112 KB.
- Menos lecturas de Firebase: solo se escuchan los eventos de los últimos 4 meses en adelante y el historial del último año. Lo anterior se carga al tocar "Ver eventos anteriores", al abrir Reportes o al hacer la copia de seguridad.
- Aviso de conexión: "Sin internet. Lo que cambies se guardará cuando vuelva la señal" y "Conectado de nuevo".
- Las canciones viejas con acordes entre corchetes se pasan solas al formato normal (lo hace el administrador al entrar, una vez).

Visual
- Menús "⋯ Más" en Canciones, Equipo y en cada evento, en lugar de muchos botones sueltos.
- Partes con nombre completo: Intro, Verso 1, Coro, Instr., Puente…
- Tarjetas de cadena con el próximo culto, la duración, la voz principal y el tono de cada canción.
- Pantallas vacías que dicen qué hacer, con su botón.

Funciones
- **Pad de fondo**: en el escenario (Ajustes) y en la hoja de la canción. Sigue el tono de cada canción y cambia suave al pasar a la siguiente. Tiene volumen.
- **Tono por cantante**: en la hoja de una canción, "Mi tono". En el editor de una cadena se elige la voz principal (o se toma la del evento) y las canciones salen en su tono, salvo las que el director cambió a mano.
- **Cambio de turno**: quien marca "No puedo" puede pedir que lo cubran; otro toca "Yo lo cubro"; el administrador aprueba y el turno cambia solo. Aparece en Inicio y en la Agenda.
- **Eventos que se repiten**: cada semana, cada 2 semanas o cada mes (el mismo día de la semana). Al editar o borrar uno, se pregunta si solo ese o también los siguientes.
- **Vista para batería** en el escenario: BPM grande y la estructura con la entrada de cada parte.
- **Canciones pedidas**: Canciones → ⋯ → Canciones pedidas. Se crea un enlace (`pedir.html`) para que la congregación pida canciones sin cuenta; se puede pausar o cambiar.
- **Agregar desde YouTube** (título y artista automáticos, video guardado, botones para buscar acordes) y **Pegar de una página** (quita publicidad, acomoda acordes y partes, saca título y tono). Desde el celular, "Compartir → GDA Alabanza" en un video también funciona (Android).
- Reglas de Firestore nuevas: `usuarios.tonos`, `eventos.cambios` y `eventos.ofertas`, colección `peticiones`.

## Novedades v24
- Arreglado: después de usar "Poner acordes", en "Escribir" los acordes salían entre corchetes dentro de la letra (`lo[G]s santos`). Ahora en "Escribir" siempre van en su renglón, encima de la letra, y así se guardan. Las canciones que ya quedaron con corchetes se arreglan solas al abrirlas en el editor y guardarlas.

## Novedades v23 (separar canciones)
- **Separar en varias canciones**: en la hoja de una canción → menú ⋯ → "Separar en varias canciones". Sirve cuando una canción guardada trae varias juntas (por ejemplo, un popurrí).
- La app marca sola dónde parece empezar cada canción; tocando un renglón se pone o se quita la marca. Se puede cambiar el título y el tono de cada una.
- La primera parte se queda en la misma canción y las demás se crean nuevas. La versión anterior queda en la papelera.
- Si la canción estaba en cadenas, las nuevas se agregan justo después, en orden.
- Al importar un PDF o TXT, cada canción tiene el botón "¿Trae varias canciones? Separarlas" (y avisa cuando parece que sí).
- Arreglado: al importar un TXT se perdían los renglones en blanco entre estrofas.

## Novedades v22 (nueva contraseña)
- En Equipo → tocar a la persona → **Nueva contraseña**. Sirve cuando alguien olvidó su clave (o para quitarle el acceso a quien la conozca).
- La persona sigue entrando con su mismo usuario; conserva permiso, instrumentos, foto, cumpleaños y turnos. Sus notas personales en las canciones no se pasan.
- Por dentro se crea una cuenta nueva y la colección `accesos` guarda qué cuenta corresponde a cada usuario. La cuenta vieja queda marcada como "reemplazada" y ya no puede entrar.
- Si la persona tiene un correo real, el botón dice **Enviar correo para nueva contraseña**.
- Las reglas de Firestore cambiaron (colección `accesos`).

## Novedades v21 (chat flotante)
- En el En vivo, cada mensaje nuevo aparece flotando arriba de la pantalla con la foto o iniciales y el nombre de quien lo envía. Se quita solo a los pocos segundos; al tocarlo se abre el chat.
- Si es una sugerencia de canción, el director puede tocar "Tocar" ahí mismo.
- Botón flotante del chat con el número de mensajes sin leer; se puede arrastrar a cualquier lado y recuerda dónde lo dejaste.
- En el chat, "Avisos: sí / no" apaga o enciende los mensajes flotantes. En pantalla completa (proyector) no aparecen.
- Arreglado: el primer mensaje de cada En vivo no avisaba.

## Novedades v20 (importar PDF)
- Se pueden elegir varios PDF o TXT a la vez; cada canción se separa sola.
- Corrección automática: une palabras partidas (sin mover los acordes), quita encabezados y números de página repetidos, detecta el tono y limpia los títulos.
- Cada canción muestra la lista de correcciones, una vista previa y el botón "Usar el texto original del PDF".
- Canciones repetidas: No guardar / Reemplazar (la anterior va a la papelera) / Guardar como otra.

## Novedades v18 (Inicio)

- **Versículo del día** (Reina-Valera 1909, ortografía actualizada), distinto cada día.
- **Mensaje del director:** el administrador lo escribe en Inicio y todo el equipo lo ve.
- **Accesos rápidos** según el rol.
- **Completa tu perfil:** foto, cumpleaños y fechas no disponibles, hasta terminarlo.
- **Pendientes** (administrador): solicitudes, turnos sin responder y canciones sin tono, duración o material.
- **Canciones para rescatar** y **Último En vivo**.

## Novedades v17

- **Fotos de perfil:** en Mi perfil → Cambiar foto. Se recorta y se achica sola.
- **Cumpleaños:** cada quien pone su fecha en Mi perfil; sale en Inicio (7 días antes) y en la Agenda.
- **Menú lateral** en computadora y tablet (pantallas de 1100 px o más).
- **Animaciones suaves** al cambiar de pantalla, abrir ventanas y pasar partes (se apagan si el teléfono tiene "reducir movimiento").
- **Proyección:** fondos Aurora y Luz suave con movimiento lento, y el logo del ministerio como marca de agua (botón Logo para quitarlo).
- **Material de ensayo:** cada canción puede tener varios enlaces (original, tutorial, pista sin voz, voces). Los de YouTube se ven dentro de la app.
- **Orden del culto:** en la cadena, Agregar momento (oración, ofrenda, predicación…) con minutos; la cadena muestra la duración total y la hora en que termina.
- **Duración por canción** en el editor.
- **Sugerir equipo** al crear un evento: propone quién sirve según disponibilidad y quién ha servido menos.
- **Enlace para invitados:** desde la cadena; abre `invitado.html` y se ve sin cuenta. Se actualiza solo al cambiar la cadena.
- **Cancionero PDF** en Canciones: portada, índice con páginas y todas las canciones.

## Novedades v14

- **Estilo personal:** en Mi perfil cada integrante elige Clásico, Escenario oscuro, Claro y suave o Encabezado de color. Se guarda en su cuenta y lo sigue a cualquier teléfono.
- **Cambiar mi contraseña** desde Mi perfil (para quien entra con usuario o correo y contraseña).
- **Papelera:** canciones, cadenas y eventos borrados quedan 30 días. Se restauran desde Mi perfil → Papelera o con **Deshacer** justo después de borrar.
- **Errores de la app:** si algo falla en el teléfono de alguien, el administrador lo ve en Mi perfil → Errores de la app.
- **Mis fechas no disponibles** (Agenda): cada quien marca los días que no puede. Al armar un evento, el director ve **No disponible** junto a esa persona.
- **Mi nota:** nota personal por canción (botón de ajustes de la hoja). Solo la ve quien la escribe.
- **Diagramas de acordes:** toca un acorde en la hoja para ver cómo se pone en guitarra y piano.
- **Reportes** (Equipo → Reportes): canciones más cantadas, las que hace más tiempo no se cantan y turnos por persona.
- **Seguridad:** el chat solo acepta el nombre real de quien escribe, y un ayudante solo puede agregar canciones al En vivo, no quitarlas.

## Primer uso

1. Publica los archivos de esta carpeta donde tenías la versión anterior (o en otra dirección).
2. **Tú entras primero** con tu cuenta de Google. La app te pide el nombre del ministerio y quedas como **administrador**.
3. Ve a *Equipo* → **Crear usuario** y por cada persona escribe:
   - su nombre,
   - un usuario simple (por ejemplo `ana.lopez`) o su correo real,
   - la contraseña (el botón *Generar* inventa una),
   - el rol: *Músico*, *Corista* o *Administrador*.
4. Al crearlo, la app te muestra los datos de acceso para **enviárselos por WhatsApp**. La contraseña no se vuelve a mostrar.
5. Cada persona entra escribiendo su usuario y contraseña en la pantalla de inicio.

Para cambiar el rol de alguien o quitarle el acceso, toca su nombre en *Equipo*.

**Si alguien olvida su contraseña:**
- Si le pusiste un correo real, toca *Olvidé mi contraseña* en la pantalla de inicio y le llega un correo.
- Si le pusiste un usuario simple, quítalo del equipo y créale un usuario nuevo con otro nombre (por ejemplo `ana.lopez2`). Cambiar la contraseña de otra persona desde la app necesitaría un servidor de pago de Firebase.

Si en ese dispositivo tenías una cadena armada en la versión anterior, la app te ofrece **guardarla en la nube**.

## Importante

- Al publicar las reglas nuevas, **la versión anterior (GDA-main) deja de poder leer y guardar canciones**, porque ahora hace falta iniciar sesión. Reemplázala por esta.
- Las canciones antiguas no tienen tono ni acordes: ábrelas, toca *Editar* y agrégalos cuando quieras. Sin acordes se ven como letra normal.
- Si al entrar con Google sale “dominio no autorizado”, falta el paso 2.
- Si al crear el ministerio o un usuario sale un error de permisos, falta el paso 3 (vuelve a pegar las reglas, cambiaron).
- Las coristas no ven acordes en ninguna parte de la app (canciones, cadenas, PDF, modo escenario ni modo en vivo).

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la app |
| `style.css` | Diseño |
| `app.js` | Funcionamiento (login, canciones, cadenas, agenda, equipo, escenario, en vivo) |
| `acordes.js` | Leer, transponer y dibujar acordes |
| `firebase-config.js` | Conexión con tu proyecto de Firebase (igual que antes) |
| `firestore.rules` | Reglas de seguridad para pegar en Firebase |
| `invitado.html`, `invitado.js` | Página para invitados (ver una cadena sin cuenta) |
| `diagramas.js` | Diagramas de acordes para guitarra y piano |
| `fuentes/` | Letra de los títulos (Fraunces, licencia libre OFL incluida) |
| `sw.js`, `manifest.json`, íconos | Instalarla en el teléfono y usarla sin internet |
