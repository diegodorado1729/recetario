# Plantilla de receta

Copiá este archivo a `src/content/recetas/<id>.md` (el nombre del archivo es la URL).
Si tiene foto, ponela al lado del `.md` y referenciala con ruta relativa.

```markdown
---
titulo: Nombre de la receta
descripcion: Una línea que diga qué es y por qué vale la pena.
categoria: principal        # entrada | principal | postre | panaderia | bebida | salsa
tags: [horno, Para Freezar] # se normalizan: minúsculas, sin acentos, espacios → guiones
ingredientes:
  - { cantidad: 500, unidad: g, item: harina }
  - { cantidad: 0.5, unidad: taza, item: leche, grupo: masa }   # grupo es opcional
  - { item: sal a gusto }                                       # sin cantidad
tiempo_min: 45
porciones: 4
dificultad: media           # facil | media | dificil
fecha_agregada: 2026-12-08
imagen: ./nombre-de-la-receta.jpg   # opcional
imagen_alt: Descripción de la foto  # obligatorio si hay imagen
---

## Pasos

1. Primer paso.
2. Segundo paso.
```

Las cantidades van como número (`0.5`, `1.5`); se muestran como fracción (½, 1 ½).
