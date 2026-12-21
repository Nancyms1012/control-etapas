# tools/ · scripts de validación contra los Excel oficiales

Sirven para comprobar que la app calcula igual que los Excel de la Federación. **No se usan en producción.**
Requieren Python 3 y Node (en el sandbox: `bash -lc 'node ...'`). Se ejecutan desde esta carpeta (`cd tools`).

| Script | Qué hace |
|---|---|
| `xl.py` | Lector mínimo de `.xlsx` con `zipfile` (no hace falta openpyxl). Lo usan los demás. |
| `xl_listar_hojas.py <archivo>` | Lista hojas y cantidad de filas. |
| `xl_dump.py <archivo> <hoja> <fila_ini> <fila_fin> [f]` | Imprime celdas (con `f` muestra también las fórmulas). |
| `extraer_san_carlos.py <archivo>` | Saca etapas 1-4 y generales de `VUELTA A SAN CARLOS 2025.xlsx` a `sancarlos.json`. |
| `extraer_femenina.py` | Igual para `VUELTA FEMENINA 2025.xlsx` (etapas 1-2) → `femenina.json`. |
| `validar_san_carlos.js` | Carga `sancarlos.json` en `app.js` y compara la General (98/98) + casos sintéticos de desempate. |
| `validar_femenina.js` | Igual con `femenina.json` (82/82). |

Los `.json` generados no se guardan en el repo (se regeneran). Las rutas de los scripts apuntan a los Excel de la raíz del repo.
Notas: en el Excel los tiempos son fracción de día (× 86400 = segundos); `POS` = orden de llegada de los jueces; las hojas `RES_ETAPAn` (San Carlos) y `ETAPAn`/`BOL_ETn` (Femenina) tienen la etapa en filas 13-135.
