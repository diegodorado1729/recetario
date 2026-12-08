# Plantilla de receta

La forma más cómoda: `npm run dev` y abrir `http://localhost:4321/recetario/editor/`
(o el link "Nueva receta" del índice / "Editar" en cada receta). El editor solo existe en dev:
escribe el `.md` y la foto en `src/content/recetas/` y no forma parte del sitio publicado.

A mano: copiá este archivo a `src/content/recetas/<id>.md` (el nombre del archivo es la URL).
Si tiene foto, ponela al lado del `.md` y referenciala con ruta relativa.

```markdown
---
titulo: "Nombre de la receta"
descripcion: "Una línea que diga qué es y por qué vale la pena."
categoria: principal        # entrada | principal | postre | panaderia | bebida | salsa
tags: ["horno", "para-freezar"] # se normalizan: minúsculas, sin acentos, espacios → guiones
tiempo_min: 45
porciones: 4
dificultad: media           # facil | media | dificil
fecha_agregada: 2026-12-08
imagen: "./nombre-de-la-receta.jpg"   # opcional
imagen_alt: "Descripción de la foto"  # obligatorio si hay imagen
ingredientes:
  - { cantidad: 500, unidad: "g", item: "harina" }
  - { cantidad: 0.5, unidad: "taza", item: "leche", grupo: "masa" }   # grupo es opcional
  - { item: "sal a gusto" }                                           # sin cantidad
pasos:
  - "Primer paso."
  - "Segundo paso."
---
```

Las cantidades van como número (`0.5`, `1.5`); se muestran como fracción (½, 1 ½).
En el editor se pueden escribir como `1/2`, `1 1/2`, `¾` o `0,5`.
Los strings van entre comillas dobles (así los escribe el editor); a mano también valen sin comillas
mientras no tengan `:` ni `#`.
