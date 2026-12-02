# Instagram Unfollowers (versión personal)

Herramienta que se ejecuta en instagram.com, desde el propio navegador, para ver quién no te sigue de vuelta, dejar de seguir en bloque y gestionar mejores amigos e historia oculta. No hay servidor: todo pasa entre tu navegador e Instagram.

Es una versión propia de [davidarroyo1234/InstagramUnfollowers](https://github.com/davidarroyo1234/InstagramUnfollowers), separada del original en el commit `8dc78a6` (14 nov 2026). El motor que habla con Instagram sigue siendo el de upstream; la interfaz y varias funciones son de esta versión.

## Qué hace

Del original:

- Escanea seguidores y seguidos y muestra quién no te sigue, a quién no sigues tú y los mutuos.
- Deja de seguir en cola, con pausas configurables y comprobación de que cada unfollow se ha aplicado.
- Whitelist de cuentas protegidas.
- Gestión de solicitudes de seguimiento pendientes: importa el `pending_follow_requests.json` de la descarga de datos de Instagram, las cancela, comprueba cada cancelación y puede volver a enviarlas.
- Detección de límites de Instagram (429, `feedback_required`) con pausas automáticas.

Propio de esta versión:

- Mejores amigos y ocultar historia: ver a quién tienes en cada lista y añadir o quitar cuentas en bloque, con confirmación y comprobación posterior. Si Instagram devuelve una lista vacía o incompleta, se marca como "desconocido" en vez de "nadie".
- Etiquetas con color. Las etiquetas protegidas cuentan como whitelist y sus cuentas no se pueden dejar de seguir.
- Una sola copia de seguridad con whitelist, etiquetas y whitelist de solicitudes pendientes. Al importarla se fusiona con lo que ya hay.
- Cola de unfollow visible: estado de cada cuenta, botón de parar, parada automática tras 3 fallos seguidos y estimación de duración antes de empezar.
- Filtros por verificada, privada, foto, mutuos y orden por seguimiento más reciente o más antiguo.
- Escaneo guardado con su antigüedad. Un escaneo incompleto bloquea el unfollow masivo.
- Tema claro, oscuro o del sistema.
- Comprobación de conexión con Instagram en Ajustes (solo lectura): dice qué pieza funciona y cuál ha dejado de funcionar.
- Idiomas: inglés y español completos; turco parcial (lo que falta sale en inglés).

## Capturas

Hechas con el modo de vista previa y cuentas inventadas: ninguna sale de una cuenta real.

Resultados del escaneo, con filtros a la izquierda y acciones sobre la selección abajo:

![Resultados del escaneo](assets/resultados.png)

Solicitudes de seguimiento pendientes:

![Solicitudes pendientes](assets/solicitudes-pendientes.png)

Comprobación de conexión con Instagram, en Ajustes. Aquí simula un fallo y un límite para que se vean los dos casos:

![Comprobación de conexión con Instagram](assets/conexion.png)

## Uso

La forma rápida, sin compilar nada:

1. Abre `public/index.html` en Chrome (arrastra el archivo a una ventana de Chrome).
2. Arrastra el botón **Bookmarklet** a la barra de marcadores. Si ya tenías uno, bórralo antes.
3. Abre instagram.com con tu cuenta iniciada y pulsa el marcador.

`public/index.html` lleva dentro la última versión compilada: se regenera con cada `npm run build` y se sube al repo junto con el código. En esa misma página está el botón **Copy code**, por si prefieres pegar el código en la consola de instagram.com (`Ctrl + Shift + J`).

Cada vez que cambies el código o traigas un arreglo de upstream, ejecuta `npm run build`, vuelve a abrir `public/index.html` y sustituye el marcador.

## Desarrollo

Necesitas Node 18.12 o superior (en `.nvmrc` está la 22) y ejecutar `npm install` una vez.

| Comando | Para qué |
|---|---|
| `npm run build` | Build de producción (`dist/dist.js`) y actualiza el bookmarklet de `public/index.html` |
| `npm run build:preview` | Build de desarrollo en `dist-preview/`, con el modo de vista previa |
| `npm run test:parsers` | Tests de las funciones que leen las respuestas de Instagram |
| `npx tsc --noEmit -p .` | Comprobación de tipos |
| `node scripts/i18n-missing.js tr` | Claves que faltan en un idioma |

Vista previa sin tocar Instagram: `npm run build:preview`, sirve la carpeta del repo (`npx http-server` o `python -m http.server`) y abre `public/preview.html?preview=scanning`. Los demás parámetros están en `MAINTENANCE.md`.

## Cuando Instagram cambia algo

Está todo en [`MAINTENANCE.md`](MAINTENANCE.md). En resumen:

1. Ejecuta Ajustes > Comprobar conexión con Instagram.
2. "Limitado" significa esperar; no hay nada que arreglar.
3. "Cambiado" significa que hay que volver a leer un valor de instagram.com con DevTools y actualizarlo en `src/constants/constants.ts`. La tabla de `MAINTENANCE.md` dice cuál y cómo.

## Ramas y upstream

- `main`: esta versión. Es la rama por defecto.
- `master`: copia limpia de upstream. No se hacen commits en ella; solo avanza desde `upstream/master`.
- Remotos: `origin` es este repo y `upstream` es el original (solo lectura; tiene la URL de push desactivada).

Los arreglos de upstream se portan a mano a `main`, commit a commit. Los pasos están en `MAINTENANCE.md`, sección "Porting a fix from upstream".

## Datos personales

No se suben al repo escaneos, copias de seguridad, whitelists, exportaciones CSV/JSON ni el `pending_follow_requests.json` de Instagram: están en `.gitignore`. Los ejemplos de `tests/fixtures` son respuestas reales anonimizadas; cualquier ejemplo nuevo tiene que anonimizarse igual antes de subirlo.

## Licencia y aviso

Basado en InstagramUnfollowers, © 2023 David Arroyo, con licencia MIT. Esta versión mantiene la misma licencia: ver [`LICENSE`](LICENSE).

No está afiliado a Instagram ni a Meta. Automatizar acciones en Instagram va contra sus condiciones de uso y puede provocar bloqueos temporales de la cuenta. Se usa bajo tu responsabilidad.
