# UnboxingTCG Scanner

App instalable (PWA) para escanear cartas Pokémon con la cámara del celular, llevar el inventario y generar el CSV para actualizar publicaciones **Pick Your Card** en eBay.

## Cómo funciona
- **Reconocimiento:** pones la carta dentro del marco; la app calcula la huella de la imagen (MobileNet v2 en el teléfono) y la compara con las ~20.700 cartas oficiales. Cuando la misma carta se repite en 3 lecturas seguidas, suena un pitido y vibra. Para contar dos copias iguales, saca la carta del marco y vuelve a ponerla.
- **Idioma:** se elige por tanda (Inglés, Español, Latinoamérica, Portugués…).
- **Variante:** la lista de variantes reales de cada carta viene de TCGdex. Si hay una sola, se elige sola. Si puede ser normal o reverse: modo "Tanda de reverse", Claude Haiku (opcional, con tu clave) o un toque.
- **Inventario:** se guarda en el celular. Descarga un respaldo de vez en cuando (Inventario → Respaldo).
- **eBay:** subes el informe "Todas las publicaciones activas" de Seller Hub, la app suma lo escaneado al stock real, calcula precios y descarga el CSV para Seller Hub → Informes → Cargas.
- **Precio:** mercado TCGplayer de la variante (pokemontcg.io). Español y Latinoamérica −20%, portugués −50%. Hasta US$0.99 → 0.99; sobre eso, +10%.

## Archivos
- `index.html`, `app.css`, `js/` — la app.
- `data/` — ediciones y cartas (pokemon-tcg-data + TCGdex). Lo regenera `tools/build_data.py`.
- `index/`, `model/` — índice de imágenes y modelo. Los genera la acción **Preparar índice de cartas** (GitHub Actions), que corre sola cada lunes para sumar ediciones nuevas.

## Puesta en marcha
1. GitHub → Settings → Pages → Source: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
2. Actions → *Preparar índice de cartas* → Run workflow (tarda 20–40 min la primera vez).
3. Abre `https://<usuario>.github.io/<repo>/` en el celular → "Agregar a pantalla de inicio".

App no oficial; no está asociada a The Pokémon Company. Imágenes y datos de cartas: pokemon-tcg-data, TCGdex y pokemontcg.io.
