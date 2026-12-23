# Control de Etapas (Nancy · FECOCI) — contexto para el agente

Leé primero `HANDOFF.md` (completo) y `tools/README.md`. Resumen:

- **Qué es:** app web estática (HTML/CSS/JS, sin build) para comisarios de ciclismo por etapas. Repo `Nancyms1012/control-etapas`, rama `main`, Cloudflare Pages (https://control-etapas.pages.dev/). Datos en `localStorage` clave `controlEtapas_v1`. Interfaz en español con voseo. Nancy no puede instalar software: todo por `git push`.
- **Después de cada cambio:** subir `?v=N` en `index.html` (va por **19**), `node --check app.js`, actualizar `HANDOFF.md`, push a `main`, verificar con `curl https://control-etapas.pages.dev/ | grep app.js?v=`. Pedirle a Nancy Ctrl+Shift+R.
- **Cambios de modelo:** agregar valor por defecto en `migrar()`.
- **Reglas ya implementadas (validadas con Excel oficiales de 2 vueltas):** General por tiempos en segundos enteros + sanciones; desempate UCI 2.6.015 (décimas de contrarreloj → suma de puestos de etapa → puesto en la última etapa); puesto de etapa = orden de llegada de los jueces dentro del mismo segundo; metas 5/3/1; montaña 3.ª 6/4/2/1 y 4.ª 4/2/1; equipos = 3 mejores tiempos; puntos del boletín = Top 10 + metas volantes (montaña no suma).
- **Boletín diario:** pestaña 📰 Boletín (`construirBoletinHTML`). Ya incluye todas las secciones del boletín oficial, en su orden y con saltos de página (`pg`/`cierra`/`.bol-salto`). Pendientes en HANDOFF §6.
- **Validar contra Excel:** `cd tools` → `extraer_*.py` + `validar_*.js` (San Carlos 98/98, Femenina 82/82).
- **Sandbox:** `node` solo con `source /root/.nvm/nvm.sh`; Chromium headless local con `page.route` a una URL falsa (no abre `file://`); sin openpyxl, se leen los `.xlsx` con `zipfile`.
- **Preferencias de Nancy:** cambios pequeños e iterativos; confirmar dudas de reglas antes de programar; probar con datos reales; explicar en español sencillo; no tocar sus Excel originales (se entrega copia `- corregido`).
- **Pendiente grande:** nube con Cloudflare Workers KV (Opción C) solo cuando la app esté validada con datos reales.
- **Ejemplo real:** `ejemplos/vuelta-femenina-2025-respaldo.json` (Respaldo → Importar). Estilo: Segoe UI, título sin ícono, Configuración es la primera pestaña.
