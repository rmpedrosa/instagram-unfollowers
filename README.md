<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-tema-oscuro.svg">
  <img src="assets/logo-tema-claro.svg" width="40" height="40" alt="">
</picture>

# Instagram Unfollowers (versión personal)

Bookmarklet para instagram.com: escanea a quién sigues y quién te sigue, deja de seguir en bloque, cancela solicitudes pendientes y gestiona mejores amigos e historia oculta. Todo pasa entre tu navegador e Instagram.

**Instalar:** <https://rmpedrosa.github.io/instagram-unfollowers/>

Basado en [davidarroyo1234/InstagramUnfollowers](https://github.com/davidarroyo1234/InstagramUnfollowers) desde el commit `8dc78a6`. Lo que cambia respecto al original está en el [CHANGELOG](CHANGELOG.md).

![Resultados del escaneo](assets/resultados.png)
![Solicitudes pendientes](assets/solicitudes-pendientes.png)
![Comprobación de conexión con Instagram](assets/conexion.png)

## Cómo usarlo

1. Abre <https://rmpedrosa.github.io/instagram-unfollowers/> en Chrome, en el ordenador.
2. Arrastra el botón azul **Instagram Unfollowers** a la barra de marcadores. Si no la ves, Ctrl + Mayús + B (Cmd + Mayús + B en Mac). Si ya tenías el marcador de antes, bórralo primero.
3. Entra en instagram.com con tu cuenta y pulsa el marcador. La herramienta se abre encima de Instagram.
4. Pulsa **Iniciar escaneo** y espera a que lea tus listas.
5. Filtra (por ejemplo, "No te siguen"), marca las cuentas y pulsa **Dejar de seguir**. Las de la lista blanca y las de etiquetas protegidas quedan aparte, en la pestaña "Protegidas".

Si prefieres no guardar el marcador, la misma página explica cómo pegarlo en la consola.

Cuando cambia el código, la página se vuelve a publicar sola en unos minutos (la acción "Publish install page" en GitHub). Para usar la versión nueva, repite los pasos 1 y 2.

## Desarrollo

Node 18.12 o superior y `npm install` una vez.

| Comando | Para qué |
|---|---|
| `npm run build` | Compila y actualiza el bookmarklet de `public/index.html` |
| `npm run build:preview` | Versión de desarrollo, con vista previa sin Instagram |
| `npm run test:parsers` | Tests |

## Si algo deja de funcionar

Ajustes > Conexión con Instagram > Comprobar. "Limitado" es esperar; "Ha cambiado" es actualizar un valor. Los pasos, y cómo traer arreglos del original, están en [MAINTENANCE.md](MAINTENANCE.md).

## Licencia

MIT, la misma del original: © 2023 David Arroyo por el original y © 2026 rmpedrosa por esta versión (ver [LICENSE](LICENSE)). No afiliado a Instagram; automatizar acciones va contra sus condiciones de uso.
