# HANDOFF · Control de Etapas (Ciclismo)

Documento de contexto para retomar el proyecto en un chat nuevo. Última actualización: dic 2026 (desempate UCI, orden de llegada, sanciones y Boletín diario; cache-busting `?v=10`). Ver también `.kiro/steering/proyecto-control-etapas.md` (contexto corto para el agente).

## 1. Qué es y para quién

- App web para llevar el control de **eventos de ciclismo de varias etapas**: registro diario de corredores y clasificaciones acumuladas.
- Usuaria: **Nancy (GitHub `Nancyms1012`)**, **Comisaria de la Federación Costarricense de Ciclismo (FECOCI)**.
- Repo: https://github.com/Nancyms1012/control-etapas (rama `main`).
- Despliegue: **Cloudflare Pages**, sitio estático. Preset None, build command vacío, output dir `/`. Cada `git push` a `main` redespliega solo.
- Nancy no puede instalar software en su equipo de trabajo: todo se entrega por `git push` o panel web.
- **Toda la interfaz va en español.**

## 2. Stack y archivos

HTML + CSS + JS puro, sin backend ni build.

| Archivo | Contenido |
|---|---|
| `index.html` | Estructura, pestañas y paneles |
| `styles.css` | Estilos (incluye `@media print`) |
| `app.js` | Toda la lógica (~2000 líneas) |
| `README.md` | Descripción de funciones para usuarios |
| `Guia-Tecnica-VUELTA-JUVENIL-26.pdf` | Reglamento de la Vuelta Juvenil 2026 (referencia de reglas) |
| `VUELTA A SAN CARLOS 2025.xlsx`, `... - corregido.xlsx`, `VUELTA FEMENINA 2025.xlsx` | Excel reales de Nancy, para validar la app (ver `tools/`). Contienen nombres y UCI ID de resultados ya publicados |
| `CLASIFICACION PRIMERA / QUINTA ETAPA VUELTA FEMENINA ... .pdf` | Boletines oficiales ya impresos: modelo del formato del Boletín |
| `tools/` | Scripts Python/Node que cargan los Excel en `app.js` y comparan con la General oficial (ver `tools/README.md`) |

- Persistencia: `localStorage`, clave **`controlEtapas_v1`**. Guardado automático en cada cambio.
- Respaldo: exportar/importar `.json` (pestaña Respaldo). No hay sincronización entre dispositivos.
- **Cache-busting:** `index.html` carga `styles.css?v=N` y `app.js?v=N`. **Subir N en cada cambio** para que el navegador no use una versión vieja (ya causó un falso "se borran mis datos" con N=6).

## 3. Pestañas actuales (orden)

1. **Corredores**: dorsal, nombre, UCI ID, categoría, nacionalidad, equipo. Alta manual (categoría = desplegable armado con las categorías existentes + "Nueva categoría…"), importación CSV con plantilla, filtros por categoría y equipo, buscador, orden por columna.
2. **📋 Datos de competencia**: por etapa define nombre, fecha, hora de salida, km, recorrido, y las listas de **metas volantes** y **premios de montaña** (lugar, numeración automática, contador). Cada meta/premio tiene casillas **"Aplica a:"** para elegir a qué categorías de corredor corresponde (una o varias). Cada premio tiene además su **categoría de premio** (3 o 4), que define los puntos. Imprimible como hoja de ruta.
3. **📝 Registro del día**: selector único de etapa + 3 sub-pestañas:
   - **⏱️ Tiempos**: cronómetro (marca llegada por dorsal), tabla editable, estados OK/DNF/DNS/DSQ, **subir CSV `dorsal,tiempo`** con plantilla (actualiza solo los dorsales que vienen).
   - **🟢 Metas Volantes**: ganadores por dorsal, un bloque por cada categoría marcada en esa meta.
   - **🔴 Montaña**: igual, con los puntos según la categoría del premio.
4. **🟡 General**: individual por tiempos (suma de tiempos, diferencia al líder, filtro por categoría).
5. **🟢 Metas Volantes**: general acumulada con filtro por categoría.
6. **🔴 Montaña**: general acumulada con filtro por categoría.
7. **👥 Equipos**: clasificación diaria y general por equipos + **Orden de Caravana** (rifa).
8. **📰 Boletín** (nuevo): boletín diario de la etapa elegida, listo para imprimir/PDF (ver §5, "Boletín diario"). Lleva logo izquierdo/derecho, clase de la prueba, categorías a incluir y observaciones.
9. **Puntuación**: tablas de puntos editables (metas volantes, montaña por categoría, **Top 10** = puntos de llegada que usa el Boletín).
10. **Respaldo**: exportar/importar JSON, borrar todo.

