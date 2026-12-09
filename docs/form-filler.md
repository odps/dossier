# Rellenar formularios de candidatura (Form filler)

Cambio propio del fork («Xperia fork»). Dossier rellena los formularios de candidatura de las webs de empleo de las empresas a partir del perfil y de la candidatura. Funciona con Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Teamtailor, BambooHR, Workday, join.com y formularios normales en inglés o en español.

Reglas que no cambian:

- **Nunca envía el formulario.** Lo revisas y pulsas tú «Enviar».
- **Nunca toca CAPTCHAs ni comprobaciones antibots.** Tampoco intenta esquivarlos.
- **Nunca se inventa respuestas.** Usa solo lo que hay en el perfil, en la candidatura o en las respuestas que hayas guardado. Si no lo sabe, deja el campo vacío y lo marca en ámbar. Las respuestas de la IA son borradores que lees y apruebas antes de rellenar.
- **Las preguntas de diversidad** (género, etnia, discapacidad, veterano) se quedan sin tocar, salvo que hayas guardado una respuesta para ellas. Hay otras preguntas sensibles que nunca rellena: orientación sexual, pronombres, religión, estado civil, embarazo, antecedentes penales y salud.
- **Las casillas de consentimiento** (privacidad, términos, bolsa de talento) siempre las marcas tú.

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

## Uso

1. Abre el formulario en la web de la empresa. El navegador tiene que tener abierta la sesión de la pasarela y de Dossier.
2. Pulsa «Fill with Dossier». Se abre una ventana de Dossier (en Android, una pestaña) que muestra:
   - qué web lo pide;
   - la candidatura que Dossier cree que corresponde (por la URL de la oferta o por el nombre de la empresa). Puedes cambiarla o elegir «None», y entonces usa solo el perfil;
   - cada campo con lo que pondría, agrupado en «Dossier fills», «Needs you» y «Left alone». Todo se puede editar y copiar.
3. Si quieres, pulsa **Draft N answers with AI** para las preguntas abiertas. Usa la tarea *Ask* (`answer-question`) con el perfil, la oferta y los datos de la candidatura, nunca las notas. Si el perfil no basta, la IA no inventa: deja el campo vacío y dice qué falta. Hay un límite de 12 peticiones por hora, de hasta 10 preguntas cada una.
4. Pulsa **Fill the form on …**. Los PDF de la candidatura (CV adaptado y carta) se adjuntan si eliges esa candidatura y el formulario tiene campos de archivo.
5. Vuelve a la página:
   - **verde**: rellenado;
   - **ámbar**: tienes que revisarlo o rellenarlo (con borde discontinuo si Dossier lo dejó vacío);
   - **sin marca**: no se ha tocado.

   Un panel abajo a la derecha lista lo pendiente; cada elemento lleva al campo.
6. Revisa el formulario y envíalo tú. Dossier no marca la candidatura como enviada.

Opciones al rellenar:

- Dejar una nota en la candidatura («Filled the application form on boards.greenhouse.io…», sin los valores).
- Guardar en esa nota las respuestas a las preguntas, para reutilizarlas.

En formularios de varios pasos (Workday), pulsa **Read the page again** en cada paso. Si la página se recarga entera, vuelve a pulsar el bookmarklet.

Si un formulario no se deja rellenar, en la misma ventana tienes **All your answers, to copy**: cada respuesta con su botón de copiar. Abriendo `/fill` directamente tienes lo mismo sin formulario.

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

Nunca rellena: el salario actual, a quién conoces en la empresa, la segunda línea de la dirección, contraseñas, consentimientos ni las preguntas sensibles.

## Cómo funciona (y por qué es seguro)

- **El bookmarklet** es un script en una URL `javascript:` que lleva dentro la dirección de Dossier y una clave de esta instalación. Las webs de empleo suelen bloquear con su CSP las peticiones a otros dominios y los scripts externos, así que el bookmarklet no carga nada ni llama a Dossier: solo abre la ventana `/fill?from=<origen de la página>`.
- **La ventana `/fill`** es una página de Dossier normal, con su CSP y con la cookie de la pasarela y de Dossier, porque la abres tú en tu navegador. Habla con la página por `postMessage`:
  1. La ventana saluda solo al origen de `from` (nunca a `*`). El navegador solo entrega el mensaje si la página de verdad está en ese origen.
  2. El bookmarklet acepta mensajes solo del origen de Dossier que lleva dentro y solo de la ventana que abrió. Contesta con la lista de campos: etiquetas, tipos y opciones, nunca los valores que ya tenga la página.
  3. La ventana acepta mensajes solo de ese origen y de esa ventana. Comprueba la clave en el servidor y muestra el plan.
  4. Hasta que pulsas **Fill**, no se envía nada a la página. Entonces se envían solo los valores de los campos que hay en el formulario.
