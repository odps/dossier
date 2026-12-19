# Rellenar formularios de candidatura (Form filler)

Cambio propio del fork («Xperia fork»). Dossier rellena los formularios de candidatura de las webs de empleo de las empresas a partir del perfil y de la candidatura. Funciona con Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Teamtailor, BambooHR, Workday, join.com y formularios normales en inglés o en español.

Reglas que no cambian:

- **Nunca envía el formulario.** Lo revisas y pulsas tú «Enviar».
- **Nunca toca CAPTCHAs ni comprobaciones antibots.** Tampoco intenta esquivarlos.
- **Nunca se inventa respuestas.** Usa solo lo que hay en el perfil, en la candidatura o en las respuestas que hayas guardado. Si no lo sabe, deja el campo vacío y lo marca en ámbar. Las respuestas de la IA son borradores que lees antes de rellenar; si Dossier no encuentra en el perfil en qué se apoya una, la deja con la nota «check it's true before sending» (con «Never invent experience» encendido, la vacía).
- **Las preguntas de diversidad** (género, etnia, discapacidad, veterano) se quedan sin tocar, salvo que hayas guardado una respuesta para ellas. Hay otras preguntas sensibles que nunca rellena: orientación sexual, pronombres, religión, estado civil, embarazo, antecedentes penales, salud, edad, nacionalidad, ciudadanía y comunidades a las que perteneces.
- **Las casillas de consentimiento** (privacidad, términos, bolsa de talento) siempre las marcas tú.
- **Nunca pulsa botones de envío ni de pasar de página** («Submit», «Apply», «Next», «Siguiente»…). Mientras rellena, corta cualquier envío que intente la página, también en sus iframes del mismo sitio.
- **Nunca rellena en LinkedIn, Indeed, InfoJobs ni Glassdoor** (en ningún país ni subdominio): el bookmarklet no lee la página, lo explica y enlaza a `/fill` para copiar las respuestas.

## Instalación

En Dossier, abre **Form filler** en la barra lateral (`/tools/form-filler`). Ábrelo desde la dirección pública, `https://xperia-web.tail36c376.ts.net:8443/`, y no desde `127.0.0.1`: el bookmarklet guarda la dirección desde la que lo instalaste.

- **Chrome o Edge en el ordenador.** Muestra la barra de marcadores (Ctrl+Mayús+B) y arrastra a ella el botón «Fill with Dossier».
- **Chrome en Android** (no admite extensiones):
  1. Pulsa «Copy the bookmarklet».
  2. Guarda cualquier página en marcadores y edita ese marcador. Ponle de nombre «Fill with Dossier» y pega lo copiado como URL.
  3. Para usarlo, abre el formulario, escribe «Fill with Dossier» en la barra de direcciones y toca el marcador en las sugerencias.
- Si el navegador bloquea la ventana emergente, permite las ventanas emergentes para esa web.

En la misma página puedes guardar respuestas que el perfil no tiene. Se guardan cifradas con `DOSSIER_SECRET` y no salen en las exportaciones:

- cómo conociste la oferta;
- si tienes permiso de trabajo y si necesitas visado (una respuesta para todas las ofertas; la ventana te pide comprobarla en cada formulario);
- las respuestas de diversidad, escritas tal como las ponen los formularios: «Decline to self-identify», «Prefiero no decirlo»…

**Make a new bookmarklet** cambia la clave. Los bookmarklets anteriores dejan de funcionar en todos los dispositivos.

### Bookmarklet nuevo (diciembre de 2026)

El bookmarklet actual («build 2», unos 31 KB) elige opciones en los desplegables modernos (como el react-select de Greenhouse), pulsa los botones Sí/No de Ashby y agrupa las casillas de una misma pregunta. **Hay que reinstalarlo una vez**: arrastra o copia otra vez el botón desde Form filler y sustituye el marcador. El antiguo sigue rellenando como antes, pero no elige en esos controles ni rellena solo tras validar; la ventana avisa con «Get the new bookmarklet».

## Uso

1. Abre el formulario en la web de la empresa. El navegador tiene que tener abierta la sesión de la pasarela y de Dossier.
2. Pulsa «Fill with Dossier». Se abre una ventana de Dossier (en Android, una pestaña) que muestra:
   - qué web lo pide;
   - la candidatura que Dossier cree que corresponde (por la URL de la oferta o por el nombre de la empresa). Puedes cambiarla o elegir «None», y entonces usa solo el perfil;
   - cada campo con lo que pondría, agrupado en «Dossier fills», «Needs you» y «Left alone». Todo se puede editar y copiar.
