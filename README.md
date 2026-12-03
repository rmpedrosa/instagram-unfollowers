<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-tema-oscuro.svg">
  <img src="assets/logo-tema-claro.svg" width="40" height="40" alt="">
</picture>

# Instagram Unfollowers (versión personal)

Bookmarklet para instagram.com: escanea a quién sigues y quién te sigue, deja de seguir en bloque, cancela solicitudes pendientes y gestiona mejores amigos e historia oculta. Todo pasa entre tu navegador e Instagram.

Basado en [davidarroyo1234/InstagramUnfollowers](https://github.com/davidarroyo1234/InstagramUnfollowers) desde el commit `8dc78a6`. Lo que cambia respecto al original está en el [CHANGELOG](CHANGELOG.md).

![Resultados del escaneo](assets/resultados.png)
![Solicitudes pendientes](assets/solicitudes-pendientes.png)
![Comprobación de conexión con Instagram](assets/conexion.png)

## Uso

1. Abre <https://rmpedrosa.github.io/instagram-unfollowers/> en Chrome (o `public/index.html` desde tu copia local).
2. Arrastra el botón azul **Instagram Unfollowers** a la barra de marcadores (si ya tenías uno, bórralo antes). La página también explica cómo usarla sin marcador.
3. En instagram.com, con tu cuenta iniciada, pulsa el marcador.

La página se publica sola con cada push a `main`, con el código ya compilado. Si cambias el código, espera a que termine la acción "Publish install page" en GitHub y repite los pasos 1 y 2.

## Desarrollo

Node 18.12 o superior y `npm install` una vez.

| Comando | Para qué |
|---|---|
| `npm run build` | Compila y actualiza el bookmarklet de `public/index.html` |
| `npm run build:preview` | Versión de desarrollo, con vista previa sin Instagram |
| `npm run test:parsers` | Tests |

## Si algo deja de funcionar

Ajustes > Comprobar conexión con Instagram. "Limitado" es esperar; "Ha cambiado" es actualizar un valor. Los pasos, y cómo traer arreglos del original, están en [MAINTENANCE.md](MAINTENANCE.md).

## Licencia

MIT, la misma del original: © 2023 David Arroyo por el original y © 2026 rmpedrosa por esta versión (ver [LICENSE](LICENSE)). No afiliado a Instagram; automatizar acciones va contra sus condiciones de uso.