En **Registro del día → Tiempos** hay ahora columnas **Llegada** (orden de los jueces) y **Sanción** (m:ss); en **Datos de competencia** cada etapa tiene **Tipo de etapa** (en línea / contrarreloj individual-prólogo / contrarreloj por equipos).

## 4. Modelo de datos (`estado`)

```
estado = {
  evento:     { nombre, organiza, comisario, tipo: "tiempo"|"puntos", esquemaPuntos },
  puntuacion: { metasVolantes:{pos:pts}, top10:{pos:pts}, montana:{catPremio:{pos:pts}} },
  corredores: [ { id, dorsal, nombre, uciid, categoria, nac, equipo } ],
  etapas: [ {
    id, numero, nombre, fecha, salida, recorrido, km, tipo: "linea"|"cri"|"cre",
    resultados: { [corredorId]: { estado:"ok|DNF|DNS|DSQ", tiempo:"h:mm:ss(.d)", puntos, llegada:"N", sancion:"m:ss" } },
    metas:   [ { id, nombre, cats: null | [categorias], ganadoresPorCat: { categoria: { pos: corredorId } } } ],
    montana: [ { id, nombre, categoria: "3"|"4", cats: null | [...], ganadoresPorCat: {...} } ]
  } ],
  seleccion: { etapaId, etapaEq },
  caravana:  [ { equipo, grupo, integrantes } ]
}
```

- `cats: null` significa "aplica a todas las categorías". `catsDeItem(item)` devuelve las categorías vigentes.
- Los ganadores se guardan por **categoría de corredor** (cada categoría reparte sus propios puntos en cada meta/premio). El dorsal ingresado se valida contra la categoría del bloque.
- Las generales de metas y montaña **ignoran** ganadores de categorías que se desmarcaron después.
- `migrar()` convierte datos viejos (`ganadores` → `ganadoresPorCat`, campos nuevos de corredores y etapas). Ante cualquier cambio de modelo, agregar migración ahí.
- Nota: el comentario del bloque `estado` al inicio de `app.js` todavía menciona `ganadores` (formato viejo). El modelo real es el de arriba.

## 5. Reglas del reglamento implementadas (Guía Técnica Vuelta Juvenil 2026)

- **Metas volantes:** 1°=5, 2°=3, 3°=1. Desempate: más 1os puestos → más 2os, 3os… → posición en la general individual por tiempos.
- **Montaña** (solo categorías 3 y 4 por defecto): cat 3 = 6/4/2/1; cat 4 = 4/2/1. Desempate: más 1os en la categoría de premio más elevada (3 antes que 4) → siguiente categoría → general individual. Lo que varía por evento es **qué categoría de premio** se disputa en cada alto; los puntos son fijos.
- **Equipos, diaria:** suma de los 3 mejores tiempos del equipo en la etapa. Empate: suma de los puestos de esos 3 → mejor corredor. Equipos con menos de 3 tiempos quedan fuera.
- **Equipos, general:** suma de los 3 mejores tiempos de todas las etapas. Empate: más 1os/2os puestos en la clasificación por equipos de etapa → mejor corredor en la general individual.
- **Orden de caravana (rifa):** primero equipos de 5-6 corredores, luego 4-3, luego menos de 3; sorteo aleatorio dentro de cada grupo.
- **General individual por tiempos (UCI Art. 2.6.015):** suma de tiempos de etapa en **segundos enteros** (se descartan fracciones) **+ sanciones**. Desempate: (1) fracciones de segundo de las contrarrelojes individuales/prólogo (`tipo:"cri"`), (2) suma de puestos de etapa sin contar la contrarreloj por equipos (`tipo:"cre"`), (3) puesto en la última etapa. La tabla muestra "Suma puestos" y, si hay empates, la columna "Desempate" con el criterio que decidió.
- **Puesto de etapa:** en línea/CRE se ordena por segundos enteros y, dentro del mismo segundo, por el **orden de llegada de los jueces** (`llegada`). En CRI cuentan las fracciones. `llegada` se llena sola con el cronómetro (orden de marcado) o con el CSV (columna `llegada`/`orden`/`pos` si viene, si no el orden de las filas) y se corrige a mano en Registro del día. Validado con el Excel oficial Vuelta a San Carlos 2025: sin el orden de llegada cambiaban 79/112 puestos de la etapa 1 y se invertían los empates.
- **Sanciones:** por corredor y etapa (columna "Sanción", m:ss). Se suman solo en la general individual; no cambian el puesto de la etapa.
- **Boletín diario** (`construirBoletinHTML` / `renderBoletin` / `imprimirBoletin` / `initBoletin` en `app.js`): ver historial 14. Los puntos del boletín = Top 10 de llegada (Puntuación) + metas volantes; la montaña **no** suma. Estado en `estado.boletin = { etapaId, cats:[], notas }` y `estado.evento.{clase, logoIzq, logoDer}` (logos reducidos a 160 px de alto, guardados como data URL; entran en el respaldo JSON).
- Las 5 clasificaciones del reglamento: General individual (amarillo), Metas volantes (verde), Montaña (puntos rojos), Ganador de etapa (azul), Equipos.