3. Si quieres, pulsa **Draft N answers with AI** para las preguntas abiertas. Usa `answer-form@1`: una sola llamada con el perfil sin nombre ni contacto, la oferta, los hechos de la candidatura y las preguntas del formulario envueltas como texto no fiable; nunca las notas. Nunca manda preguntas de consentimiento, sensibles, de diversidad, de visado, de salario ni las que piden «tus propias palabras». Una opción tiene que ser literal de la lista. Si el perfil no basta, deja el campo vacío y dice qué falta; si redacta algo cuya base no encuentra, lo marca para comprobar. Hay un límite de 12 peticiones por hora, de hasta 10 preguntas cada una.
4. Pulsa **Fill the form on …**. Los PDF de la candidatura (CV adaptado y carta) se adjuntan si eliges esa candidatura y el formulario tiene campos de archivo.
5. Vuelve a la página:
   - **verde**: rellenado y comprobado (la página muestra el valor elegido, o el nombre del archivo adjunto);
   - **ámbar**: tienes que revisarlo o rellenarlo (con borde discontinuo si Dossier lo dejó vacío). También cuando la página no confirma lo elegido, lo cambia o lo vuelve a pintar, o cuando la opción se parece pero no es literal;
   - **sin marca**: no se ha tocado.

   Un panel abajo a la derecha lista lo pendiente; cada elemento lleva al campo.
6. Revisa el formulario y envíalo tú. Dossier no marca la candidatura como enviada.

Opciones al rellenar:

- Dejar una nota en la candidatura («Filled the application form on boards.greenhouse.io…», sin los valores).
- Guardar en esa nota las respuestas a las preguntas, para reutilizarlas.
- **Remember these answers**: tras rellenar, «For <empresa>» o «For every company» guarda, cifradas, las respuestas que escribiste tú (nunca los borradores de la IA) para el siguiente formulario que pregunte lo mismo. Se borran al año de guardarlas; si las vuelves a guardar, el año empieza de nuevo.

Algunas webs suben el CV en cuanto se adjunta, antes de que envíes nada.

En formularios de varios pasos (Workday), pulsa **Read the page again** en cada paso. Si la página se recarga entera, vuelve a pulsar el bookmarklet.

Si un formulario no se deja rellenar, en la misma ventana tienes **All your answers, to copy**: cada respuesta con su botón de copiar. Abriendo `/fill` directamente tienes lo mismo sin formulario.

## Candidaturas preparadas: rellenar tras validar

Dossier puede dejar una candidatura lista en **Ready to validate** (`/queue`): revisa el CV y la carta, comprueba que la oferta sigue abierta y redacta las respuestas del formulario. Lo hace sola si está activado «Make applications ready to send on their own» (Settings → Job agent) o cuando eliges **Prepare to send** en el menú de la candidatura.

- **El formulario se lee** por la API pública de Greenhouse (documentada) o de Workable (no documentada; si falla, como en el resto). En Ashby, Lever, SmartRecruiters, Workday o webs propias no se puede leer desde el servidor: se usan los campos que dio la página la última vez que pulsaste el bookmarklet y, al abrir `/fill` con una candidatura validada, la IA redacta una vez lo que falte (dentro del límite de 12 por hora y del presupuesto del mes). Tú lo lees y pulsas Fill.
- **En la cola** respondes las dudas, editas las respuestas y pulsas **Open the form**: un enlace normal a la web de la empresa. Eso es validar.
- **Relleno sin otro clic.** Si en Form filler está activado «Fill on its own after you validate» (encendido por defecto), al pulsar el bookmarklet en ese formulario se rellena solo, una vez. Solo si:
  - el origen real del mensaje (el que da el navegador, nunca la URL que declara la página) es el del formulario o la oferta validados; en webs de empleo compartidas por muchas empresas, además, la misma página;
  - la página es https, el bookmarklet es el nuevo y es el de esta instalación;
  - validaste hace menos de 24 horas, la candidatura no está enviada y no se ha rellenado ya (el servidor lo reclama una sola vez);
  - no falta nada obligatorio ni ha cambiado ningún campo respecto a lo validado.

  Si algo de eso falla, la ventana espera a que pulses Fill.
- **Al volver**, la cola pregunta **Did you send it?**. Solo «Yes, I sent it» marca la candidatura como enviada.

