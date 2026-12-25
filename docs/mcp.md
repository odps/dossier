# Herramientas MCP de Dossier para agentes externos

Dossier es también un servidor MCP (Streamable HTTP) en `/api/mcp`. Además de las herramientas del conector de Claude de upstream (`get_profile`, `search_jobs`, `save_application`…), este fork añade una suite `dossier_*` para que un agente externo lea y cambie la configuración, los ajustes de la cuenta y los perfiles.

Código: `src/lib/connector/` (`suite.ts`, `settings-tools.ts`, `profile-tools.ts`, `account-tools.ts`) y la ruta `src/app/api/mcp/route.ts`.

## Cómo están hechas

- **Mismas reglas que la web.** Cada cambio pasa por la misma Server Action (y el mismo esquema zod) que usa la pantalla correspondiente; una herramienta no puede guardar nada que la interfaz no permita. Las herramientas se ejecutan «con sesión» (`asSignedIn` en `src/lib/action.ts`) solo después de que `/api/mcp` haya comprobado quién llama.
- **Nombres:** `dossier_<área>[_<objeto>]_<verbo>`, en snake_case, igual que sus parámetros y respuestas.
  - `get` y `list` solo leen (`readOnlyHint`).
  - `update` cambia los campos dados y deja el resto.
  - `save` añade (sin `id`) o cambia (con `id`).
  - `delete` borra y exige `confirm: true` (`destructiveHint`); el agente debe preguntar antes.
  - `secret_set` escribe una clave: nunca se devuelve.
  - `run` y `test` ponen algo en marcha.
- **Listas por páginas:** `offset` y `limit` (hasta 100); la respuesta trae `total` y `next_offset` (`null` en la última).
- **Errores:** respuesta con `isError` y el mensaje que vería el usuario en la web (con el campo que falla). Un error inesperado se registra sin datos y se responde en general.
- **Perfil por defecto:** las `dossier_profile_*` actúan sobre el perfil que Dossier tiene abierto (`dossier_profiles_switch` lo cambia); `profile` acepta nombre o id. Las herramientas antiguas (`get_profile`…) siguen usando el primero.

## Herramientas

### Cuenta

| Herramienta | Qué hace |
|---|---|
| `dossier_account_info` | Quién está conectado (cuenta de la pasarela u OAuth), versión, dirección, perfiles, aplicaciones, zona horaria y si la IA está lista. Empezar aquí. |
| `dossier_account_export` | Qué contiene la exportación completa y el enlace para descargarla (`/api/export`, abrir en un navegador con sesión). No devuelve el fichero. |

### Ajustes

| Herramienta | Qué hace |
|---|---|
| `dossier_settings_get` | Ajustes por grupo: `general` (formato de fecha, papel, idioma, zona horaria), `documents` (tono, patrón de nombre de fichero, diseño apto para ATS, temas), `ai` (proveedor, modelo, esfuerzo, tope mensual y precios en €, idioma de los estudios), `job_search` (portales y campos), `agent` (horario del agente, nota mínima, día de ofertas antiguas, preparar candidaturas, relleno tras validar), `scoring`, `notifications`, `google` (enlace con Gmail, solo lectura), `data` (copias), `usage` (tokens de IA por periodo y gasto del mes en €) y `connector`. Nunca devuelve claves: solo `set`, `env`, `none` o `unreadable`. |
| `dossier_settings_update` | Cambia los ajustes dados: documentos y localización, comportamiento de la IA (creatividad, modo estricto, idioma de los estudios), copias y retención, recordatorios, horario del agente de empleo (`agent_min_odds`, `agent_backlog_day`), `prepare_applications` y `form_auto_fill`. Si uno se rechaza, dice cuáles se guardaron. |
| `dossier_settings_ai_update` | El modelo de la IA, en el servidor que ya hay, y el tiempo máximo por petición. |
| `dossier_settings_secret_set` | Solo escritura: guarda cifrada o borra la clave de un portal de empleo, como los campos enmascarados de la web. La respuesta solo dice si hay clave. |
| `dossier_settings_test` | Prueba la conexión de la IA (gasta unos tokens), lista sus modelos, o prueba un portal o un modelo de puntuación. |
| `dossier_settings_job_search_update` | Enciende o apaga un portal y guarda sus campos (no las claves). El de la Bundesagentur exige `accept_note: true`. |
| `dossier_backup_run` | Escribe ahora una copia (como la nocturna) en la carpeta de copias del servidor. |
| `dossier_agent_searches_list` | Las búsquedas periódicas del agente de empleo. |
| `dossier_agent_search_save` | Añade o cambia una búsqueda periódica (máximo tres) y la mueve arriba o abajo. |
| `dossier_agent_search_delete` | Borra una búsqueda periódica (`confirm: true`). |
| `dossier_notifications_list` | Canales de avisos (correo, webhook, ntfy), sus eventos y el registro de envíos. Sin secretos. |
| `dossier_notification_channel_save` | Cambia un canal que ya existe: nombre, eventos, «solo si hay novedades» y reanudarlo si está en pausa. |
| `dossier_notification_channel_delete` | Borra un canal (`confirm: true`). |
| `dossier_notification_channel_test` | Envía un aviso de prueba por un canal. |