## 6. Pendientes y decisiones abiertas

1. **Desempate de la General: HECHO** (UCI 2.6.015, ver §5). Confirmado con Nancy: segundos enteros y puesto de etapa por orden de llegada de jueces.
2. **Validación con datos reales** (hecho; ver `tools/`). **Vuelta Femenina 2025** (etapas 1-2): General 82/82 y suma de puestos igual; los 10 empates los resolvió el 3.er criterio igual que el Excel. Errores del Excel femenino detectados: en la hoja ETAPA2 la General (B105) termina en `{7;8;8}` y debería ser `{7;8;9}` (nunca mira POS_HOY); la hoja SANCIONES tiene DORSAL vacío y la General busca en `B15:B16` donde no hay nada (no se aplica ninguna sanción). Nancy dijo que va a cargar más datos de esta vuelta (etapas 3-5) para validar metas, montaña y equipos. **Vuelta a San Carlos 2025** (`VUELTA A SAN CARLOS 2025.xlsx` en el repo; etapa 4 incompleta, era copia de la etapa 2) → General tras etapa 3 coincide **98/98** con orden de llegada + sanciones. Script: cargar `RES_ETAPAn` filas 13-135 (POS=llegada, F=tiempo en fracción de día) y comparar con la General (filas 188+). Se entregó `... - corregido.xlsx`: en la General de la etapa 3 el 3.er criterio ordenaba POS_HOY descendente (`ORDEN3,-1`) y SUM_POS sumaba posiciones de la General de días previos en vez de puestos de etapa. Pendiente: Nancy sube **"Vuelta Femenina 2025"** para validar también metas, montaña y equipos.
2b. En San Carlos hubo montaña de 1.ª (10/8/6/4/2/1), 2.ª y 3.ª categoría; la app trae 3.ª y 4.ª por defecto (se pueden agregar categorías en Puntuación). Evaluar si agregar 1.ª y 2.ª por defecto.
3. **Tabla "Top 10" de Puntuación:** ya la usa el Boletín (clasificación por puntos). La **General por puntos** como pestaña propia sigue sin existir.
3b. **Boletín: lo que el boletín oficial impreso trae y la app aún no** (según los PDF de la 1.ª y 5.ª etapa de la Vuelta Femenina 2025, 9-10 págs.):
   - generales acumuladas de **montaña**, **metas volantes**, **puntos**, **Sub23** y **por equipos** (la app ya calcula casi todas; falta incluirlas en el boletín);
   - **Orden de caravana** de la etapa siguiente (ya existe la rifa en Equipos);
   - **Boletín del Jurado de Comisarios** (multas/sanciones en texto; hoy se puede usar el campo Observaciones);
   - **hoja de la etapa siguiente** (salida, firmas, km 0, metas, premios, abastecimiento, límite de clasificación %), **altimetría** (imagen) y **portadores de suéteres/galería de campeonas**;
   - **General ordenada por dorsal**;
   - **portada** con título y fecha (el PDF la trae aparte);
   - la sanción de la 5.ª etapa incluyó **pérdida del 20 % de los puntos**; la app solo sanciona en tiempo.