- **La clave** no se guarda. Es un HMAC de un contador (`formFillerGeneration`) con una clave derivada de `DOSSIER_SECRET`. Una página que abra `/fill` sin la clave buena no consigue que se rellene nada: la ventana lo dice y solo ofrece copiar.
- **Otras protecciones**: `frame-ancestors 'none'` se mantiene. Las acciones son Server Actions con sesión y mismo origen. Los borradores de IA tienen límite de uso y caducan con los demás jobs («Keep task data for»).
- **Lo único que se guarda** es la nota opcional en la candidatura.

### Cabecera COOP

Para que la ventana pueda hablar con la página que la abrió, `/fill` no puede llevar `Cross-Origin-Opener-Policy: same-origin`. `next.config.ts` lo quita solo en `/fill` y pone `unsafe-none`; el resto de páginas siguen con `same-origin`.

**Hay que cambiar la pasarela del homeserver.** `securityHeaders` pone `Cross-Origin-Opener-Policy: same-origin` en todas las respuestas, y el `ReverseProxy` añade la de Dossier detrás. El resultado son dos valores, «same-origin, unsafe-none». Chrome probablemente los toma como cabecera no válida y la ignora (por eso puede que funcione ya), pero no hay que depender de eso. Propuesta para `cmd/gateway/site.go`, en el `ModifyResponse` de `siteProxy`: si la app manda su propia COOP, se usa la suya.

```go
if resp.Header.Get("Cross-Origin-Opener-Policy") != "" {
	w.Header().Del("Cross-Origin-Opener-Policy")
}
```

Arregla además la cabecera duplicada que llevan hoy las demás páginas de Dossier.

Si la sesión de la pasarela ha caducado, la ventana pasa por `/_hs/_login`. Esa página tiene COOP `same-origin`, así que la ventana pierde el vínculo con la página. Inicia sesión y vuelve a pulsar el bookmarklet.

## Limitaciones

- **Formularios en un iframe de otro dominio.** Es el caso de un Greenhouse incrustado en la web de la empresa. El bookmarklet no puede entrar; lo detecta y ofrece un enlace para abrir el formulario en su propia pestaña. Los iframes del mismo dominio y los shadow DOM abiertos sí se leen.
- **Controles propios de cada web.** Ashby usa botones Sí/No y Workday desplegables que no son `<select>`; el «location» de Greenhouse es un react-select. Dossier no los elige: escribe el texto en los combobox (en ámbar) y deja el resto para ti.
- **Webs con COOP `same-origin`.** Si la propia web de empleo lo pone, la ventana no recibe el formulario y solo queda copiar las respuestas.
- **Webs que bloquean bookmarklets.** Si la CSP de una web los bloquea (Chrome suele permitirlos), usa también la copia de respuestas.
- **Archivos.** Se adjuntan con `DataTransfer`. Algunas zonas de «arrastrar y soltar» solo hacen caso al soltar; entonces el campo queda en ámbar y lo adjuntas tú.
- **Fechas en campos de texto.** El formato se deduce del idioma de la página y siempre se marca para revisar.
- **El prefijo del país** solo sale de un teléfono escrito con «+».
- **La propia página.** Ve lo que se rellena, como con cualquier autocompletado. Una web maliciosa podría interceptar el bookmarklet y leer su clave. Aun así no se rellena nada sin tu clic, y puedes cambiar la clave.

## Para desarrollar

- La lógica está en `src/lib/form-filler/`:
  - `scan.ts`: lee el formulario.
  - `match.ts`: decide qué pide cada campo y qué respuesta darle. Es puro y lo usan la ventana y los tests.
  - `fill.ts`: rellena la página.
  - `bookmarklet/`: el script y su panel.
  - `window.ts`: la parte de la ventana.
  - `context.ts`, `answers.ts`, `settings.ts`, `answers-job.ts`: la parte del servidor.
- La ventana está en `src/app/fill/` y los ajustes en `src/app/(app)/tools/form-filler/`.
- El bookmarklet se compila con esbuild en `bookmarklet-code.generated.ts`: `yarn bookmarklet`. Un test falla si no está al día.
- **Pendiente al integrar la rama del perfil.** `src/lib/form-filler/profile-extras.ts` lee por nombre, de forma defensiva, los campos que añade la otra rama: `githubUrl`, `portfolioUrl`, `salaryExpectationMin`, `salaryExpectationTarget`, `salaryCurrency`, `noticePeriod`, `availableFrom`, `workPermit`, `drivingLicence` y `targetRoles`. Después del merge, cambia `pick()` por el acceso tipado. Está marcado en el propio fichero.
- Tests:
  - `forms.test.tsx`: formularios de ejemplo de cada web.
  - `bookmarklet.test.tsx`: el bookmarklet compilado, con el protocolo completo.
  - `match.test.ts`, `answers.test.ts`, `window.test.ts`.
  - `form-filler.db.test.ts` y `src/app/fill/*.test.*`.