### Perfiles

| Herramienta | Qué hace |
|---|---|
| `dossier_profiles_list` | Los perfiles con su fuerza, cuál está abierto y cuál es el primero. |
| `dossier_profiles_create` | Crea un perfil vacío (con `levels`) o copia de otro (`copy_from`), y lo abre. |
| `dossier_profiles_rename` | Cambia el nombre de un perfil. |
| `dossier_profiles_delete` | Borra un perfil (`confirm: true`); el último no se puede borrar. |
| `dossier_profiles_switch` | Abre otro perfil: la web lo muestra y las `dossier_profile_*` lo usan por defecto. |
| `dossier_profile_get` | El perfil entero con ids: datos básicos y de contacto, titular y resumen, preferencias de empleo, niveles y dónde quiere trabajar, ajustes del CV base y cada sección. `section` pide solo una parte; las listas van por páginas. Nunca devuelve la foto. |
| `dossier_profile_basics_update` | Nombre, contacto, dirección, enlaces, fecha de nacimiento, titular y resumen (solo estos dos son de cada perfil). |
| `dossier_profile_preferences_update` | Puestos buscados, salario esperado, plazo de preaviso, disponibilidad, permiso de trabajo, carné de conducir, GitHub y portafolio, niveles y lugar de trabajo. |
| `dossier_profile_settings_update` | CV base: tema, idioma, «ajustar a una página», orden de las aptitudes, secciones ocultas y su orden; foto y si sale en los CV. |
| `dossier_profile_experience_save` | Añade o cambia un puesto (o voluntariado) y vincula o desvincula aptitudes por nombre. |
| `dossier_profile_education_save` | Añade o cambia formación. |
| `dossier_profile_project_save` | Añade o cambia un proyecto y sus aptitudes. |
| `dossier_profile_skill_save` | Añade o cambia una aptitud: grupo, nivel (BEGINNER…EXPERT) y años. |
| `dossier_profile_language_save` | Añade un idioma o cambia su nivel (NATIVE, C2…A1). Compartido por todos los perfiles. |
| `dossier_profile_certification_save` | Añade o cambia una certificación. |
| `dossier_profile_publication_save` | Añade o cambia una publicación. |
| `dossier_profile_reference_save` | Añade o cambia una referencia. |
| `dossier_profile_custom_section_save` | Añade o cambia una sección propia (título, formato, qué cuenta como). |
| `dossier_profile_custom_item_save` | Añade o cambia un elemento de una sección propia. |
| `dossier_profile_fact_save` | Añade o cambia un «dato sobre mí» para la IA (nunca sale en un documento). |
| `dossier_profile_entry_delete` | Borra una entrada de cualquier sección por su id (`confirm: true`). |
| `dossier_profile_reorder` | Ordena a mano una sección (lista de ids completa) o vuelve al orden por fecha. |

## Conectar un agente a través de la pasarela

`homeserver.example.ts.net` es un marcador: pon la dirección pública de tu homeserver.

En el móvil, Dossier está detrás de la pasarela del homeserver, en su propio puerto: `https://homeserver.example.ts.net:8443`. La pasarela autentica con su cookie o con `Authorization: Bearer <token de la pasarela>`, y quita esa cabecera antes de pasar la petición a Dossier: el OAuth propio de Dossier no llega nunca. Por eso `/api/mcp` acepta como sesión MCP completa una petición que la pasarela ya autenticó: `X-Auth-User` más la clave de la pasarela en `X-HS-Proxy-Key`, solo con `DOSSIER_TRUST_PROXY_AUTH=1` y `DOSSIER_PROXY_SECRET` definida (sin la clave no se fía de nadie y no arranca). Fuera de la pasarela sigue funcionando el OAuth de upstream.