3c. **Límite de clasificación (time limit, ej. 30 %)** no está implementado: el boletín de la etapa 2 lo menciona.
3d. **Metas/montaña por categoría vs lista única:** la app las registra por categoría de corredor; el Excel femenino las reparte en una sola lista para Elite y Sub23 juntas. Si se quiere lista única, definir un grupo "Todas" o permitir ganadores sin categoría.
3e. El boletín muestra "mt." para todo tiempo igual al de un corredor anterior (como el Excel); en un pelotón de 50 se ven 50 "mt.". Es el comportamiento oficial.
4. **Ganador de etapa (suéter azul):** está implícito en la tabla de tiempos del día; no hay vista propia.
5. **Almacenamiento en la nube (Opción C, decidido para más adelante):** híbrido = offline con `localStorage` + botón de sincronizar con **Cloudflare Workers KV** (ya tiene plan pago $5/mes), para usar varios dispositivos en el evento real. Hacerlo solo cuando la app esté validada con datos reales.
6. **Excel original** ("ARCHIVO-VUELTA V2") no se pudo leer (llegó corrupto al pegarlo como texto). Se reconstruyó su estructura desde capturas: tabla de etapas (ETAPA, SALIDA, FECHA, RECORRIDO, KM, M_V, METAS_VOLANTES, P_M, PREMIOS_MONTAÑA, CAT_PM) y tablas de puntos. Las columnas `KEY_MONT`/`KEY_MV` se omitieron a propósito (eran llaves internas de Excel). Si Nancy lo reenvía como archivo adjunto real, comparar.
7. Posible mejora no pedida: función para **renombrar/unificar categorías** si el CSV trae variantes escritas distinto.

## 7. Cómo trabajar en este repo (entorno del agente)

- Cuenta Git/GitHub ya autenticada. `git push` funciona. **`gh repo create` y `gh pr` fallan** (usan GraphQL); usar `gh api` REST. Crear repos nuevos por API devolvió 403, por eso Nancy crea el repo vacío a mano.
- `node` no está directo en el PATH: usar `bash -lc 'node ...'`.
- Validar sintaxis: `bash -lc 'node --check app.js'`.
- Pruebas de comportamiento: se usó **jsdom** (`npm install jsdom --no-save`), inyectando `app.js` en el HTML sin la etiqueta `<script src>` y disparando `DOMContentLoaded`. El navegador Playwright del sandbox **no** alcanza `localhost` ni `file://`.
- Leer PDFs: `pip install pypdf` y `PdfReader(...).pages[i].extract_text()`.
- Si `git` reporta `bad object HEAD` tras restaurarse el entorno: `git fetch origin main` recupera los objetos sin tocar los archivos.
- Estilo de trabajo acordado: confirmar con Nancy las dudas de reglas antes de programar, probar con datos simulados, subir con mensaje de commit claro y explicar en español sencillo.

## 8. Historial resumido de cambios

1. Base: corredores, etapas, general por tiempo o por puntos, impresión/PDF, respaldo JSON.
2. Importación CSV de corredores + plantilla.
3. Cronómetro por dorsal.
4. Puntuación editable; metas volantes y montaña con generales acumuladas.
5. Ingreso por dorsal con autocompletado de nombre y validación de categoría; registro por categoría (Opción B).
6. Campos UCI ID y Nacionalidad.
7. Lectura de la guía técnica: desempates FECOCI, clasificación por equipos, orden de caravana, puntos de montaña oficiales.
8. Tab activo resaltado; filtros de corredores por categoría y equipo.
9. Reorganización: **Datos de competencia** (define) + **Registro del día** (registra) + generales aparte.
10. Contador y numeración de metas/premios; campo de nombre ancho.
11. Categoría como desplegable; metas/premios con categorías aplicables.
12. Cache-busting (`?v=N`) y CSV de tiempos en el Registro del día.
13. Tipo de etapa (en línea / CRI / CRE), orden de llegada, sanciones en tiempo y desempate UCI de la general (`?v=9`).
14. **Boletín diario** (pestaña 📰 Boletín, `?v=10`): arma el boletín oficial de la etapa elegida para imprimir/PDF, como las hojas BOL_ET1/BOL_ET2 del Excel. Trae encabezado con espacio para 2 logos (se cargan por vuelta, se guardan reducidos en `estado.evento.logoIzq/logoDer`), clase de la prueba (`estado.evento.clase`), fecha, km y velocidad promedio (km / tiempo del ganador), clasificación de la etapa con "mt." en tiempos iguales y diferencias, clasificados/partieron/DNS/DNF/DSQ, general individual hasta esa etapa, clasificaciones por categoría marcadas (`estado.boletin.cats`), equipos de la etapa y general, pasos de montaña y metas volantes (solo los de esa etapa), clasificación por puntos (Top 10 de la etapa de Puntuación + metas volantes; la montaña NO suma) y observaciones. `calcularGeneral`, `posicionesGeneralTiempos` y `calcularEquiposGeneral` aceptan una lista de etapas para calcular "hasta la etapa N". Validado con la etapa 1 de la Vuelta Femenina 2025: velocidad 36,09 km/h y puntos 25/12/10/8/7/6/6/6/4/3/2/1 igual al Excel. Nota: las metas/montaña de la app se registran POR CATEGORÍA; el Excel femenino las reparte en una sola lista para Elite y Sub23 juntas.