## Qué rellena

| Dato | De dónde sale |
| --- | --- |
| Nombre, apellidos (también primer y segundo apellido), nombre completo | Perfil. Con tres palabras o más, la división es una suposición y se marca para revisar. |
| Email, teléfono, prefijo del país y número sin prefijo | Perfil. El prefijo solo se saca de un teléfono escrito con «+». |
| Ciudad, país, ubicación, dirección | Perfil. Para el país, el desplegable acepta el nombre en varios idiomas. |
| LinkedIn, GitHub, web o portfolio | Perfil. GitHub y portfolio salen de los campos nuevos o, si no están, de la web. |
| Empresa y puesto actuales | La experiencia marcada como actual, sin contar el voluntariado. |
| Años de experiencia, estudios, centro de estudios | Perfil. |
| Idiomas y nivel de un idioma | Perfil. Los niveles se buscan en inglés y en español (C1 → «Advanced» o «Avanzado»). |
| Pretensión salarial, preaviso, fecha de incorporación, permiso de conducir | Campos nuevos del perfil (ver abajo). |
| Disponibilidad para mudarse | El apartado «dónde quiere trabajar» del perfil, solo si ya lo has revisado. |
| Permiso de trabajo y visado | Las respuestas guardadas, siempre para revisar. La ventana muestra el «work permit» del perfil como pista. |
| Cómo conociste la oferta | La respuesta guardada. |
| Carta de presentación como texto | La carta de la candidatura, del saludo a la firma. |
| CV y carta en PDF | Los PDF de la candidatura (`/api/pdf`). |
| Fecha de nacimiento | Perfil, siempre para revisar. En formularios en español, como dd/mm/aaaa. |

Nunca rellena: el salario actual, a quién conoces en la empresa, la segunda línea de la dirección, contraseñas, consentimientos, las preguntas sensibles ni los datos de otra persona (contacto de emergencia, referencias, tu responsable). Una pregunta de años sobre algo concreto («años con Kubernetes») solo recibe los años de esa habilidad en el perfil, nunca el total; las de permiso de trabajo leen la negación («sin necesitar visado»).

## Cómo funciona (y por qué es seguro)

- **El bookmarklet** es un script en una URL `javascript:` que lleva dentro la dirección de Dossier y una clave de esta instalación. Las webs de empleo suelen bloquear con su CSP las peticiones a otros dominios y los scripts externos, así que el bookmarklet no carga nada ni llama a Dossier: solo abre la ventana `/fill?from=<origen de la página>`.
- **La ventana `/fill`** es una página de Dossier normal, con su CSP y con la cookie de la pasarela y de Dossier, porque la abres tú en tu navegador. Habla con la página por `postMessage`:
  1. La ventana saluda solo al origen de `from` (nunca a `*`). El navegador solo entrega el mensaje si la página de verdad está en ese origen.
  2. El bookmarklet acepta mensajes solo del origen de Dossier que lleva dentro y solo de la ventana que abrió. Contesta con la lista de campos: etiquetas, tipos y opciones, nunca los valores que ya tenga la página.
  3. La ventana acepta mensajes solo de ese origen y de esa ventana. Comprueba la clave en el servidor y muestra el plan.
  4. Hasta que pulsas **Fill**, no se envía nada a la página (salvo el relleno sin otro clic de un formulario que validaste, con las condiciones de arriba). Entonces se envían solo los valores de los campos que hay en el formulario.
- **La clave** no se guarda. Es un HMAC de un contador (`formFillerGeneration`) con una clave derivada de `DOSSIER_SECRET`. Una página que abra `/fill` sin la clave buena no consigue que se rellene nada: la ventana lo dice y solo ofrece copiar.
- **Otras protecciones**: `frame-ancestors 'none'` se mantiene. Las acciones son Server Actions con sesión y mismo origen. Los borradores de IA tienen límite de uso y caducan con los demás jobs («Keep task data for»).
- **Lo que se guarda:** la nota opcional en la candidatura y, para las candidaturas preparadas, las respuestas y la revisión cifradas con `DOSSIER_SECRET` (tabla `Preparation`), que se borran 90 días después de enviar o cerrar la candidatura. Los campos del formulario (etiquetas y opciones de la web) se guardan en claro: no son datos tuyos. Solo se guardan los de una página del sitio de la propia oferta o de su formulario (por el origen que da el navegador, nunca por lo que dice la página), o los de una candidatura que elegiste tú en la ventana: otra web que se titule igual no deja su formulario en tu candidatura. Ver `PRIVACY.md`.