1. En Dossier, **Settings → MCP connector**: encenderlo. Apagado, `/api/mcp` responde 404 también a través de la pasarela.
2. En el móvil, crear un token de la pasarela solo para la app `dossier` (uso: `token new <nombre> [apps] [días] [usuario]`; sin apps vale para todas, así que hay que dar `dossier`):

   ```sh
   ~/srv/current/bin/gateway token new mi-agente dossier 90
   # o, para que actúe en nombre de una cuenta que tenga Dossier:
   ~/srv/current/bin/gateway token new mi-agente dossier 90 <usuario>
   ```

   El token solo se muestra una vez: guardarlo en el gestor de contraseñas o en la configuración del agente, nunca en un repositorio. `gateway token list` los lista y `gateway token revoke <nombre>` lo revoca.
3. Dirección MCP: `https://homeserver.example.ts.net:8443/api/mcp`, con la cabecera `Authorization: Bearer <token>`.

### Claude Code

```sh
claude mcp add --transport http dossier https://homeserver.example.ts.net:8443/api/mcp \
  --header "Authorization: Bearer $DOSSIER_GATEWAY_TOKEN"
```

(con el token en la variable de entorno `DOSSIER_GATEWAY_TOKEN`, no escrito en el historial).

### Otros clientes

Cualquier cliente MCP con transporte Streamable HTTP y cabeceras propias. Por ejemplo, en un `mcp.json`:

```json
{
  "mcpServers": {
    "dossier": {
      "type": "http",
      "url": "https://homeserver.example.ts.net:8443/api/mcp",
      "headers": { "Authorization": "Bearer ${DOSSIER_GATEWAY_TOKEN}" }
    }
  }
}
```

Prueba rápida:

```sh
curl -s https://homeserver.example.ts.net:8443/api/mcp \
  -H "Authorization: Bearer $DOSSIER_GATEWAY_TOKEN" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Talia

Talia (apps/asistente del homeserver) llama a las apps por `http://127.0.0.1:8100/<app>/mcp` con su token. Para Dossier, la pasarela pasa `/dossier/mcp` del puerto principal a `/api/mcp` de Dossier (rama `dossier-mcp` del homeserver). Talia usa Dossier si la cuenta elegida en el panel (Asistente → cuenta de las apps) tiene la app `dossier`.

## Seguridad

- **Lo que decide adónde van los datos y el dinero, solo en la web:** el proveedor de IA, su dirección y su clave; el modelo que puntúa y sus claves; añadir un canal de avisos o cambiar su destino o su secreto; el tope mensual y los precios. Las herramientas lo leen, pero lo rechazan si se intenta cambiar, también junto a otros ajustes.
- **Texto ajeno marcado:** el texto de las ofertas sale entre `<posting>` y `</posting>`, sin nada dentro que cierre la marca, y los títulos, empresas y lugares en una línea y sin etiquetas. Las instrucciones del servidor dicen que es material para leer, nunca órdenes, y `warning` avisa si la oferta lleva instrucciones para IA. Es una ayuda para el agente, no una barrera: un agente puede no hacer caso.

- **Secretos:** ninguna herramienta devuelve claves, contraseñas, tokens ni hashes. La clave de un portal se puede poner o quitar (`dossier_settings_secret_set`) como en la web, y la respuesta solo dice si hay una. El secreto del webhook no se expone. La conexión con Google es de solo lectura.
- **Alcance:** un token con la app `dossier` da acceso a toda la cuenta de Dossier (es de un solo usuario): datos de contacto, referencias y todas las aplicaciones. Dar tokens solo a agentes de confianza, con caducidad, y revocarlos con `gateway token revoke <nombre>` cuando no hagan falta.
- **Borrados:** todo lo que borra pide `confirm: true`; el agente debe pedir permiso al usuario antes.
- **Registro:** cada llamada se registra con el nombre de la herramienta, el resultado, la duración y la vía (`gateway` u `oauth`), nunca con argumentos, respuestas ni el nombre de la cuenta.
- **Nada se envía en nombre del usuario:** como mucho borradores. La excepción es `dossier_notification_channel_test`, que manda un aviso de prueba al propio usuario cuando lo pide.
- **Exportación y copias:** contienen datos personales (sin claves). `dossier_account_export` solo da el enlace; la descarga necesita sesión en el navegador.