## Boletín completo (v11)
- Incluye: portada, clasificaciones de etapa y generales (individual, Sub23, equipos, puntos, montaña, metas), jurado (TEXTO LIBRE por etapa, `estado.boletin.juradoTxt[etapaId]`), orden de caravana (general por equipos; si no hay, rifa), hoja de la etapa siguiente (campos en Datos de competencia), altimetría (imagen), tabla de suéteres, firmas y general por dorsal. Cada sección se activa con casillas (`estado.boletin.sec`).
- Suéteres: prioridad amarillo > naranja > rosado > verde > blanco > azul. Colores/patrocinadores finales: Nancy los dará después.
- Almacenamiento: todo (incluidos los datos de cada etapa) vive en localStorage del navegador (`controlEtapas_v1`); respaldo con Exportar JSON. Nube (Workers KV) sigue pendiente.
- Pendientes con Nancy: límite de clasificación 30 %, pérdida de % de puntos por sanción, lista única de metas/montaña, datos Femenina etapas 3-5.

## v12 – sanciones y listas únicas
- Evento: `evento.limitePct` (límite de clasificación, 30 por defecto; se usa en la hoja de la etapa siguiente si el campo de la etapa está vacío) y `evento.pctPerdida` (% sugerido, se ve como placeholder).
- Registro del día: columna "% pts" por corredor (`resultados[cid].sancPts`). Se aplica en `puntosEtapaBoletin` (puntos de etapa x (100-%)). Convive con la sanción en tiempo (`sancion`). El boletín lista automáticamente ambas en la sección del jurado.
- Metas/premios de montaña: casilla "Lista única" (`item.unica`) = varias categorías compiten juntas; los ganadores se guardan bajo la clave `CAT_UNICA` ("Todas juntas") y aceptan cualquier dorsal.

## v14 – ejemplo real cargado
- `ejemplos/vuelta-femenina-2025-respaldo.json`: Vuelta Femenina 2025 completa (5 etapas, 82 corredoras) cargada desde los PDF oficiales (`tools`-style parser en pgtest, no incluido). Se importa en Respaldo → Importar JSON. REEMPLAZA los datos del navegador: exportar antes.
- Validado contra los PDF: general individual de cada etapa y tiempos (80/80 y 75/75 tras etapas 4 y 5, con la sanción de 20 s de la etapa 4 y la de 20 s + 20 % de puntos de la etapa 5), general de puntos, montaña, metas y equipos de la etapa 5 sin diferencias.
- Orden de caravana: por defecto = mejor corredora de cada equipo en la general individual (coincide con el PDF tras etapa 1; en etapas 2-4 el comisario movió equipos del final), con texto manual por etapa (`boletin.caravanaTxt`).

## v19 – páginas del boletín como el oficial
- `construirBoletinHTML` arma el boletín en grupos (`pg[...]`, función `cierra`) y los une con `.bol-salto` (salto de página al imprimir) en el orden oficial: portada · etapa · (Sub23 etapa + equipos etapa) · (pasos + puntos etapa) · general individual · (general Sub23 + general equipos) · (puntos general + montaña + metas + caravana) · (jurado + hoja siguiente) · (altimetría + suéteres + firmas) · general por dorsal. Con una sola etapa los puntos van en una tabla combinada.
- Pendientes con Nancy: criterio del orden de caravana (cree que influye la posición del equipo; ella lo verifica), revisar Top 10 de Puntuación vs Guía Técnica, validación con Vuelta Juvenil el próximo año, nube (Workers KV) aprobada para más adelante.
