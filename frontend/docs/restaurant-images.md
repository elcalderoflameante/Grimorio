# Imágenes de la portada

Los originales suministrados por el propietario se conservan en su ubicación. La web consume copias en `frontend/public/restaurant/`.

## Experiencia cinematográfica — diciembre de 2026

La portada usa fotografías reales del lote `wetransfer_dsc00667-jpg_2026-11-30_2341`. Las copias WebP se redujeron a 1400 píxeles de ancho, calidad 84, con FFmpeg; no se aplicó retoque generativo. Los encuadres se controlan en CSS.

| Original | Archivo en `public/restaurant/alquimia/` |
| --- | --- |
| DSC00637.JPG | parrilla.webp (disponible para futuras secciones) |
| DSC00644.JPG | batido.webp |
| DSC00651.JPG | costillas.webp |
| DSC00654.JPG | brocheta.webp |
| DSC00657.JPG | pocion.webp |
| DSC00665.JPG | hamburguesa.webp |
| DSC00671.JPG | waffles.webp |

`El Caldero Experience.mp4` se convirtió a `experiencia.mp4`: H.264, 1280×720, CRF 24, audio AAC 128 kbit/s y `faststart`. Duración aproximada: 25,4 s. Peso: 6,7 MB frente a 16,9 MB del original. `experiencia-poster.webp` proviene del segundo 2 del video. El navegador reproduce bajo demanda, con controles nativos y sin descargar el video al abrir la página. Los originales permanecen intactos.

Las imágenes conceptuales generadas para elegir el estilo no se usan como contenido de la web. Se conserva el logo existente. Para renovar contenido, cambiar `restaurantDishes` y `restaurantMedia` en `restaurantContent.ts`.

## Retoque de costillas de la versión anterior (ya no utilizado en la portada)

- Herramienta: imagegen integrada, modo edición (no CLI).
- Fuente: `Costillas.jpg` facilitada por el propietario.
- Resultado: `frontend/public/restaurant/costillas-retocadas.png`.
- Se seleccionó por su iluminación más cálida. Como retoque generativo puede alterar detalles finos; revisar su fidelidad antes de uso definitivo. Las otras tres fotos y el logo son copias sin retoque.

Prompt usado:

> Use case: lighting-weather. Edit target: supplied Costillas.jpg restaurant photograph. Produce a conservative photographic retouch for a restaurant website, retaining the exact ribs, fries, coleslaw, black plate, portions, camera viewpoint, and real stone-wall restaurant background. Correct color balance, reduce harsh highlights on fries, brighten rib detail slightly, natural appetizing warm lighting. Keep all objects and food shapes unchanged. No added food, no added smoke, no graphics, no text. Preserve portrait aspect ratio. Output one retouched photograph.