Si la sesión de la pasarela ha caducado, la ventana pasa por `/_hs/_login`, cuya COOP es `same-origin`, y pierde el vínculo con la página. Inicia sesión y vuelve a pulsar el bookmarklet.

## Limitaciones

- **Formularios en un iframe de otro dominio.** Es el caso de un Greenhouse incrustado en la web de la empresa. El bookmarklet no puede entrar; lo detecta y ofrece un enlace para abrir el formulario en su propia pestaña. Los iframes del mismo dominio y los shadow DOM abiertos sí se leen.
- **Controles propios de cada web.** Dossier abre el desplegable, elige la opción literal y comprueba lo que muestra la página; nunca pulsa Intro. Si no lo consigue, lo deja en ámbar. Con un campo de lugar con sugerencias, si la página no confirma la elección, sale en ámbar aunque el texto coincida. Los eventos sintéticos pueden fallar en alguna web: está probado en jsdom, no en páginas reales.
- **Archivos de «autofill».** Un campo para importar el CV y rellenar el formulario («Autofill with resume», «autocompletar», «parse») se deja sin tocar.
- **Webs con COOP `same-origin`.** Si la propia web de empleo lo pone, la ventana no recibe el formulario y solo queda copiar las respuestas.
- **Webs que bloquean bookmarklets.** Si la CSP de una web los bloquea (Chrome suele permitirlos), usa también la copia de respuestas.
- **Archivos.** Se adjuntan con `DataTransfer`. Algunas zonas de «arrastrar y soltar» solo hacen caso al soltar; entonces el campo queda en ámbar y lo adjuntas tú.
- **Fechas en campos de texto.** El formato se deduce del idioma de la página y siempre se marca para revisar.
- **El prefijo del país** solo sale de un teléfono escrito con «+».
- **La propia página.** Ve lo que se rellena, como con cualquier autocompletado. Una web maliciosa podría interceptar el bookmarklet y leer su clave. Aun así no se rellena nada sin tu clic, salvo en el formulario que validaste, en su propio origen y una sola vez; y puedes cambiar la clave. Si validas una oferta falsa, su web recibe tus datos igual que si rellenaras a mano.
- **Android.** Mientras la ventana de Dossier está delante, la pestaña de la web va más lenta; un formulario con muchos desplegables puede tardar. La ventana espera hasta 60 s.

## Para desarrollar

- La lógica está en `src/lib/form-filler/`:
  - `scan.ts`: lee el formulario.
  - `match.ts`: decide qué pide cada campo y qué respuesta darle. Es puro y lo usan la ventana y los tests.
  - `fill.ts`, `controls.ts` y `dom.ts`: rellenan la página, eligen en los desplegables y cortan los envíos.
  - `bookmarklet/`: el script (`main.ts`, `apply.ts`) y su panel.
  - `window.ts` y `origin.ts`: la parte de la ventana y los sitios donde nunca rellena.
  - `context.ts`, `answers.ts`, `settings.ts`, `answers-job.ts`: la parte del servidor.
  - `form-source.ts`, `prepared.ts`, `auto.ts`, `application-match.ts`: el formulario leído por API, las respuestas preparadas y cuándo rellena solo. La preparación está en `src/lib/preparation/` y la cola en `src/app/(app)/queue/`.
- La ventana está en `src/app/fill/` y los ajustes en `src/app/(app)/tools/form-filler/`.
- El bookmarklet se compila con esbuild en `bookmarklet-code.generated.ts`: `yarn bookmarklet`. Un test falla si no está al día.
- **Pendiente al integrar la rama del perfil.** `src/lib/form-filler/profile-extras.ts` lee por nombre, de forma defensiva, los campos que añade la otra rama: `githubUrl`, `portfolioUrl`, `salaryExpectationMin`, `salaryExpectationTarget`, `salaryCurrency`, `noticePeriod`, `availableFrom`, `workPermit`, `drivingLicence` y `targetRoles`. Después del merge, cambia `pick()` por el acceso tipado. Está marcado en el propio fichero.
- Tests:
  - `forms.test.tsx`: formularios de ejemplo de cada web.
  - `bookmarklet.test.tsx`: el bookmarklet compilado, con el protocolo completo.
  - `match.test.ts`, `answers.test.ts`, `window.test.ts`.
  - `form-filler.db.test.ts` y `src/app/fill/*.test.*`.
