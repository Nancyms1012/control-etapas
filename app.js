/* Control de Etapas · Ciclismo
   Federación Costarricense de Ciclismo
   App estática: HTML + CSS + JS, persistencia en localStorage.
*/

const STORAGE_KEY = "controlEtapas_v1";

/* ---------- Estado ---------- */
// Tablas de puntos por defecto (según las planillas de la Federación).
const PUNTUACION_DEFECTO = {
  // Metas volantes: posición -> puntos
  metasVolantes: { 1: 5, 2: 3, 3: 1 },
  // Top 10 de etapa: posición -> puntos
  top10: { 1: 15, 2: 12, 3: 10, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1 },
  // Premios de montaña: por categoría -> { posición: puntos }
  // Valores oficiales (Guía Técnica FECOCI): 3ª cat = 6/4/2/1, 4ª cat = 4/2/1.
  montana: {
    3: { 1: 6, 2: 4, 3: 2, 4: 1 },
    4: { 1: 4, 2: 2, 3: 1 }
  }
};

// Tipos de etapa (afectan el desempate de la general, Art. 2.6.015 UCI)
const TIPOS_ETAPA = {
  linea: "En línea",
  cri: "Contrarreloj individual / prólogo",
  cre: "Contrarreloj por equipos"
};

let estado = {
  evento: { nombre: "", organiza: "", comisario: "", tipo: "tiempo", esquemaPuntos: "", pctPerdida: "", limitePct: "30" },
  puntuacion: JSON.parse(JSON.stringify(PUNTUACION_DEFECTO)),
  corredores: [], // { id, dorsal, nombre, categoria, equipo }
  // etapa: { id, numero, nombre, fecha, salida, recorrido, km,
  //          resultados: { [corredorId]: { estado, tiempo, puntos } },
  //          metas: [ { id, nombre, ganadores: { pos -> corredorId } } ],
  //          montana: [ { id, nombre, categoria, ganadores: { pos -> corredorId } } ] }
  etapas: [],
  seleccion: { etapaId: null, etapaEq: null }
};

/* ---------- Utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function guardar() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
  marcarGuardado();
}
function cargar() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const data = JSON.parse(raw);
      estado = Object.assign(estado, data);
    } catch (e) { console.warn("No se pudo cargar", e); }
  }
  migrar();
}

// Rellena campos que puedan faltar en datos guardados antes de esta versión.
function migrar() {
  if (!estado.puntuacion) estado.puntuacion = JSON.parse(JSON.stringify(PUNTUACION_DEFECTO));
  ["metasVolantes", "top10"].forEach((k) => { if (!estado.puntuacion[k]) estado.puntuacion[k] = {}; });
  if (!estado.puntuacion.montana) estado.puntuacion.montana = {};
  if (!estado.seleccion) estado.seleccion = {};
  if (estado.evento.pctPerdida === undefined) estado.evento.pctPerdida = "";
  if (estado.evento.limitePct === undefined) estado.evento.limitePct = "30";
  if (!estado.caravana) estado.caravana = [];
  if (!estado.boletin) estado.boletin = { etapaId: null, cats: [], notas: "" };
  if (!estado.boletin.cats) estado.boletin.cats = [];
  if (!estado.boletin.sec) estado.boletin.sec = {};
  if (!estado.boletin.juradoTxt) estado.boletin.juradoTxt = {};
  if (!estado.boletin.caravanaTxt) estado.boletin.caravanaTxt = {};
  if (Array.isArray(estado.boletin.jurado) && estado.boletin.jurado.length && estado.boletin.etapaId && !estado.boletin.juradoTxt[estado.boletin.etapaId])
    estado.boletin.juradoTxt[estado.boletin.etapaId] = estado.boletin.jurado.map((j) => [j.art, j.sujeto, j.sancion].filter(Boolean).join(" - ")).join("\n");
  delete estado.boletin.jurado;
  if (!estado.boletin.patroc) estado.boletin.patroc = {};
  if (!estado.boletin.firmas) estado.boletin.firmas = {};
  if (estado.boletin.catJoven === undefined) estado.boletin.catJoven = "";
  (estado.corredores || []).forEach((c) => {
    if (c.uciid === undefined) c.uciid = "";
    if (c.nac === undefined) c.nac = "";
  });
  (estado.etapas || []).forEach((e) => {
    if (!e.metas) e.metas = [];
    if (!e.montana) e.montana = [];
    if (e.salida === undefined) e.salida = "";
    if (e.recorrido === undefined) e.recorrido = "";
    if (e.km === undefined) e.km = "";
    if (!e.tipo) e.tipo = "linea"; // linea | cri (contrarreloj individual/prólogo) | cre (contrarreloj por equipos)
    // Migración a Opción B: convertir ganadores {pos:id} en ganadoresPorCat {categoria:{pos:id}}
    e.metas.forEach((m) => { migrarGanadores(m); if (m.cats === undefined) m.cats = null; });
    e.montana.forEach((pm) => { migrarGanadores(pm); if (pm.cats === undefined) pm.cats = null; });
  });
}

// Categorías a las que aplica una meta/premio.
// Si item.cats es null o vacío => aplica a TODAS las categorías de corredores existentes.
const CAT_UNICA = "Todas juntas";
function catsDeItem(item) {
  if (item.unica) return [CAT_UNICA]; // una sola lista para todos los corredores
  const todas = categoriasCorredores();
  if (!item.cats || !item.cats.length) return todas;
  // solo devuelve las que aún existan entre los corredores (por si se renombró/borró alguna)
  return item.cats.filter((c) => todas.includes(c));
}

// Convierte el formato viejo (ganadores por orden general) al nuevo (por categoría de corredor).
function migrarGanadores(item) {
  if (!item.ganadoresPorCat) item.ganadoresPorCat = {};
  if (item.ganadores && Object.keys(item.ganadores).length) {
    Object.keys(item.ganadores).forEach((pos) => {
      const cid = item.ganadores[pos];
      const c = corredorPorId(cid);
      const cat = c ? (c.categoria || "").trim() : "";
      if (cat) {
        if (!item.ganadoresPorCat[cat]) item.ganadoresPorCat[cat] = {};
        // no piso una asignación existente de la misma posición/categoría
        if (!item.ganadoresPorCat[cat][pos]) item.ganadoresPorCat[cat][pos] = cid;
      }
    });
  }
  delete item.ganadores; // ya no se usa
}
let saveTimer;
function marcarGuardado() {
  const el = $("#save-status");
  if (!el) return;
  el.textContent = "✓ Guardado " + new Date().toLocaleTimeString("es-CR");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { el.textContent = "Guardado automático activo"; }, 2500);
}

/* Tiempo en formato h:mm:ss(.ms) -> segundos */
function tiempoASegundos(str) {
  if (!str) return null;
  str = str.trim();
  if (!str) return null;
  const partes = str.split(":").map((p) => p.trim());
  let seg = 0;
  try {
    if (partes.length === 3) {
      seg = (+partes[0]) * 3600 + (+partes[1]) * 60 + parseFloat(partes[2]);
    } else if (partes.length === 2) {
      seg = (+partes[0]) * 60 + parseFloat(partes[1]);
    } else {
      seg = parseFloat(partes[0]);
    }
  } catch (e) { return null; }
  return isNaN(seg) ? null : seg;
}
function segundosATiempo(seg) {
  if (seg == null || isNaN(seg)) return "";
  const neg = seg < 0;
  seg = Math.abs(seg);
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const ss = (s < 10 ? "0" : "") + (Number.isInteger(s) ? s : s.toFixed(1));
  const mm = (m < 10 ? "0" : "") + m;
  const str = h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  return (neg ? "+" : "") + str;
}

function esquemaPuntosArray() {
  return (estado.evento.esquemaPuntos || "")
    .split(",")
    .map((x) => parseFloat(x.trim()))
    .filter((x) => !isNaN(x));
}

/* ---------- Corredores ---------- */
function corredorPorId(id) { return estado.corredores.find((c) => c.id === id); }

function agregarCorredor() {
  const dorsal = $("#c-dorsal").value.trim();
  const nombre = $("#c-nombre").value.trim();
  const uciid = $("#c-uciid").value.trim();
  // La categoría sale del desplegable; si eligió "Nueva categoría…" se toma del campo de texto
  const selCat = $("#c-categoria");
  const categoria = (selCat.value === "__nueva__")
    ? $("#c-categoria-nueva").value.trim()
    : selCat.value.trim();
  const nac = $("#c-nac").value.trim();
  const equipo = $("#c-equipo").value.trim();
  if (!nombre) { alert("El nombre es obligatorio."); return; }
  if (dorsal && estado.corredores.some((c) => String(c.dorsal) === String(dorsal))) {
    if (!confirm("Ya existe un corredor con ese dorsal. ¿Agregar de todos modos?")) return;
  }
  estado.corredores.push({ id: uid(), dorsal, nombre, uciid, categoria, nac, equipo });
  ["#c-dorsal", "#c-nombre", "#c-uciid", "#c-nac", "#c-equipo", "#c-categoria-nueva"].forEach((s) => ($(s).value = ""));
  $("#c-categoria-nueva").classList.add("hidden");
  $("#c-dorsal").focus();
  guardar();
  renderTodo(); // renderTodo -> actualizarDatalistCategorias deja la categoría recién usada seleccionada
  // Deja seleccionada la categoría que se acaba de usar (cómodo para cargar varios de la misma)
  if (categoria) { const s = $("#c-categoria"); if ([...s.options].some((o) => o.value === categoria)) s.value = categoria; }
}

let ordenCorredores = { campo: "dorsal", asc: true };
function renderCorredores() {
  const tbody = $("#tabla-corredores tbody");
  const filtro = ($("#buscar-corredor").value || "").toLowerCase();
  const filtroCat = ($("#filtro-cat-corredor") && $("#filtro-cat-corredor").value) || "";
  const filtroEq = ($("#filtro-eq-corredor") && $("#filtro-eq-corredor").value) || "";
  actualizarFiltrosCorredor();
  let lista = estado.corredores.slice();

  const { campo, asc } = ordenCorredores;
  lista.sort((a, b) => {
    let va = a[campo], vb = b[campo];
    if (campo === "dorsal") { va = parseFloat(va) || 1e9; vb = parseFloat(vb) || 1e9; }
    else { va = (va || "").toLowerCase(); vb = (vb || "").toLowerCase(); }
    if (va < vb) return asc ? -1 : 1;
    if (va > vb) return asc ? 1 : -1;
    return 0;
  });

  if (filtro) {
    lista = lista.filter((c) =>
      [c.dorsal, c.nombre, c.uciid, c.categoria, c.nac, c.equipo].join(" ").toLowerCase().includes(filtro));
  }
  if (filtroCat) lista = lista.filter((c) => (c.categoria || "").trim() === filtroCat);
  if (filtroEq) lista = lista.filter((c) => (c.equipo || "").trim() === filtroEq);

  tbody.innerHTML = "";
  lista.forEach((c) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(c.dorsal)}</td>
      <td>${escapeHtml(c.nombre)}</td>
      <td>${escapeHtml(c.uciid)}</td>
      <td>${escapeHtml(c.categoria)}</td>
      <td>${escapeHtml(c.nac)}</td>
      <td>${escapeHtml(c.equipo)}</td>
      <td class="no-print">
        <span class="link-action" data-edit="${c.id}">✏️</span>
        <span class="link-action" data-del="${c.id}">🗑️</span>
      </td>`;
    tbody.appendChild(tr);
  });
  // Muestra "N de M" cuando hay filtro activo
  const mostrados = lista.length, total = estado.corredores.length;
  $("#count-corredores").textContent = (mostrados !== total) ? `${mostrados} de ${total}` : total;

  tbody.querySelectorAll("[data-del]").forEach((el) =>
    el.addEventListener("click", () => eliminarCorredor(el.dataset.del)));
  tbody.querySelectorAll("[data-edit]").forEach((el) =>
    el.addEventListener("click", () => editarCorredor(el.dataset.edit)));

  actualizarDatalistCategorias();
}

function eliminarCorredor(id) {
  const c = corredorPorId(id);
  if (!c) return;
  if (!confirm(`¿Eliminar a ${c.nombre}? También se borrarán sus resultados en todas las etapas.`)) return;
  estado.corredores = estado.corredores.filter((x) => x.id !== id);
  estado.etapas.forEach((e) => { delete e.resultados[id]; });
  guardar();
  renderTodo();
}

function editarCorredor(id) {
  const c = corredorPorId(id);
  if (!c) return;
  const dorsal = prompt("Dorsal:", c.dorsal); if (dorsal === null) return;
  const nombre = prompt("Nombre:", c.nombre); if (nombre === null) return;
  const uciid = prompt("UCI ID:", c.uciid || ""); if (uciid === null) return;
  const categoria = prompt("Categoría:", c.categoria); if (categoria === null) return;
  const nac = prompt("Nacionalidad:", c.nac || ""); if (nac === null) return;
  const equipo = prompt("Equipo:", c.equipo); if (equipo === null) return;
  Object.assign(c, {
    dorsal: dorsal.trim(), nombre: nombre.trim(), uciid: uciid.trim(),
    categoria: categoria.trim(), nac: nac.trim(), equipo: equipo.trim()
  });
  guardar();
  renderTodo();
}

function actualizarDatalistCategorias() {
  const cats = [...new Set(estado.corredores.map((c) => c.categoria).filter(Boolean))].sort();

  // Desplegable de categoría en "Agregar corredor" (se arma con las categorías existentes)
  const selCat = $("#c-categoria");
  if (selCat) {
    const actual = selCat.value;
    selCat.innerHTML =
      (cats.length ? "" : '<option value="">— (aún no hay categorías) —</option>') +
      cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("") +
      '<option value="__nueva__">➕ Nueva categoría…</option>';
    // conserva la selección previa si sigue existiendo
    if (cats.includes(actual)) selCat.value = actual;
    else if (actual === "__nueva__") selCat.value = "__nueva__";
    else if (!cats.length) selCat.value = "__nueva__";
  }

  const filtro = $("#filtro-categoria");
  if (filtro) {
    const actual = filtro.value;
    filtro.innerHTML = '<option value="">Todas</option>' +
      cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    filtro.value = actual;
  }
}

// Rellena los selects de filtro (categoría y equipo) de la pestaña Corredores.
function actualizarFiltrosCorredor() {
  const selCat = $("#filtro-cat-corredor");
  const selEq = $("#filtro-eq-corredor");
  if (selCat) {
    const cats = [...new Set(estado.corredores.map((c) => (c.categoria || "").trim()).filter(Boolean))].sort();
    const actual = selCat.value;
    selCat.innerHTML = '<option value="">Todas las categorías</option>' +
      cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    if (cats.includes(actual)) selCat.value = actual;
  }
  if (selEq) {
    const eqs = [...new Set(estado.corredores.map((c) => (c.equipo || "").trim()).filter(Boolean))].sort();
    const actual = selEq.value;
    selEq.innerHTML = '<option value="">Todos los equipos</option>' +
      eqs.map((e) => `<option value="${escapeHtml(e)}">${escapeHtml(e)}</option>`).join("");
    if (eqs.includes(actual)) selEq.value = actual;
  }
}

/* ---------- Etapas ---------- */
function etapaPorId(id) { return estado.etapas.find((e) => e.id === id); }
function etapaActual() { return etapaPorId(estado.seleccion.etapaId); }

function nuevaEtapa() {
  const numero = estado.etapas.length + 1;
  const etapa = {
    id: uid(), numero,
    nombre: `Etapa ${numero}`,
    fecha: new Date().toISOString().slice(0, 10),
    salida: "", recorrido: "", km: "", tipo: "linea",
    resultados: {}, metas: [], montana: []
  };
  estado.etapas.push(etapa);
  estado.seleccion.etapaId = etapa.id;
  guardar();
  renderTodo();
}

function eliminarEtapa(id) {
  const e = etapaPorId(id) || etapaActual();
  if (!e) return;
  if (!confirm(`¿Eliminar "${e.nombre}" con todos sus datos (tiempos, metas y premios)?`)) return;
  estado.etapas = estado.etapas.filter((x) => x.id !== e.id);
  estado.etapas.forEach((et, i) => (et.numero = i + 1));
  if (estado.seleccion.etapaId === e.id) {
    estado.seleccion.etapaId = estado.etapas.length ? estado.etapas[0].id : null;
  }
  guardar();
  renderTodo();
}

function renderSelectEtapas() {
  const sel = $("#sel-etapa");
  if (!sel) return;
  sel.innerHTML = estado.etapas
    .map((e) => `<option value="${e.id}">${escapeHtml(e.nombre)}${e.fecha ? " · " + e.fecha : ""}</option>`)
    .join("");
  if (!estado.seleccion.etapaId && estado.etapas.length) estado.seleccion.etapaId = estado.etapas[0].id;
  if (estado.seleccion.etapaId) sel.value = estado.seleccion.etapaId;
}

function resultadoDe(etapa, corredorId) {
  if (!etapa.resultados[corredorId]) {
    etapa.resultados[corredorId] = { estado: "ok", tiempo: "", puntos: "" };
  }
  return etapa.resultados[corredorId];
}

/* ================================================================
   DATOS DE COMPETENCIA (definir etapas + metas + premios)
   ================================================================ */
// Casillas de categorías a las que aplica una meta/premio.
// tipo: "mv" o "pm". item.cats null/vacío = aplica a todas (todas marcadas).
function casillasCategorias(tipo, etapaId, item, catsCorredor) {
  if (!catsCorredor.length) {
    return `<div class="cats-check muted">Agregá corredores con categoría para elegir a cuáles aplica.</div>`;
  }
  const aplica = (!item.cats || !item.cats.length) ? catsCorredor : item.cats;
  const casillas = catsCorredor.map((cat) => {
    const marcada = aplica.includes(cat) ? "checked" : "";
    return `<label class="cat-check-item">
      <input type="checkbox" data-${tipo}-cat-aplica="${etapaId}:${item.id}:${encodeURIComponent(cat)}" ${marcada} /> ${escapeHtml(cat)}
    </label>`;
  }).join("");
  const unica = `<label class="cat-check-item"><input type="checkbox" data-unica="${tipo}:${etapaId}:${item.id}" ${item.unica ? "checked" : ""} /> <b>Lista única</b> (varias categorías compiten juntas)</label>`;
  return `<div class="cats-check">${unica}${item.unica ? "" : `<br><span class="cats-check-label">Aplica a:</span> ${casillas}`}</div>`;
}

// Marca/desmarca una categoría en item.cats. Si estaba en "todas" (null), lo materializa.
function toggleCategoriaItem(item, cat, marcar) {
  const todas = categoriasCorredores();
  // punto de partida: si cats es null/vacío, arranca desde "todas"
  let lista = (!item.cats || !item.cats.length) ? todas.slice() : item.cats.slice();
  if (marcar) {
    if (!lista.includes(cat)) lista.push(cat);
  } else {
    lista = lista.filter((c) => c !== cat);
  }
  // si quedó igual a todas, lo dejamos como null (equivale a "todas") para simplicidad
  const esTodas = todas.length && todas.every((c) => lista.includes(c)) && lista.length === todas.length;
  item.cats = esTodas ? null : lista;
}

function renderCompetencia() {
  const cont = $("#competencia-lista");
  const vacia = $("#competencia-vacia");
  if (!cont) return;

  if (!estado.etapas.length) {
    cont.innerHTML = "";
    if (vacia) vacia.classList.remove("hidden");
    return;
  }
  if (vacia) vacia.classList.add("hidden");

  const catsPremio = Object.keys(estado.puntuacion.montana).sort((a, b) => +a - +b);
  const catsCorredor = categoriasCorredores();

  cont.innerHTML = estado.etapas.map((e) => {
    const nMetas = (e.metas || []).length;
    const nPremios = (e.montana || []).length;

    const metasHTML = (e.metas || []).map((m, i) => `
      <div class="item-comp">
        <div class="item-comp-linea">
          <span class="col-num">${i + 1}</span>
          <input type="text" class="comp-input comp-nombre" value="${escapeHtml(m.nombre)}" placeholder="Lugar (ej: Rest. California Km 25)" data-cmeta="${e.id}:${m.id}" />
          <span class="link-action no-print" data-cmeta-del="${e.id}:${m.id}">🗑️</span>
        </div>
        ${casillasCategorias("mv", e.id, m, catsCorredor)}
      </div>`).join("") || `<p class="muted">Sin metas volantes.</p>`;

    const premiosHTML = (e.montana || []).map((pm, i) => {
      const opsCat = catsPremio.map((c) => `<option value="${c}" ${c === String(pm.categoria) ? "selected" : ""}>Cat ${c}</option>`).join("");
      return `
      <div class="item-comp">
        <div class="item-comp-linea">
          <span class="col-num">${i + 1}</span>
          <input type="text" class="comp-input comp-nombre" value="${escapeHtml(pm.nombre)}" placeholder="Lugar (ej: Bahía Carey Km 63)" data-cpm="${e.id}:${pm.id}" />
          <select class="pm-cat-premio" data-cpm-cat="${e.id}:${pm.id}" title="Categoría del premio (puntos)">${opsCat}</select>
          <span class="link-action no-print" data-cpm-del="${e.id}:${pm.id}">🗑️</span>
        </div>
        ${casillasCategorias("pm", e.id, pm, catsCorredor)}
      </div>`;
    }).join("") || `<p class="muted">Sin premios de montaña.</p>`;

    return `
      <div class="card comp-etapa">
        <div class="comp-etapa-datos">
          <div class="grid">
            <label>Nombre <input type="text" class="comp-input" value="${escapeHtml(e.nombre)}" data-eta="${e.id}:nombre" /></label>
            <label>Fecha <input type="date" class="comp-input" value="${escapeHtml(e.fecha)}" data-eta="${e.id}:fecha" /></label>
            <label>Hora de salida <input type="time" step="1" class="comp-input" value="${escapeHtml(e.salida)}" data-eta="${e.id}:salida" /></label>
            <label>Distancia (km) <input type="text" class="comp-input" value="${escapeHtml(e.km)}" placeholder="Ej: 102,0" data-eta="${e.id}:km" /></label>
            <label>Tipo de etapa
              <select class="comp-input" data-eta="${e.id}:tipo">
                ${Object.entries(TIPOS_ETAPA).map(([k, v]) => `<option value="${k}" ${(e.tipo || "linea") === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </label>
          </div>
          <details class="no-print hoja-etapa">
            <summary>📄 Hoja de la etapa (para el boletín de la etapa anterior)</summary>
            <div class="grid">
              <label>Sitio de salida <input type="text" class="comp-input" value="${escapeHtml(e.sitioSalida || "")}" data-eta="${e.id}:sitioSalida" /></label>
              <label>Inicio de firmas <input type="time" class="comp-input" value="${escapeHtml(e.firmaIni || "")}" data-eta="${e.id}:firmaIni" /></label>
              <label>Fin de firmas <input type="time" class="comp-input" value="${escapeHtml(e.firmaFin || "")}" data-eta="${e.id}:firmaFin" /></label>
              <label>Kilómetro 0 <input type="text" class="comp-input" value="${escapeHtml(e.km0 || "")}" placeholder="Ej: No hay" data-eta="${e.id}:km0" /></label>
              <label>Lugar de llegada <input type="text" class="comp-input" value="${escapeHtml(e.lugarLlegada || "")}" data-eta="${e.id}:lugarLlegada" /></label>
              <label>Abastecimiento <input type="text" class="comp-input" value="${escapeHtml(e.abastecimiento || "")}" placeholder="Ej: Pie en tierra del km 45 al km 84,4" data-eta="${e.id}:abastecimiento" /></label>
              <label>Límite de clasificación <input type="text" class="comp-input" value="${escapeHtml(e.limite || "")}" placeholder="Ej: 30 %" data-eta="${e.id}:limite" /></label>
              <label>Altimetría (imagen) <input type="file" accept="image/*" data-altimetria="${e.id}" />
                <span class="muted">${e.altimetria ? "✓ cargada" : "sin imagen"}</span>${e.altimetria ? ` <span class="link-action" data-altimetria-quitar="${e.id}">quitar</span>` : ""}</label>
            </div>
          </details>
          <label class="inline" style="max-width:none">Recorrido
            <input type="text" class="comp-input" value="${escapeHtml(e.recorrido)}" placeholder="Ej: Quepos-Dominical-Ciudad Cortés-Palmar Norte" data-eta="${e.id}:recorrido" />
          </label>
          <div class="comp-listas">
            <div class="comp-sublista">
              <h4 class="sub-h">🟢 Metas Volantes <span class="contador">${nMetas}</span></h4>
              ${metasHTML}
              <button class="btn small no-print" data-add-meta="${e.id}">+ meta volante</button>
            </div>
            <div class="comp-sublista">
              <h4 class="sub-h">🔴 Premios de Montaña <span class="contador">${nPremios}</span></h4>
              ${premiosHTML}
              <button class="btn small no-print" data-add-premio="${e.id}">+ premio de montaña</button>
            </div>
          </div>
          <div class="btn-row no-print" style="margin-top:10px">
            <button class="btn danger small" data-del-etapa="${e.id}">🗑️ Eliminar etapa</button>
          </div>
        </div>
      </div>`;
  }).join("");

  // Listeners de datos de etapa
  cont.querySelectorAll("[data-eta]").forEach((el) =>
    el.addEventListener("change", () => {
      const [id, campo] = el.dataset.eta.split(":");
      const e = etapaPorId(id);
      if (!e) return;
      e[campo] = el.value.trim();
      guardar();
      if (campo === "nombre" || campo === "fecha") { renderSelectEtapas(); renderEquipos(); }
    }));

  // Altimetría (imagen reducida)
  cont.querySelectorAll("[data-altimetria]").forEach((el) =>
    el.addEventListener("change", () => { cargarImagen(el.files[0], 900, "image/jpeg", (url) => { const e = etapaPorId(el.dataset.altimetria); if (e) { e.altimetria = url; guardar(); renderCompetencia(); } }); }));
  cont.querySelectorAll("[data-altimetria-quitar]").forEach((el) =>
    el.addEventListener("click", () => { const e = etapaPorId(el.dataset.altimetriaQuitar); if (e) { delete e.altimetria; guardar(); renderCompetencia(); } }));

  // Metas
  cont.querySelectorAll("[data-cmeta]").forEach((el) =>
    el.addEventListener("change", () => {
      const [eid, mid] = el.dataset.cmeta.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const m = e.metas.find((x) => x.id === mid);
      if (m) { m.nombre = el.value.trim(); guardar(); }
    }));
  cont.querySelectorAll("[data-cmeta-del]").forEach((el) =>
    el.addEventListener("click", () => {
      const [eid, mid] = el.dataset.cmetaDel.split(":");
      const e = etapaPorId(eid); if (!e) return;
      if (!confirm("¿Eliminar esta meta volante de la etapa?")) return;
      e.metas = e.metas.filter((x) => x.id !== mid);
      guardar(); renderCompetencia(); renderMetasVolantes();
    }));
  cont.querySelectorAll("[data-add-meta]").forEach((el) =>
    el.addEventListener("click", () => {
      const e = etapaPorId(el.dataset.addMeta); if (!e) return;
      if (!e.metas) e.metas = [];
      e.metas.push({ id: uid(), nombre: "", cats: null, ganadoresPorCat: {} });
      guardar(); renderCompetencia(); renderMetasVolantes();
    }));
  cont.querySelectorAll("[data-mv-cat-aplica]").forEach((el) =>
    el.addEventListener("change", () => {
      const [eid, mid, catEnc] = el.dataset.mvCatAplica.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const m = e.metas.find((x) => x.id === mid); if (!m) return;
      toggleCategoriaItem(m, decodeURIComponent(catEnc), el.checked);
      guardar(); renderMetasVolantes(); renderGeneralMV();
    }));

  cont.querySelectorAll("[data-unica]").forEach((el) =>
    el.addEventListener("change", () => {
      const [tipo, eid, iid] = el.dataset.unica.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const it = (tipo === "mv" ? e.metas : e.montana).find((x) => x.id === iid); if (!it) return;
      it.unica = el.checked;
      guardar(); renderCompetencia(); renderMetasVolantes(); renderPremiosMontana(); renderGeneralMV(); renderGeneralPM();
    }));

  // Premios
  cont.querySelectorAll("[data-cpm]").forEach((el) =>
    el.addEventListener("change", () => {
      const [eid, pid] = el.dataset.cpm.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const pm = e.montana.find((x) => x.id === pid);
      if (pm) { pm.nombre = el.value.trim(); guardar(); }
    }));
  cont.querySelectorAll("[data-cpm-cat]").forEach((el) =>
    el.addEventListener("change", () => {
      const [eid, pid] = el.dataset.cpmCat.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const pm = e.montana.find((x) => x.id === pid);
      if (pm) { pm.categoria = el.value; pm.ganadoresPorCat = {}; guardar(); renderPremiosMontana(); }
    }));
  cont.querySelectorAll("[data-cpm-del]").forEach((el) =>
    el.addEventListener("click", () => {
      const [eid, pid] = el.dataset.cpmDel.split(":");
      const e = etapaPorId(eid); if (!e) return;
      if (!confirm("¿Eliminar este premio de montaña de la etapa?")) return;
      e.montana = e.montana.filter((x) => x.id !== pid);
      guardar(); renderCompetencia(); renderPremiosMontana();
    }));
  cont.querySelectorAll("[data-add-premio]").forEach((el) =>
    el.addEventListener("click", () => {
      const e = etapaPorId(el.dataset.addPremio); if (!e) return;
      const cats = Object.keys(estado.puntuacion.montana).sort((a, b) => +a - +b);
      if (!cats.length) { alert("Primero configurá al menos una categoría de montaña en la pestaña Puntuación."); return; }
      if (!e.montana) e.montana = [];
      e.montana.push({ id: uid(), nombre: "", categoria: cats[0], cats: null, ganadoresPorCat: {} });
      guardar(); renderCompetencia(); renderPremiosMontana();
    }));
  cont.querySelectorAll("[data-pm-cat-aplica]").forEach((el) =>
    el.addEventListener("change", () => {
      const [eid, pid, catEnc] = el.dataset.pmCatAplica.split(":");
      const e = etapaPorId(eid); if (!e) return;
      const pm = e.montana.find((x) => x.id === pid); if (!pm) return;
      toggleCategoriaItem(pm, decodeURIComponent(catEnc), el.checked);
      guardar(); renderPremiosMontana(); renderGeneralPM();
    }));

  // Eliminar etapa
  cont.querySelectorAll("[data-del-etapa]").forEach((el) =>
    el.addEventListener("click", () => eliminarEtapa(el.dataset.delEtapa)));
}

function imprimirCompetencia() {
  mostrarSoloTab("competencia");
  prepararEncabezadoImpresion("Datos de competencia · Hoja de ruta");
  window.print();
}

// Segundos enteros (se ignoran fracciones; el margen evita errores de coma flotante)
function segEnteros(seg) { return Math.floor(seg + 1e-6); }
// Orden de llegada como número (sin dato = al final)
function numLlegada(v) { const n = parseInt(v, 10); return isNaN(n) ? 1e9 : n; }
// Siguiente número de llegada libre en una etapa
function siguienteLlegada(etapa) {
  let max = 0;
  Object.values(etapa.resultados || {}).forEach((r) => { const n = parseInt(r.llegada, 10); if (!isNaN(n) && n > max) max = n; });
  return max + 1;
}

/* Calcula posiciones de una etapa según tipo */
function calcularPosicionesEtapa(etapa) {
  const tipo = estado.evento.tipo;
  const activos = estado.corredores.filter((c) => {
    const r = etapa.resultados[c.id];
    return r && r.estado === "ok" && (tipo === "tiempo" ? tiempoASegundos(r.tiempo) != null : true);
  });

  if (tipo === "tiempo") {
    // En línea / CRE el tiempo cuenta en segundos enteros y, dentro del mismo segundo,
    // decide el orden de llegada de los jueces. En contrarreloj individual cuentan las fracciones.
    const conFracciones = etapa.tipo === "cri";
    activos.sort((a, b) => {
      const ra = etapa.resultados[a.id], rb = etapa.resultados[b.id];
      const sa = tiempoASegundos(ra.tiempo), sb = tiempoASegundos(rb.tiempo);
      const ka = conFracciones ? sa : segEnteros(sa), kb = conFracciones ? sb : segEnteros(sb);
      if (ka !== kb) return ka - kb;
      const la = numLlegada(ra.llegada), lb = numLlegada(rb.llegada);
      if (la !== lb) return la - lb;
      return sa - sb;
    });
  } else {
    // por puntos manuales: si el usuario ingresa puntos directamente, ordena por puntos desc;
    // si usa esquema, se asigna por orden de "posicion" manual. Aquí ordenamos por puntos ingresados.
    activos.sort((a, b) => (parseFloat(etapa.resultados[b.id].puntos) || 0) - (parseFloat(etapa.resultados[a.id].puntos) || 0));
  }
  const posiciones = {};
  activos.forEach((c, i) => (posiciones[c.id] = i + 1));
  return posiciones;
}

function renderEtapa() {
  renderSelectEtapas();
  const tipo = estado.evento.tipo;
  const e = etapaActual();
  const vacia = $("#etapa-vacia-msg");
  const detalle = $("#etapa-detalle");

  if (!e) { vacia.classList.remove("hidden"); detalle.classList.add("hidden"); return; }
  vacia.classList.add("hidden"); detalle.classList.remove("hidden");

  $("#etapa-titulo").textContent = e.nombre;
  const partesInfo = [];
  if (e.fecha) partesInfo.push("Fecha: " + e.fecha);
  if (e.salida) partesInfo.push("Salida: " + e.salida);
  if (e.km) partesInfo.push("Distancia: " + e.km + " km");
  partesInfo.push(tipo === "tiempo" ? "Clasificación por tiempo" : "Clasificación por puntos");
  $("#etapa-info").textContent = partesInfo.join(" · ");
  $("#etapa-recorrido").textContent = e.recorrido ? "Recorrido: " + e.recorrido : "";
  $("#etapa-recorrido").classList.toggle("hidden", !e.recorrido);
  $("#th-resultado").textContent = tipo === "tiempo" ? "Tiempo (h:mm:ss)" : "Puntos";

  // El cronómetro solo tiene sentido cuando se clasifica por tiempo
  const cronoBox = $("#crono-box");
  if (cronoBox) cronoBox.classList.toggle("hidden", tipo !== "tiempo");

  const posiciones = calcularPosicionesEtapa(e);
  const tbody = $("#tabla-etapa tbody");
  tbody.innerHTML = "";

  // ordena filas: primero por posición calculada, luego por dorsal
  const corredoresOrden = estado.corredores.slice().sort((a, b) => {
    const pa = posiciones[a.id] || 9999, pb = posiciones[b.id] || 9999;
    if (pa !== pb) return pa - pb;
    return (parseFloat(a.dorsal) || 1e9) - (parseFloat(b.dorsal) || 1e9);
  });

  corredoresOrden.forEach((c) => {
    const r = resultadoDe(e, c.id);
    const pos = posiciones[c.id] || "";
    const tr = document.createElement("tr");
    if (pos && pos <= 3) tr.className = "pos-" + pos;

    const inputResultado = tipo === "tiempo"
      ? `<input type="text" placeholder="h:mm:ss" value="${escapeHtml(r.tiempo || "")}" data-tiempo="${c.id}" />`
      : `<input type="number" step="any" placeholder="pts" value="${escapeHtml(r.puntos || "")}" data-puntos="${c.id}" />`;

    tr.innerHTML = `
      <td>${pos}</td>
      <td>${escapeHtml(c.dorsal)}</td>
      <td>${escapeHtml(c.nombre)}</td>
      <td>${escapeHtml(c.categoria)}</td>
      <td>${escapeHtml(c.equipo)}</td>
      <td>${inputResultado}</td>
      ${tipo === "tiempo" ? `<td><input type="number" min="1" step="1" class="input-corto" title="Orden de llegada (jueces)" value="${escapeHtml(r.llegada || "")}" data-llegada="${c.id}" /></td>
      <td><input type="text" class="input-corto" placeholder="m:ss" title="Sanción en tiempo (se suma en la general)" value="${escapeHtml(r.sancion || "")}" data-sancion="${c.id}" /></td>
      <td><input type="number" min="0" max="100" step="any" class="input-corto" placeholder="${escapeHtml(estado.evento.pctPerdida || "%")}" title="% de puntos que pierde por sanción (vacío = ninguno)" value="${escapeHtml(r.sancPts || "")}" data-sancpts="${c.id}" /></td>` : ""}
      <td>
        <select data-estado="${c.id}">
          <option value="ok" ${r.estado === "ok" ? "selected" : ""}>OK</option>
          <option value="DNF" ${r.estado === "DNF" ? "selected" : ""}>DNF</option>
          <option value="DNS" ${r.estado === "DNS" ? "selected" : ""}>DNS</option>
          <option value="DSQ" ${r.estado === "DSQ" ? "selected" : ""}>DSQ</option>
        </select>
      </td>
      <td class="no-print">${badgeEstado(r.estado)}</td>`;
    tbody.appendChild(tr);
  });

  // listeners
  tbody.querySelectorAll("[data-tiempo]").forEach((el) =>
    el.addEventListener("change", () => { resultadoDe(e, el.dataset.tiempo).tiempo = el.value; guardar(); renderEtapa(); }));
  tbody.querySelectorAll("[data-puntos]").forEach((el) =>
    el.addEventListener("change", () => { resultadoDe(e, el.dataset.puntos).puntos = el.value; guardar(); renderEtapa(); }));
  tbody.querySelectorAll("[data-estado]").forEach((el) =>
    el.addEventListener("change", () => { resultadoDe(e, el.dataset.estado).estado = el.value; guardar(); renderEtapa(); }));
  tbody.querySelectorAll("[data-llegada]").forEach((el) =>
    el.addEventListener("change", () => { resultadoDe(e, el.dataset.llegada).llegada = el.value.trim(); guardar(); renderEtapa(); }));
  tbody.querySelectorAll("[data-sancion]").forEach((el) =>
    el.addEventListener("change", () => {
      const v = el.value.trim();
      if (v && tiempoASegundos(v) == null) { alert("Sanción inválida. Usá m:ss (ej: 0:30 o 1:00)."); el.value = resultadoDe(e, el.dataset.sancion).sancion || ""; return; }
      resultadoDe(e, el.dataset.sancion).sancion = v; guardar(); renderEtapa();
    }));
  tbody.querySelectorAll("[data-sancpts]").forEach((el) =>
    el.addEventListener("change", () => {
      resultadoDe(e, el.dataset.sancpts).sancPts = el.value.trim(); guardar(); renderEtapa();
    }));
  const thLl = $("#th-llegada"), thSa = $("#th-sancion"), thSp = $("#th-sancpts");
  if (thSp) thSp.classList.toggle("hidden", tipo !== "tiempo");
  if (thLl) thLl.classList.toggle("hidden", tipo !== "tiempo");
  if (thSa) thSa.classList.toggle("hidden", tipo !== "tiempo");
}

function badgeEstado(est) {
  const map = { ok: '<span class="badge ok">OK</span>', DNF: '<span class="badge dnf">DNF</span>',
    DNS: '<span class="badge dns">DNS</span>', DSQ: '<span class="badge dsq">DSQ</span>' };
  return map[est] || "";
}

/* ---------- Clasificación general ---------- */
function calcularGeneral(etapasOpc) {
  const ets = etapasOpc || estado.etapas; // permite calcular la general "hasta la etapa N"
  const tipo = estado.evento.tipo;
  const esquema = esquemaPuntosArray();

  // Puestos de cada etapa (para el desempate) y última etapa corrida
  const posEtapa = {};
  if (tipo === "tiempo") ets.forEach((e) => { posEtapa[e.id] = calcularPosicionesEtapa(e); });
  const ultimaEtapa = ets[ets.length - 1];

  const filas = estado.corredores.map((c) => {
    let totalSeg = 0, totalPuntos = 0, etapasValidas = 0, sancionSeg = 0;
    let fraccionesCRI = 0, sumaPuestos = 0, ultimoPuesto = 9999;
    let estadoFinal = "ok";

    ets.forEach((e) => {
      const r = e.resultados[c.id];
      if (!r) { estadoFinal = marcarNoFinaliza(estadoFinal, "DNS"); return; }
      if (r.estado !== "ok") { estadoFinal = marcarNoFinaliza(estadoFinal, r.estado); return; }

      if (tipo === "tiempo") {
        const s = tiempoASegundos(r.tiempo);
        if (s == null) { estadoFinal = marcarNoFinaliza(estadoFinal, "DNS"); return; }
        // UCI 2.6.015: la general suma segundos enteros (+ sanciones)
        const sanc = tiempoASegundos(r.sancion) || 0;
        totalSeg += segEnteros(s) + sanc;
        sancionSeg += sanc;
        if (e.tipo === "cri") fraccionesCRI += s - segEnteros(s);
        const puesto = posEtapa[e.id][c.id] || 9999;
        if (e.tipo !== "cre") sumaPuestos += puesto;
        if (e === ultimaEtapa) ultimoPuesto = puesto;
        etapasValidas++;
      } else {
        let pts = parseFloat(r.puntos);
        if (isNaN(pts) && esquema.length) {
          const pos = calcularPosicionesEtapa(e)[c.id];
          if (pos && esquema[pos - 1] != null) pts = esquema[pos - 1];
        }
        if (!isNaN(pts)) { totalPuntos += pts; etapasValidas++; }
      }
    });

    return {
      corredor: c,
      totalSeg,
      sancionSeg,
      fraccionesCRI,
      sumaPuestos,
      ultimoPuesto,
      totalPuntos,
      etapasValidas,
      estadoFinal,
      finalizoTodas: estadoFinal === "ok" && etapasValidas === ets.length && ets.length > 0
    };
  });

  // ordenar
  if (tipo === "tiempo") {
    filas.sort((a, b) => {
      if (a.finalizoTodas !== b.finalizoTodas) return a.finalizoTodas ? -1 : 1;
      if (a.totalSeg !== b.totalSeg) return a.totalSeg - b.totalSeg;
      return criterioDesempate(a, b).cmp;
    });
    // Anota qué criterio decidió cada empate de tiempo (solo entre clasificados)
    for (let i = 1; i < filas.length; i++) {
      const a = filas[i - 1], b = filas[i];
      if (!a.finalizoTodas || !b.finalizoTodas || a.totalSeg !== b.totalSeg) continue;
      const d = criterioDesempate(a, b);
      a.desempate = a.desempate || d.texto;
      b.desempate = d.texto;
    }
  } else {
    filas.sort((a, b) => b.totalPuntos - a.totalPuntos);
  }

  // asignar posiciones (solo a quienes clasifican)
  let pos = 0;
  filas.forEach((f) => {
    const clasifica = tipo === "tiempo" ? f.finalizoTodas : (f.totalPuntos > 0 || f.estadoFinal === "ok");
    f.posicion = clasifica ? ++pos : "";
  });

  return filas;
}

// Desempate de la general por tiempos (UCI Art. 2.6.015):
// 1) fracciones de segundo de las contrarrelojes individuales (incl. prólogo)
// 2) suma de puestos en cada etapa (sin contar la contrarreloj por equipos)
// 3) puesto en la última etapa corrida
function criterioDesempate(a, b) {
  const fa = Math.round(a.fraccionesCRI * 1000), fb = Math.round(b.fraccionesCRI * 1000);
  if (fa !== fb) return { cmp: fa - fb, texto: "Décimas en contrarreloj" };
  if (a.sumaPuestos !== b.sumaPuestos) return { cmp: a.sumaPuestos - b.sumaPuestos, texto: "Suma de puestos de etapa" };
  if (a.ultimoPuesto !== b.ultimoPuesto) return { cmp: a.ultimoPuesto - b.ultimoPuesto, texto: "Puesto en la última etapa" };
  return { cmp: 0, texto: "Empate sin resolver" };
}

function marcarNoFinaliza(actual, nuevo) {
  // prioridad DSQ > DNF > DNS
  const prioridad = { ok: 0, DNS: 1, DNF: 2, DSQ: 3 };
  return prioridad[nuevo] > prioridad[actual] ? nuevo : actual;
}

// Mapa corredorId -> posición en la general individual por tiempos.
// Se usa como último criterio de desempate en metas volantes y montaña.
function posicionesGeneralTiempos(etapasOpc) {
  const mapa = {};
  // Fuerza el cálculo por tiempo aunque el evento esté en modo puntos
  const tipoPrev = estado.evento.tipo;
  estado.evento.tipo = "tiempo";
  try {
    calcularGeneral(etapasOpc).forEach((f) => { if (f.posicion) mapa[f.corredor.id] = f.posicion; });
  } finally {
    estado.evento.tipo = tipoPrev;
  }
  return mapa;
}

// Compara dos corredores por conteo de posiciones (más 1os, luego 2os, etc.).
// conteoA/conteoB: objeto { pos: cantidad }. Devuelve negativo si A va antes.
function compararPorConteoPosiciones(conteoA, conteoB, maxPos) {
  for (let p = 1; p <= maxPos; p++) {
    const a = conteoA[p] || 0, b = conteoB[p] || 0;
    if (a !== b) return b - a; // más cantidad = mejor
  }
  return 0;
}

function renderGeneral() {
  const tipo = estado.evento.tipo;
  const filtroCat = $("#filtro-categoria").value;
  let filas = calcularGeneral();
  if (filtroCat) filas = filas.filter((f) => f.corredor.categoria === filtroCat);

  $("#general-info").textContent =
    `${estado.etapas.length} etapa(s) · ${tipo === "tiempo" ? "Menor tiempo acumulado" : "Mayor puntaje acumulado"}` +
    (filtroCat ? ` · Categoría: ${filtroCat}` : "");

  const thead = $("#tabla-general thead");
  const tbody = $("#tabla-general tbody");

  const lider = filas.find((f) => f.posicion === 1);
  const hayEmpates = filas.some((f) => f.desempate);

  thead.innerHTML = tipo === "tiempo"
    ? `<tr><th>Pos.</th><th>Dorsal</th><th>Nombre</th><th>Categoría</th><th>Equipo</th><th>Tiempo total</th><th>Diferencia</th><th>Suma puestos</th><th>Etapas</th>${hayEmpates ? "<th>Desempate</th>" : ""}</tr>`
    : `<tr><th>Pos.</th><th>Dorsal</th><th>Nombre</th><th>Categoría</th><th>Equipo</th><th>Puntos</th><th>Etapas</th></tr>`;

  tbody.innerHTML = "";
  filas.forEach((f) => {
    const c = f.corredor;
    const tr = document.createElement("tr");
    if (f.posicion && f.posicion <= 3) tr.className = "pos-" + f.posicion;

    if (tipo === "tiempo") {
      const dif = (f.posicion && lider && f.posicion !== 1)
        ? "+" + segundosATiempo(f.totalSeg - lider.totalSeg)
        : (f.posicion === 1 ? "—" : "");
      tr.innerHTML = `
        <td>${f.posicion || badgeEstado(f.estadoFinal)}</td>
        <td>${escapeHtml(c.dorsal)}</td>
        <td>${escapeHtml(c.nombre)}</td>
        <td>${escapeHtml(c.categoria)}</td>
        <td>${escapeHtml(c.equipo)}</td>
        <td>${f.finalizoTodas ? segundosATiempo(f.totalSeg) : segundosATiempo(f.totalSeg) + " *"}${f.sancionSeg ? ` <span class="muted" title="Incluye sanciones">(+${segundosATiempo(f.sancionSeg)} sanc.)</span>` : ""}</td>
        <td>${dif}</td>
        <td>${f.finalizoTodas ? f.sumaPuestos : ""}</td>
        <td>${f.etapasValidas}/${estado.etapas.length}</td>
        ${hayEmpates ? `<td>${f.desempate ? escapeHtml(f.desempate) : ""}</td>` : ""}`;
    } else {
      tr.innerHTML = `
        <td>${f.posicion || badgeEstado(f.estadoFinal)}</td>
        <td>${escapeHtml(c.dorsal)}</td>
        <td>${escapeHtml(c.nombre)}</td>
        <td>${escapeHtml(c.categoria)}</td>
        <td>${escapeHtml(c.equipo)}</td>
        <td>${f.totalPuntos}</td>
        <td>${f.etapasValidas}/${estado.etapas.length}</td>`;
    }
    tbody.appendChild(tr);
  });
}

/* ---------- Cronómetro ---------- */
const crono = { inicio: 0, acumulado: 0, corriendo: false, raf: null };

function cronoFormato(ms) {
  const totalSeg = ms / 1000;
  const h = Math.floor(totalSeg / 3600);
  const m = Math.floor((totalSeg % 3600) / 60);
  const s = Math.floor(totalSeg % 60);
  const d = Math.floor((ms % 1000) / 100); // décimas
  const mm = (m < 10 ? "0" : "") + m;
  const ss = (s < 10 ? "0" : "") + s;
  return `${h}:${mm}:${ss}.${d}`;
}

function cronoTranscurrido() {
  return crono.acumulado + (crono.corriendo ? (performance.now() - crono.inicio) : 0);
}

function cronoTick() {
  $("#crono-display").textContent = cronoFormato(cronoTranscurrido());
  if (crono.corriendo) crono.raf = requestAnimationFrame(cronoTick);
}

function cronoStart() {
  if (crono.corriendo) return;
  crono.inicio = performance.now();
  crono.corriendo = true;
  $("#crono-display").classList.add("corriendo");
  cronoTick();
}
function cronoPausa() {
  if (!crono.corriendo) return;
  crono.acumulado = cronoTranscurrido();
  crono.corriendo = false;
  cancelAnimationFrame(crono.raf);
  $("#crono-display").classList.remove("corriendo");
  $("#crono-display").textContent = cronoFormato(crono.acumulado);
}
function cronoReset() {
  if (crono.corriendo || crono.acumulado > 0) {
    if (!confirm("¿Reiniciar el cronómetro a cero?")) return;
  }
  crono.corriendo = false;
  cancelAnimationFrame(crono.raf);
  crono.acumulado = 0;
  crono.inicio = 0;
  $("#crono-display").classList.remove("corriendo");
  $("#crono-display").textContent = cronoFormato(0);
  $("#crono-ultimo").textContent = "";
}

function cronoMarcar() {
  const e = etapaActual();
  if (!e) return;
  if (!crono.corriendo && crono.acumulado === 0) {
    alert("Primero iniciá el cronómetro (▶️ Iniciar).");
    return;
  }
  const dorsalInput = $("#crono-dorsal");
  const dorsal = dorsalInput.value.trim();
  if (!dorsal) { alert("Escribí el dorsal del corredor que llegó."); dorsalInput.focus(); return; }

  const c = estado.corredores.find((x) => String(x.dorsal) === String(dorsal));
  if (!c) { alert(`No hay ningún corredor con el dorsal ${dorsal}.`); dorsalInput.select(); return; }

  const ms = cronoTranscurrido();
  const r = resultadoDe(e, c.id);
  const tiempoStr = segundosATiempoCrono(ms / 1000);

  if (r.tiempo) {
    if (!confirm(`${c.nombre} (dorsal ${dorsal}) ya tenía el tiempo ${r.tiempo}. ¿Reemplazar por ${tiempoStr}?`)) return;
  }
  r.tiempo = tiempoStr;
  r.estado = "ok";
  if (!r.llegada) r.llegada = String(siguienteLlegada(e));
  guardar();

  $("#crono-ultimo").textContent = `✓ ${c.nombre} (dorsal ${dorsal}) → ${tiempoStr}`;
  dorsalInput.value = "";
  dorsalInput.focus();
  renderEtapa();

  // destello en la fila marcada
  const fila = document.querySelector(`#tabla-etapa [data-tiempo="${c.id}"]`);
  if (fila) { const tr = fila.closest("tr"); if (tr) { tr.classList.add("fila-marcada"); setTimeout(() => tr.classList.remove("fila-marcada"), 1000); } }
}

// Formato de tiempo desde el crono con décimas (h:mm:ss.d)
function segundosATiempoCrono(seg) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const mm = (m < 10 ? "0" : "") + m;
  const ss = (s < 10 ? "0" : "") + s.toFixed(1);
  return `${h}:${mm}:${ss}`;
}

/* ---------- Importar tiempos de la etapa desde CSV ---------- */
function importarTiempos(file) {
  const e = etapaActual();
  if (!e) { setTiemposMsg("Primero elegí una etapa.", true); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const filas = parseCSV(reader.result);
      if (!filas.length) { setTiemposMsg("El archivo está vacío.", true); return; }

      // Detecta encabezado (dorsal/tiempo)
      const primera = filas[0].map(normalizar);
      const esEncabezado = primera.some((c) => ["dorsal", "tiempo", "numero", "nro", "#", "time"].includes(c));
      let idx = { dorsal: 0, tiempo: 1 };
      let inicio = 0;
      if (esEncabezado) {
        inicio = 1;
        idx = { dorsal: -1, tiempo: -1 };
        primera.forEach((c, i) => {
          if (["dorsal", "numero", "nro", "#", "num"].includes(c)) idx.dorsal = i;
          else if (["tiempo", "time", "tiempos"].includes(c)) idx.tiempo = i;
          else if (["llegada", "orden", "orden de llegada", "pos", "puesto"].includes(c)) idx.llegada = i;
        });
        if (idx.dorsal === -1 || idx.tiempo === -1) idx = { dorsal: 0, tiempo: 1 };
      }

      let actualizados = 0, noEncontrados = [], invalidos = [];
      for (let r = inicio; r < filas.length; r++) {
        const f = filas[r];
        const dorsal = (f[idx.dorsal] || "").trim();
        const tiempoStr = (f[idx.tiempo] || "").trim();
        if (!dorsal && !tiempoStr) continue;
        const c = corredorPorDorsal(dorsal);
        if (!c) { noEncontrados.push(dorsal); continue; }
        if (!tiempoStr) continue; // sin tiempo: se salta (llena solo los que vienen)
        if (tiempoASegundos(tiempoStr) == null) { invalidos.push(dorsal); continue; }
        const res = resultadoDe(e, c.id);
        res.tiempo = tiempoStr;
        res.estado = "ok";
        // Orden de llegada: columna del CSV si viene; si no, el orden de las filas
        const llegCsv = idx.llegada != null ? parseInt((f[idx.llegada] || "").trim(), 10) : NaN;
        if (!isNaN(llegCsv)) res.llegada = String(llegCsv);
        else if (!res.llegada) res.llegada = String(siguienteLlegada(e));
        actualizados++;
      }
      guardar();
      renderEtapa();

      let msg = `✓ ${actualizados} tiempo(s) cargado(s) en ${e.nombre}.`;
      if (noEncontrados.length) msg += ` Dorsales no encontrados: ${noEncontrados.join(", ")}.`;
      if (invalidos.length) msg += ` Tiempos inválidos (dorsal): ${invalidos.join(", ")}.`;
      setTiemposMsg(msg, noEncontrados.length > 0 || invalidos.length > 0);
    } catch (err) {
      setTiemposMsg("No se pudo leer el CSV: " + err.message, true);
    }
  };
  reader.readAsText(file, "UTF-8");
}

function setTiemposMsg(txt, error) {
  const el = $("#tiempos-msg");
  if (!el) return;
  el.textContent = txt;
  el.style.color = error ? "var(--rojo)" : "var(--verde)";
}

function descargarPlantillaTiempos() {
  const contenido = "dorsal,tiempo\n1,3:24:15\n2,3:24:18\n5,3:25:02\n";
  const blob = new Blob(["\uFEFF" + contenido], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "plantilla-tiempos.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Impresión ---------- */
function prepararEncabezadoImpresion(subtitulo) {
  const ev = estado.evento;
  $("#print-header").innerHTML = `
    <h1>${escapeHtml(ev.nombre || "Evento de ciclismo")}</h1>
    ${ev.organiza ? `<p>${escapeHtml(ev.organiza)}</p>` : ""}
    <p><strong>${escapeHtml(subtitulo).replace(/\n/g, "<br>")}</strong></p>
    ${ev.comisario ? `<p>Comisario: ${escapeHtml(ev.comisario)}</p>` : ""}
    <p>Impreso: ${new Date().toLocaleString("es-CR")}</p>`;
}

function imprimirEtapa() {
  const e = etapaActual();
  if (!e) return;
  mostrarSoloTab("registro");
  const detalles = [];
  if (e.salida) detalles.push("Salida: " + e.salida);
  if (e.km) detalles.push(e.km + " km");
  let sub = `Resultados ${e.nombre}${e.fecha ? " · " + e.fecha : ""}`;
  if (detalles.length) sub += " · " + detalles.join(" · ");
  if (e.recorrido) sub += "\n" + e.recorrido;
  prepararEncabezadoImpresion(sub);
  window.print();
}
function imprimirGeneral() {
  mostrarSoloTab("general");
  prepararEncabezadoImpresion("Clasificación general");
  window.print();
}

/* ---------- Respaldo ---------- */
function exportar() {
  const blob = new Blob([JSON.stringify(estado, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const nombre = (estado.evento.nombre || "control-etapas").replace(/[^\w\-]+/g, "-").toLowerCase();
  a.download = `${nombre}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
function importar(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data.corredores || !data.etapas) throw new Error("Formato no válido");
      if (!confirm("Esto reemplazará todos los datos de este dispositivo. ¿Continuar?")) return;
      estado = Object.assign({ evento: {}, corredores: [], etapas: [], seleccion: {} }, data);
      migrar();
      guardar();
      cargarConfigEnUI();
      renderTodo();
      alert("Respaldo importado correctamente.");
    } catch (e) {
      alert("No se pudo importar: " + e.message);
    }
  };
  reader.readAsText(file);
}
function borrarTodo() {
  if (!confirm("¿Borrar TODOS los datos de este dispositivo? Esta acción no se puede deshacer.")) return;
  localStorage.removeItem(STORAGE_KEY);
  location.reload();
}

/* ---------- Importar corredores desde CSV ---------- */
// Parser de CSV que soporta comillas, comas/;/tab dentro de campos y saltos de línea escapados.
function parseCSV(texto) {
  // Detecta separador: coma, punto y coma o tabulación (el más frecuente en la 1ª línea)
  const primera = texto.split(/\r?\n/)[0] || "";
  const conteo = { ",": (primera.match(/,/g) || []).length,
                   ";": (primera.match(/;/g) || []).length,
                   "\t": (primera.match(/\t/g) || []).length };
  const sep = Object.keys(conteo).reduce((a, b) => (conteo[b] > conteo[a] ? b : a), ",");

  const filas = [];
  let campo = "", fila = [], enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (enComillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; }
        else enComillas = false;
      } else campo += ch;
    } else {
      if (ch === '"') enComillas = true;
      else if (ch === sep) { fila.push(campo); campo = ""; }
      else if (ch === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
      else if (ch === "\r") { /* ignora */ }
      else campo += ch;
    }
  }
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.some((c) => (c || "").trim() !== ""));
}

function normalizar(s) {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function importarCSV(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const filas = parseCSV(reader.result);
      if (!filas.length) { setCsvMsg("El archivo está vacío.", true); return; }

      // Detecta si la primera fila es encabezado
      const cabecerasConocidas = ["dorsal", "nombre", "uciid", "uci id", "uci", "categoria", "nac", "nacionalidad", "pais", "equipo", "numero", "nro", "#"];
      const primera = filas[0].map(normalizar);
      const esEncabezado = primera.some((c) => cabecerasConocidas.includes(c));

      // Mapa de columnas: por defecto orden dorsal,nombre,uciid,categoria,nac,equipo
      const ordenDefecto = { dorsal: 0, nombre: 1, uciid: 2, categoria: 3, nac: 4, equipo: 5 };
      let idx = Object.assign({}, ordenDefecto);
      let inicio = 0;
      if (esEncabezado) {
        inicio = 1;
        idx = { dorsal: -1, nombre: -1, uciid: -1, categoria: -1, nac: -1, equipo: -1 };
        primera.forEach((c, i) => {
          if (["dorsal", "numero", "nro", "#", "num"].includes(c)) idx.dorsal = i;
          else if (["nombre", "corredor", "atleta", "nombres"].includes(c)) idx.nombre = i;
          else if (["uciid", "uci id", "uci", "id uci", "uci_id"].includes(c)) idx.uciid = i;
          else if (["categoria", "cat", "categoría"].includes(c)) idx.categoria = i;
          else if (["nac", "nacionalidad", "pais", "país", "nacion"].includes(c)) idx.nac = i;
          else if (["equipo", "club", "team"].includes(c)) idx.equipo = i;
        });
        // Si no se reconoció "nombre", cae al orden por posición
        if (idx.nombre === -1) idx = Object.assign({}, ordenDefecto);
      }

      const nuevos = [];
      for (let r = inicio; r < filas.length; r++) {
        const f = filas[r];
        const get = (k) => (idx[k] >= 0 && idx[k] < f.length ? (f[idx[k]] || "").trim() : "");
        const nombre = get("nombre");
        if (!nombre) continue; // se salta filas sin nombre
        nuevos.push({
          id: uid(),
          dorsal: get("dorsal"),
          nombre,
          uciid: get("uciid"),
          categoria: get("categoria"),
          nac: get("nac"),
          equipo: get("equipo")
        });
      }

      if (!nuevos.length) {
        setCsvMsg("No se encontraron corredores válidos (revisá que haya una columna de nombre).", true);
        return;
      }

      const reemplazar = $("#csv-reemplazar").checked;
      const accion = reemplazar
        ? `REEMPLAZAR la lista actual (${estado.corredores.length}) por ${nuevos.length} corredores`
        : `AGREGAR ${nuevos.length} corredores a los ${estado.corredores.length} existentes`;
      if (!confirm(`Se van a importar ${nuevos.length} corredores.\n\nAcción: ${accion}.\n\n¿Continuar?`)) return;

      if (reemplazar) {
        estado.corredores = nuevos;
        // limpia resultados que apuntaban a corredores viejos
        estado.etapas.forEach((e) => (e.resultados = {}));
      } else {
        estado.corredores = estado.corredores.concat(nuevos);
      }
      guardar();
      renderTodo();
      setCsvMsg(`✓ Importados ${nuevos.length} corredores correctamente.`, false);
    } catch (e) {
      setCsvMsg("No se pudo leer el CSV: " + e.message, true);
    }
  };
  reader.readAsText(file, "UTF-8");
}

function setCsvMsg(txt, error) {
  const el = $("#csv-msg");
  el.textContent = txt;
  el.style.color = error ? "var(--rojo)" : "var(--verde)";
}

function descargarPlantillaCSV() {
  const contenido = "dorsal,nombre,uci id,categoria,nac,equipo\n" +
    "1,Juan Pérez,10012345678,Elite,CRC,Club Ciclista San José\n" +
    "2,María Rodríguez,10087654321,Máster A,CRC,Team Cartago\n" +
    "3,Carlos Mora,,Sub-23,MEX,\n";
  // BOM para que Excel abra bien los acentos
  const blob = new Blob(["\uFEFF" + contenido], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "plantilla-corredores.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ================================================================
   PUNTUACIÓN (tablas configurables)
   ================================================================ */
function objABuffer(obj) {
  // convierte {1:5,2:3} en filas ordenadas [{pos:1,pts:5},...]
  return Object.keys(obj).map((k) => ({ pos: +k, pts: obj[k] }))
    .sort((a, b) => a.pos - b.pos);
}

function renderPuntuacion() {
  const p = estado.puntuacion;

  // Metas volantes
  renderTablaSimple("#tabla-pts-mv tbody", p.metasVolantes, "mv");
  // Top 10
  renderTablaSimple("#tabla-pts-top tbody", p.top10, "top");

  // Montaña: una tabla por categoría
  const cont = $("#montana-cats");
  cont.innerHTML = "";
  Object.keys(p.montana).sort((a, b) => +a - +b).forEach((cat) => {
    const div = document.createElement("div");
    div.className = "mini-tabla";
    let filas = objABuffer(p.montana[cat]).map((r) => `
      <tr>
        <td>${r.pos}</td>
        <td><input type="number" step="any" value="${r.pts}" data-pm-cat="${cat}" data-pm-pos="${r.pos}" /></td>
        <td class="no-print"><span class="link-action" data-pm-del="${cat}:${r.pos}">🗑️</span></td>
      </tr>`).join("");
    div.innerHTML = `
      <h4>Categoría ${cat}</h4>
      <table class="tabla-pts">
        <thead><tr><th>Pos.</th><th>Puntos</th><th class="no-print"></th></tr></thead>
        <tbody>${filas}</tbody>
      </table>
      <div class="btn-row no-print">
        <button class="btn small" data-pm-addpos="${cat}">+ posición</button>
        <button class="btn small danger" data-pm-delcat="${cat}">Eliminar categoría ${cat}</button>
      </div>`;
    cont.appendChild(div);
  });

  // listeners montaña
  cont.querySelectorAll("[data-pm-cat]").forEach((el) =>
    el.addEventListener("change", () => {
      estado.puntuacion.montana[el.dataset.pmCat][el.dataset.pmPos] = parseFloat(el.value) || 0;
      guardar(); renderMV_PM();
    }));
  cont.querySelectorAll("[data-pm-del]").forEach((el) =>
    el.addEventListener("click", () => {
      const [cat, pos] = el.dataset.pmDel.split(":");
      delete estado.puntuacion.montana[cat][pos];
      guardar(); renderPuntuacion(); renderMV_PM();
    }));
  cont.querySelectorAll("[data-pm-addpos]").forEach((el) =>
    el.addEventListener("click", () => {
      const cat = el.dataset.pmAddpos;
      const posiciones = Object.keys(estado.puntuacion.montana[cat]).map(Number);
      const nueva = (posiciones.length ? Math.max(...posiciones) : 0) + 1;
      estado.puntuacion.montana[cat][nueva] = 0;
      guardar(); renderPuntuacion();
    }));
  cont.querySelectorAll("[data-pm-delcat]").forEach((el) =>
    el.addEventListener("click", () => {
      const cat = el.dataset.pmDelcat;
      if (!confirm(`¿Eliminar la categoría de montaña ${cat} y sus puntos?`)) return;
      delete estado.puntuacion.montana[cat];
      guardar(); renderPuntuacion(); renderMV_PM();
    }));
}

function renderTablaSimple(sel, obj, tipo) {
  const tbody = $(sel);
  tbody.innerHTML = objABuffer(obj).map((r) => `
    <tr>
      <td>${r.pos}</td>
      <td><input type="number" step="any" value="${r.pts}" data-${tipo}-pos="${r.pos}" /></td>
      <td class="no-print"><span class="link-action" data-${tipo}-del="${r.pos}">🗑️</span></td>
    </tr>`).join("");

  const objetivo = tipo === "mv" ? estado.puntuacion.metasVolantes : estado.puntuacion.top10;
  tbody.querySelectorAll(`[data-${tipo}-pos]`).forEach((el) =>
    el.addEventListener("change", () => {
      objetivo[el.dataset[tipo + "Pos"]] = parseFloat(el.value) || 0;
      guardar(); renderMV_PM();
    }));
  tbody.querySelectorAll(`[data-${tipo}-del]`).forEach((el) =>
    el.addEventListener("click", () => {
      delete objetivo[el.dataset[tipo + "Del"]];
      guardar(); renderPuntuacion(); renderMV_PM();
    }));
}

function agregarPosicionSimple(cual) {
  const obj = cual === "mv" ? estado.puntuacion.metasVolantes : estado.puntuacion.top10;
  const posiciones = Object.keys(obj).map(Number);
  const nueva = (posiciones.length ? Math.max(...posiciones) : 0) + 1;
  obj[nueva] = 0;
  guardar(); renderPuntuacion();
}

function agregarCategoriaMontana() {
  const cat = prompt("Número/nombre de la categoría (ej: 1, 2, 3, 4):");
  if (!cat) return;
  if (estado.puntuacion.montana[cat]) { alert("Esa categoría ya existe."); return; }
  estado.puntuacion.montana[cat] = { 1: 4, 2: 2, 3: 1 };
  guardar(); renderPuntuacion(); renderMV_PM();
}

function restaurarPuntuacion() {
  if (!confirm("¿Restaurar las tablas de puntos a los valores por defecto?")) return;
  estado.puntuacion = JSON.parse(JSON.stringify(PUNTUACION_DEFECTO));
  guardar(); renderPuntuacion(); renderMV_PM();
}

/* ================================================================
   METAS VOLANTES y PREMIOS DE MONTAÑA (registro por etapa)
   ================================================================ */
// (opcionesCorredores fue reemplazada por entrada de dorsal con celdaDorsal)
function corredorPorDorsal(dorsal) {
  const d = String(dorsal).trim();
  if (!d) return null;
  return estado.corredores.find((c) => String(c.dorsal).trim() === d) || null;
}

// Lista ordenada de las categorías de corredor presentes en la inscripción.
function categoriasCorredores() {
  return [...new Set(estado.corredores.map((c) => (c.categoria || "").trim()).filter(Boolean))].sort();
}

// HTML de la info del corredor según su dorsal, validando que pertenezca a la categoría esperada.
function infoDorsalHTML(corredorId, dorsal, categoriaEsperada) {
  const d = String(dorsal == null ? "" : dorsal).trim();
  if (!d && !corredorId) return `<span class="corredor-info muted">—</span>`;
  const c = corredorId ? corredorPorId(corredorId) : corredorPorDorsal(d);
  if (!c) return `<span class="corredor-info error">⚠️ dorsal no encontrado</span>`;
  const cat = (c.categoria || "").trim();
  if (categoriaEsperada && categoriaEsperada !== CAT_UNICA && cat !== categoriaEsperada) {
    return `<span class="corredor-info error">⚠️ ${escapeHtml(c.nombre)} es de ${escapeHtml(cat || "sin categoría")}, no de ${escapeHtml(categoriaEsperada)}</span>`;
  }
  return `<span class="corredor-info ok">${escapeHtml(c.nombre)}${c.equipo ? " · " + escapeHtml(c.equipo) : ""}</span>`;
}

// Celda de entrada por dorsal (Opción B): valida contra la categoría del bloque.
// tipoData: "mv" o "pm"; clave: identificador único del campo; corredorId guardado; catEsperada.
function celdaDorsal(tipoData, clave, corredorId, catEsperada) {
  const c = corredorId ? corredorPorId(corredorId) : null;
  const dorsalVal = c ? escapeHtml(c.dorsal) : "";
  return `
    <td><input type="number" class="dorsal-input" min="1" placeholder="Dorsal"
        value="${dorsalVal}" data-${tipoData}-gan="${clave}" /></td>
    <td class="corredor-cel" data-${tipoData}-info="${clave}">${infoDorsalHTML(corredorId, dorsalVal, catEsperada)}</td>`;
}

// Actualiza la celda de info sin re-renderizar toda la tabla (para no perder el foco).
function actualizarInfoDorsal(tipoData, clave, dorsal, catEsperada) {
  const cel = document.querySelector(`[data-${tipoData}-info="${CSS.escape(clave)}"]`);
  if (!cel) return;
  cel.innerHTML = infoDorsalHTML(null, dorsal, catEsperada);
}

// Devuelve el corredor válido para asignar en un bloque de categoría, o null.
// Si el dorsal existe pero es de otra categoría, NO lo asigna (retorna null).
function resolverDorsalEnCategoria(dorsal, catEsperada) {
  const c = corredorPorDorsal(dorsal);
  if (!c) return null;
  if (catEsperada && catEsperada !== CAT_UNICA && (c.categoria || "").trim() !== catEsperada) return null;
  return c;
}

/* ---- Metas Volantes ---- */
// Registro de ganadores de metas volantes en el Registro del día (usa la etapa seleccionada única).
function renderMetasVolantes() {
  const e = etapaActual();
  const cont = $("#mv-lista");
  const vacio = $("#mv-vacio");
  if (!cont) return;
  if (!e) { cont.innerHTML = ""; if (vacio) vacio.classList.remove("hidden"); renderGeneralMV(); return; }

  const cats = categoriasCorredores();
  if (!cats.length) {
    cont.innerHTML = `<div class="card"><p class="empty">Primero agregá corredores con su categoría en la pestaña Corredores.</p></div>`;
    if (vacio) vacio.classList.add("hidden");
    renderGeneralMV(); return;
  }

  const metas = e.metas || [];
  if (!metas.length) {
    cont.innerHTML = "";
    if (vacio) vacio.classList.remove("hidden");
    renderGeneralMV(); return;
  }
  if (vacio) vacio.classList.add("hidden");

  const posMV = Object.keys(estado.puntuacion.metasVolantes).map(Number).sort((a, b) => a - b);

  cont.innerHTML = metas.map((m, i) => {
    if (!m.ganadoresPorCat) m.ganadoresPorCat = {};
    const catsAplica = catsDeItem(m); // solo las categorías marcadas para esta meta
    const bloques = catsAplica.map((cat) => {
      const gan = m.ganadoresPorCat[cat] || {};
      const filas = posMV.map((pos) => {
        const pts = estado.puntuacion.metasVolantes[pos];
        const clave = `${m.id}|${cat}|${pos}`;
        return `<tr>
          <td>${pos}°</td>
          ${celdaDorsal("mv", clave, gan[pos] || "", cat)}
          <td>${pts} pts</td>
        </tr>`;
      }).join("");
      return `
        <div class="cat-bloque">
          <h5 class="cat-titulo">${escapeHtml(cat)}</h5>
          <table class="tabla-pts">
            <thead><tr><th>Pos.</th><th>Dorsal</th><th>Corredor</th><th>Puntos</th></tr></thead>
            <tbody>${filas}</tbody>
          </table>
        </div>`;
    }).join("") || `<p class="muted">Esta meta no aplica a ninguna categoría (marcá alguna en Datos de competencia).</p>`;
    return `
      <div class="mini-tabla">
        <div class="meta-head">
          <h4 class="meta-titulo">🟢 Meta ${i + 1}: ${escapeHtml(m.nombre || "(sin nombre)")}</h4>
        </div>
        <div class="cat-grid">${bloques}</div>
      </div>`;
  }).join("");

  cont.querySelectorAll("[data-mv-gan]").forEach((el) =>
    el.addEventListener("input", () => {
      const [mid, cat, pos] = el.dataset.mvGan.split("|");
      const m = e.metas.find((x) => x.id === mid);
      if (!m) return;
      if (!m.ganadoresPorCat[cat]) m.ganadoresPorCat[cat] = {};
      const dorsal = el.value.trim();
      const c = dorsal ? resolverDorsalEnCategoria(dorsal, cat) : null;
      if (c) m.ganadoresPorCat[cat][pos] = c.id;
      else delete m.ganadoresPorCat[cat][pos];
      actualizarInfoDorsal("mv", `${mid}|${cat}|${pos}`, dorsal, cat);
      guardar(); renderGeneralMV();
    }));

  renderGeneralMV();
}

function calcularGeneralMV(etapasOpc) {
  const ets = etapasOpc || estado.etapas;
  const puntos = {};  // corredorId -> total puntos
  const conteo = {};  // corredorId -> { pos: cantidad de veces }
  let maxPos = 1;

  ets.forEach((e) => {
    (e.metas || []).forEach((m) => {
      const porCat = m.ganadoresPorCat || {};
      const aplica = catsDeItem(m); // solo cuentan las categorías a las que aplica la meta
      Object.keys(porCat).forEach((cat) => {
        if (!aplica.includes(cat)) return; // ignora ganadores de categorías desmarcadas
        Object.keys(porCat[cat]).forEach((pos) => {
          const cid = porCat[cat][pos];
          if (!cid) return;
          const pts = estado.puntuacion.metasVolantes[pos] || 0;
          puntos[cid] = (puntos[cid] || 0) + pts;
          if (!conteo[cid]) conteo[cid] = {};
          conteo[cid][pos] = (conteo[cid][pos] || 0) + 1;
          maxPos = Math.max(maxPos, +pos);
        });
      });
    });
  });

  const posTiempos = posicionesGeneralTiempos(etapasOpc);
  return estado.corredores
    .map((c) => ({ corredor: c, total: puntos[c.id] || 0, conteo: conteo[c.id] || {} }))
    .filter((f) => f.total > 0)
    .sort((a, b) => {
      // 1) más puntos
      if (b.total !== a.total) return b.total - a.total;
      // 2) desempate: más 1os, luego 2os, 3os...
      const cmp = compararPorConteoPosiciones(a.conteo, b.conteo, maxPos);
      if (cmp !== 0) return cmp;
      // 3) mejor en la general de tiempos
      const pa = posTiempos[a.corredor.id] || 9999, pb = posTiempos[b.corredor.id] || 9999;
      return pa - pb;
    });
}

function renderGeneralMV() {
  actualizarFiltroCat("#filtro-cat-mv");
  const filtro = ($("#filtro-cat-mv") && $("#filtro-cat-mv").value) || "";
  let filas = calcularGeneralMV();
  if (filtro) filas = filas.filter((f) => (f.corredor.categoria || "") === filtro);

  const info = $("#mv-general-info");
  if (info) info.textContent = filtro ? "Categoría: " + filtro : "Todas las categorías";

  const tbody = $("#tabla-general-mv tbody");
  tbody.innerHTML = filas.map((f, i) => {
    const c = f.corredor;
    return `<tr class="${i < 3 ? "pos-" + (i + 1) : ""}">
      <td>${i + 1}</td>
      <td>${escapeHtml(c.dorsal)}</td>
      <td>${escapeHtml(c.nombre)}</td>
      <td>${escapeHtml(c.categoria)}</td>
      <td>${escapeHtml(c.equipo)}</td>
      <td>${f.total}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="empty">Aún no hay puntos registrados.</td></tr>`;
}

// Rellena un <select> de categorías (de corredores) conservando la selección.
function actualizarFiltroCat(sel) {
  const el = $(sel);
  if (!el) return;
  const cats = [...new Set(estado.corredores.map((c) => c.categoria).filter(Boolean))].sort();
  const actual = el.value;
  el.innerHTML = '<option value="">Todas las categorías</option>' +
    cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  el.value = actual;
}

/* ---- Premios de Montaña (registro de ganadores) ---- */
// Usa la etapa seleccionada única (Registro del día). El lugar y la categoría de premio
// se definen en Datos de competencia; acá solo se ingresan los ganadores.
function renderPremiosMontana() {
  const e = etapaActual();
  const cont = $("#pm-lista");
  const vacio = $("#pm-vacio");
  if (!cont) return;
  if (!e) { cont.innerHTML = ""; if (vacio) vacio.classList.remove("hidden"); renderGeneralPM(); return; }

  const catsCorredor = categoriasCorredores();
  if (!catsCorredor.length) {
    cont.innerHTML = `<div class="card"><p class="empty">Primero agregá corredores con su categoría en la pestaña Corredores.</p></div>`;
    if (vacio) vacio.classList.add("hidden");
    renderGeneralPM(); return;
  }

  const premios = e.montana || [];
  if (!premios.length) {
    cont.innerHTML = "";
    if (vacio) vacio.classList.remove("hidden");
    renderGeneralPM(); return;
  }
  if (vacio) vacio.classList.add("hidden");

  cont.innerHTML = premios.map((pm, i) => {
    if (!pm.ganadoresPorCat) pm.ganadoresPorCat = {};
    const tablaPts = estado.puntuacion.montana[pm.categoria] || {};
    const posiciones = Object.keys(tablaPts).map(Number).sort((a, b) => a - b);

    const catsAplica = catsDeItem(pm); // solo las categorías marcadas para este premio
    const bloques = catsAplica.map((cat) => {
      const gan = pm.ganadoresPorCat[cat] || {};
      const filas = posiciones.map((pos) => {
        const clave = `${pm.id}|${cat}|${pos}`;
        return `<tr>
          <td>${pos}°</td>
          ${celdaDorsal("pm", clave, gan[pos] || "", cat)}
          <td>${tablaPts[pos]} pts</td>
        </tr>`;
      }).join("") || `<tr><td colspan="4" class="muted">Categoría de premio sin puntos configurados.</td></tr>`;
      return `
        <div class="cat-bloque">
          <h5 class="cat-titulo">${escapeHtml(cat)}</h5>
          <table class="tabla-pts">
            <thead><tr><th>Pos.</th><th>Dorsal</th><th>Corredor</th><th>Puntos</th></tr></thead>
            <tbody>${filas}</tbody>
          </table>
        </div>`;
    }).join("") || `<p class="muted">Este premio no aplica a ninguna categoría (marcá alguna en Datos de competencia).</p>`;

    return `
      <div class="mini-tabla">
        <div class="meta-head">
          <h4 class="meta-titulo">🔴 Premio ${i + 1}: ${escapeHtml(pm.nombre || "(sin nombre)")} <span class="badge-cat">Cat ${escapeHtml(pm.categoria)}</span></h4>
        </div>
        <div class="cat-grid">${bloques}</div>
      </div>`;
  }).join("");

  cont.querySelectorAll("[data-pm-gan]").forEach((el) =>
    el.addEventListener("input", () => {
      const [pmid, cat, pos] = el.dataset.pmGan.split("|");
      const pm = e.montana.find((x) => x.id === pmid);
      if (!pm) return;
      if (!pm.ganadoresPorCat[cat]) pm.ganadoresPorCat[cat] = {};
      const dorsal = el.value.trim();
      const c = dorsal ? resolverDorsalEnCategoria(dorsal, cat) : null;
      if (c) pm.ganadoresPorCat[cat][pos] = c.id;
      else delete pm.ganadoresPorCat[cat][pos];
      actualizarInfoDorsal("pm", `${pmid}|${cat}|${pos}`, dorsal, cat);
      guardar(); renderGeneralPM();
    }));

  renderGeneralPM();
}

function calcularGeneralPM(etapasOpc) {
  const ets = etapasOpc || estado.etapas;
  const puntos = {};
  // primerosPorCatPremio[corredorId][categoriaPremio] = cantidad de 1os puestos
  const primeros = {};

  ets.forEach((e) => {
    (e.montana || []).forEach((pm) => {
      const tablaCat = estado.puntuacion.montana[pm.categoria] || {};
      const porCat = pm.ganadoresPorCat || {};
      const aplica = catsDeItem(pm); // solo cuentan las categorías a las que aplica el premio
      Object.keys(porCat).forEach((cat) => {
        if (!aplica.includes(cat)) return; // ignora ganadores de categorías desmarcadas
        Object.keys(porCat[cat]).forEach((pos) => {
          const cid = porCat[cat][pos];
          if (!cid) return;
          const pts = tablaCat[pos] || 0;
          puntos[cid] = (puntos[cid] || 0) + pts;
          if (+pos === 1) {
            if (!primeros[cid]) primeros[cid] = {};
            primeros[cid][pm.categoria] = (primeros[cid][pm.categoria] || 0) + 1;
          }
        });
      });
    });
  });

  // Categorías de premio ordenadas de la "más elevada" a la menor.
  // En ciclismo la 1ª es la más dura; con la config actual (3 y 4) equivale a
  // ordenar de menor número a mayor: 3 antes que 4.
  const catsPremioOrden = Object.keys(estado.puntuacion.montana).sort((a, b) => +a - +b);
  const posTiempos = posicionesGeneralTiempos(etapasOpc);

  return estado.corredores
    .map((c) => ({ corredor: c, total: puntos[c.id] || 0, primeros: primeros[c.id] || {} }))
    .filter((f) => f.total > 0)
    .sort((a, b) => {
      // 1) más puntos
      if (b.total !== a.total) return b.total - a.total;
      // 2) desempate: más 1os en la categoría más elevada, luego la siguiente...
      for (const cat of catsPremioOrden) {
        const pa = a.primeros[cat] || 0, pb = b.primeros[cat] || 0;
        if (pa !== pb) return pb - pa;
      }
      // 3) mejor en la general de tiempos
      const ta = posTiempos[a.corredor.id] || 9999, tb = posTiempos[b.corredor.id] || 9999;
      return ta - tb;
    });
}

function renderGeneralPM() {
  actualizarFiltroCat("#filtro-cat-pm");
  const filtro = ($("#filtro-cat-pm") && $("#filtro-cat-pm").value) || "";
  let filas = calcularGeneralPM();
  if (filtro) filas = filas.filter((f) => (f.corredor.categoria || "") === filtro);

  const info = $("#pm-general-info");
  if (info) info.textContent = filtro ? "Categoría: " + filtro : "Todas las categorías";

  const tbody = $("#tabla-general-pm tbody");
  tbody.innerHTML = filas.map((f, i) => {
    const c = f.corredor;
    return `<tr class="${i < 3 ? "pos-" + (i + 1) : ""}">
      <td>${i + 1}</td>
      <td>${escapeHtml(c.dorsal)}</td>
      <td>${escapeHtml(c.nombre)}</td>
      <td>${escapeHtml(c.categoria)}</td>
      <td>${escapeHtml(c.equipo)}</td>
      <td>${f.total}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="empty">Aún no hay puntos registrados.</td></tr>`;
}

function renderMV_PM() {
  renderMetasVolantes();
  renderPremiosMontana();
}

function imprimirGeneralMV() {
  mostrarSoloTab("metas");
  const cat = ($("#filtro-cat-mv") && $("#filtro-cat-mv").value) || "";
  prepararEncabezadoImpresion("Clasificación general · Metas Volantes" + (cat ? " · Categoría: " + cat : ""));
  window.print();
}
function imprimirGeneralPM() {
  mostrarSoloTab("montana");
  const cat = ($("#filtro-cat-pm") && $("#filtro-cat-pm").value) || "";
  prepararEncabezadoImpresion("Clasificación general · Premios de Montaña" + (cat ? " · Categoría: " + cat : ""));
  window.print();
}

/* ================================================================
   CLASIFICACIÓN POR EQUIPOS
   ================================================================ */

// Lista de equipos presentes en la inscripción (no vacíos).
function equiposLista() {
  return [...new Set(estado.corredores.map((c) => (c.equipo || "").trim()).filter(Boolean))].sort();
}

// Clasificación por equipos de UNA etapa.
// Cada equipo = suma de los 3 mejores tiempos (corredores con tiempo válido y estado ok).
// Devuelve filas ordenadas con: equipo, seg (suma), sumaPuestos, mejorPuesto, completos(bool).
function calcularEquiposEtapa(etapa) {
  const posiciones = calcularPosicionesEtapa(etapa); // corredorId -> puesto individual en la etapa
  const porEquipo = {};

  estado.corredores.forEach((c) => {
    const eq = (c.equipo || "").trim();
    if (!eq) return;
    const r = etapa.resultados[c.id];
    if (!r || r.estado !== "ok") return;
    const seg = tiempoASegundos(r.tiempo);
    if (seg == null) return;
    const puesto = posiciones[c.id] || 9999;
    if (!porEquipo[eq]) porEquipo[eq] = [];
    porEquipo[eq].push({ seg, puesto });
  });

  const filas = Object.keys(porEquipo).map((eq) => {
    const corredores = porEquipo[eq].sort((a, b) => a.seg - b.seg);
    const mejores3 = corredores.slice(0, 3);
    const completos = mejores3.length >= 3;
    const seg = mejores3.reduce((s, x) => s + x.seg, 0);
    const sumaPuestos = mejores3.reduce((s, x) => s + x.puesto, 0);
    const mejorPuesto = mejores3.length ? Math.min(...mejores3.map((x) => x.puesto)) : 9999;
    return { equipo: eq, seg, sumaPuestos, mejorPuesto, completos, cantidad: mejores3.length };
  }).filter((f) => f.completos); // se necesita al menos 3 tiempos

  // Orden diaria: menor tiempo; desempate suma de puestos; luego mejor corredor
  filas.sort((a, b) => {
    if (a.seg !== b.seg) return a.seg - b.seg;
    if (a.sumaPuestos !== b.sumaPuestos) return a.sumaPuestos - b.sumaPuestos;
    return a.mejorPuesto - b.mejorPuesto;
  });
  filas.forEach((f, i) => (f.posicion = i + 1));
  return filas;
}

// Clasificación general por equipos: suma de los 3 mejores tiempos de todas las etapas.
function calcularEquiposGeneral(etapasOpc) {
  const ets = etapasOpc || estado.etapas;
  const acum = {}; // equipo -> { seg, etapasCompletas, primeros:{pos:cant} }
  const posEtapaPorEquipo = {}; // equipo -> [puestos en cada etapa]

  // recolectar puestos de la clasificación por equipos de cada etapa (para desempate)
  ets.forEach((e) => {
    const clasif = calcularEquiposEtapa(e);
    clasif.forEach((f) => {
      if (!posEtapaPorEquipo[f.equipo]) posEtapaPorEquipo[f.equipo] = {};
      posEtapaPorEquipo[f.equipo][f.posicion] = (posEtapaPorEquipo[f.equipo][f.posicion] || 0) + 1;
    });
  });

  const posIndiv = posicionesGeneralTiempos(etapasOpc); // corredorId -> pos general individual

  // suma de tiempos por equipo (3 mejores por etapa, sumados en todas las etapas)
  const equipos = equiposLista();
  const filas = equipos.map((eq) => {
    let seg = 0, etapasValidas = 0, completoTodas = true;
    ets.forEach((e) => {
      const clasif = calcularEquiposEtapa(e).find((f) => f.equipo === eq);
      if (clasif) { seg += clasif.seg; etapasValidas++; }
      else completoTodas = false;
    });
    // mejor corredor del equipo en la general individual (para último desempate)
    let mejorIndiv = 9999;
    estado.corredores.forEach((c) => {
      if ((c.equipo || "").trim() === eq && posIndiv[c.id]) mejorIndiv = Math.min(mejorIndiv, posIndiv[c.id]);
    });
    return {
      equipo: eq, seg, etapasValidas, completoTodas,
      primeros: posEtapaPorEquipo[eq] || {}, mejorIndiv
    };
  }).filter((f) => f.etapasValidas > 0);

  const maxPos = equipos.length || 1;
  filas.sort((a, b) => {
    // solo comparan directo si ambos completaron todas las etapas; los incompletos van al final
    if (a.completoTodas !== b.completoTodas) return a.completoTodas ? -1 : 1;
    if (a.seg !== b.seg) return a.seg - b.seg;
    // desempate: más 1os en la clasif por equipos de etapa, luego 2os...
    const cmp = compararPorConteoPosiciones(a.primeros, b.primeros, maxPos);
    if (cmp !== 0) return cmp;
    // luego mejor corredor en la general individual
    return a.mejorIndiv - b.mejorIndiv;
  });
  filas.forEach((f, i) => (f.posicion = i + 1));
  return filas;
}

function renderEquipos() {
  // Diaria (etapa seleccionada, reutiliza el selector propio de esta pestaña)
  const sel = $("#sel-etapa-eq");
  if (sel) {
    sel.innerHTML = estado.etapas.map((e) =>
      `<option value="${e.id}">${escapeHtml(e.nombre)}${e.fecha ? " · " + e.fecha : ""}</option>`).join("");
    if (!estado.seleccion.etapaEq && estado.etapas.length) estado.seleccion.etapaEq = estado.etapas[0].id;
    if (estado.seleccion.etapaEq) sel.value = estado.seleccion.etapaEq;
  }

  const e = etapaPorId(estado.seleccion.etapaEq);
  const tbodyD = $("#tabla-equipos-etapa tbody");
  if (e) {
    const filas = calcularEquiposEtapa(e);
    tbodyD.innerHTML = filas.map((f) => `
      <tr class="${f.posicion <= 3 ? "pos-" + f.posicion : ""}">
        <td>${f.posicion}</td>
        <td>${escapeHtml(f.equipo)}</td>
        <td>${segundosATiempo(f.seg)}</td>
      </tr>`).join("") || `<tr><td colspan="3" class="empty">No hay equipos con al menos 3 tiempos en esta etapa.</td></tr>`;
  } else {
    tbodyD.innerHTML = `<tr><td colspan="3" class="empty">No hay etapas.</td></tr>`;
  }

  // General
  const filasG = calcularEquiposGeneral();
  const lider = filasG.find((f) => f.posicion === 1);
  const tbodyG = $("#tabla-equipos-general tbody");
  tbodyG.innerHTML = filasG.map((f) => {
    const dif = (lider && f.completoTodas && f.posicion !== 1) ? "+" + segundosATiempo(f.seg - lider.seg)
      : (f.posicion === 1 ? "—" : "");
    return `<tr class="${f.posicion <= 3 ? "pos-" + f.posicion : ""}">
      <td>${f.posicion}</td>
      <td>${escapeHtml(f.equipo)}</td>
      <td>${segundosATiempo(f.seg)}${f.completoTodas ? "" : " *"}</td>
      <td>${dif}</td>
      <td>${f.etapasValidas}/${estado.etapas.length}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="5" class="empty">Aún no hay datos suficientes.</td></tr>`;

  const info = $("#equipos-info");
  if (info) info.textContent = "Suma de los 3 mejores tiempos por equipo. (*) no completó todas las etapas.";
}

function imprimirEquipos() {
  mostrarSoloTab("equipos");
  prepararEncabezadoImpresion("Clasificación por Equipos");
  window.print();
}

/* ================================================================
   ORDEN DE CARAVANA (rifa por cantidad de integrantes)
   ================================================================ */
// Cantidad de corredores por equipo.
function integrantesPorEquipo() {
  const conteo = {};
  estado.corredores.forEach((c) => {
    const eq = (c.equipo || "").trim();
    if (!eq) return;
    conteo[eq] = (conteo[eq] || 0) + 1;
  });
  return conteo; // { equipo: cantidad }
}

// Grupo de rifa según cantidad: 1 = 5-6, 2 = 4-3, 3 = menos de 3.
function grupoCaravana(cant) {
  if (cant >= 5) return 1;
  if (cant >= 3) return 2;
  return 3;
}

const NOMBRE_GRUPO_CARAVANA = {
  1: "1° Equipos de 5 o 6 corredores",
  2: "2° Equipos de 4 y 3 corredores",
  3: "3° Equipos de menos de 3 corredores"
};

// Genera (rifa) un orden aleatorio dentro de cada grupo y lo guarda.
function rifarCaravana() {
  const conteo = integrantesPorEquipo();
  const grupos = { 1: [], 2: [], 3: [] };
  Object.keys(conteo).forEach((eq) => grupos[grupoCaravana(conteo[eq])].push(eq));

  // baraja cada grupo (Fisher–Yates)
  const orden = [];
  [1, 2, 3].forEach((g) => {
    const arr = grupos[g];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    arr.forEach((eq) => orden.push({ equipo: eq, grupo: g, integrantes: conteo[eq] }));
  });

  estado.caravana = orden;
  guardar();
  renderCaravana();
}

function renderCaravana() {
  const tbody = $("#tabla-caravana tbody");
  if (!tbody) return;
  const orden = estado.caravana || [];
  if (!orden.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty">Presioná “🎲 Rifar orden” para generar el orden de caravana.</td></tr>`;
    return;
  }
  tbody.innerHTML = orden.map((o, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(o.equipo)}</td>
      <td>${o.integrantes}</td>
      <td class="muted">${escapeHtml(NOMBRE_GRUPO_CARAVANA[o.grupo])}</td>
    </tr>`).join("");
}

function imprimirCaravana() {
  mostrarSoloTab("equipos");
  prepararEncabezadoImpresion("Orden de Caravana");
  window.print();
}

/* ---------- UI ---------- */
function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function mostrarSoloTab(tab) {
  $$(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $$(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== "tab-" + tab));
  if (tab === "boletin") renderBoletin();
}

function cargarConfigEnUI() {
  const ev = estado.evento;
  $("#ev-nombre").value = ev.nombre || "";
  $("#ev-organiza").value = ev.organiza || "";
  $("#ev-comisario").value = ev.comisario || "";
  $("#ev-pctperdida").value = ev.pctPerdida || "";
  $("#ev-limitepct").value = ev.limitePct || "";
  $("#ev-tipo").value = ev.tipo || "tiempo";
  $("#ev-esquema-puntos").value = ev.esquemaPuntos || "";
  $("#puntos-config").classList.toggle("hidden", ev.tipo !== "puntos");
}

function renderTodo() {
  renderCorredores();
  renderCompetencia();
  renderEtapa();
  renderGeneral();
  renderPuntuacion();
  renderMV_PM();
  renderEquipos();
  renderCaravana();
  actualizarDatalistCategorias();
  renderBoletin();
}

// Sub-pestañas dentro de "Registro del día" (Tiempos / Metas / Montaña)
function mostrarSubtab(sub) {
  $$(".subtab-btn").forEach((b) => b.classList.toggle("active", b.dataset.subtab === sub));
  $$(".subpanel").forEach((p) => p.classList.toggle("hidden", p.id !== "subtab-" + sub));
}

/* ---------- Eventos ---------- */
function init() {
  cargar();
  cargarConfigEnUI();
  renderTodo();

  // Config evento
  $("#ev-nombre").addEventListener("input", (e) => { estado.evento.nombre = e.target.value; guardar(); });
  $("#ev-organiza").addEventListener("input", (e) => { estado.evento.organiza = e.target.value; guardar(); });
  $("#ev-comisario").addEventListener("input", (e) => { estado.evento.comisario = e.target.value; guardar(); });
  $("#ev-pctperdida").addEventListener("change", (e) => { estado.evento.pctPerdida = e.target.value.trim(); guardar(); renderEtapa(); });
  $("#ev-limitepct").addEventListener("change", (e) => { estado.evento.limitePct = e.target.value.trim(); guardar(); });
  $("#ev-tipo").addEventListener("change", (e) => {
    estado.evento.tipo = e.target.value;
    $("#puntos-config").classList.toggle("hidden", e.target.value !== "puntos");
    guardar(); renderTodo();
  });
  $("#ev-esquema-puntos").addEventListener("input", (e) => { estado.evento.esquemaPuntos = e.target.value; guardar(); renderGeneral(); });

  // Tabs
  $$(".tab-btn").forEach((b) => b.addEventListener("click", () => mostrarSoloTab(b.dataset.tab)));

  // Corredores
  $("#btn-add-corredor").addEventListener("click", agregarCorredor);
  ["#c-dorsal", "#c-nombre", "#c-uciid", "#c-nac", "#c-equipo", "#c-categoria-nueva"].forEach((s) =>
    $(s).addEventListener("keydown", (e) => { if (e.key === "Enter") agregarCorredor(); }));
  // Mostrar el campo de texto solo cuando se elige "Nueva categoría…"
  $("#c-categoria").addEventListener("change", (e) => {
    const nueva = $("#c-categoria-nueva");
    if (e.target.value === "__nueva__") { nueva.classList.remove("hidden"); nueva.focus(); }
    else { nueva.classList.add("hidden"); nueva.value = ""; }
  });
  $("#buscar-corredor").addEventListener("input", renderCorredores);
  $("#filtro-cat-corredor").addEventListener("change", renderCorredores);
  $("#filtro-eq-corredor").addEventListener("change", renderCorredores);
  $("#btn-importar-csv").addEventListener("click", () => $("#file-csv").click());
  $("#btn-plantilla-csv").addEventListener("click", descargarPlantillaCSV);
  $("#file-csv").addEventListener("change", (e) => { if (e.target.files[0]) importarCSV(e.target.files[0]); e.target.value = ""; });
  $$("#tabla-corredores th[data-sort]").forEach((th) =>
    th.addEventListener("click", () => {
      const campo = th.dataset.sort;
      ordenCorredores.asc = ordenCorredores.campo === campo ? !ordenCorredores.asc : true;
      ordenCorredores.campo = campo;
      renderCorredores();
    }));

  // Datos de competencia
  $("#btn-nueva-etapa").addEventListener("click", nuevaEtapa);
  $("#btn-imprimir-competencia").addEventListener("click", imprimirCompetencia);

  // Registro del día
  $("#sel-etapa").addEventListener("change", (e) => {
    estado.seleccion.etapaId = e.target.value; guardar();
    renderEtapa(); renderMetasVolantes(); renderPremiosMontana();
  });
  $("#btn-imprimir-etapa").addEventListener("click", imprimirEtapa);
  $$(".subtab-btn").forEach((b) => b.addEventListener("click", () => mostrarSubtab(b.dataset.subtab)));
  $("#btn-importar-tiempos").addEventListener("click", () => $("#file-tiempos").click());
  $("#btn-plantilla-tiempos").addEventListener("click", descargarPlantillaTiempos);
  $("#file-tiempos").addEventListener("change", (ev) => { if (ev.target.files[0]) importarTiempos(ev.target.files[0]); ev.target.value = ""; });

  // Cronómetro
  $("#crono-start").addEventListener("click", cronoStart);
  $("#crono-pausa").addEventListener("click", cronoPausa);
  $("#crono-reset").addEventListener("click", cronoReset);
  $("#crono-marcar-btn").addEventListener("click", cronoMarcar);
  $("#crono-dorsal").addEventListener("keydown", (e) => { if (e.key === "Enter") cronoMarcar(); });

  // General
  $("#filtro-categoria").addEventListener("change", renderGeneral);
  $("#btn-imprimir-general").addEventListener("click", imprimirGeneral);

  // Puntuación
  $("#btn-pts-mv-add").addEventListener("click", () => agregarPosicionSimple("mv"));
  $("#btn-pts-top-add").addEventListener("click", () => agregarPosicionSimple("top"));
  $("#btn-pts-montana-add").addEventListener("click", agregarCategoriaMontana);
  $("#btn-pts-restaurar").addEventListener("click", restaurarPuntuacion);

  // Metas Volantes (general acumulada)
  $("#btn-imprimir-mv").addEventListener("click", imprimirGeneralMV);
  $("#filtro-cat-mv").addEventListener("change", renderGeneralMV);

  // Premios de Montaña (general acumulada)
  $("#btn-imprimir-pm").addEventListener("click", imprimirGeneralPM);
  $("#filtro-cat-pm").addEventListener("change", renderGeneralPM);

  // Equipos
  $("#sel-etapa-eq").addEventListener("change", (e) => { estado.seleccion.etapaEq = e.target.value; guardar(); renderEquipos(); });
  $("#btn-imprimir-equipos").addEventListener("click", imprimirEquipos);
  $("#btn-rifar-caravana").addEventListener("click", rifarCaravana);
  $("#btn-imprimir-caravana").addEventListener("click", imprimirCaravana);

  // Respaldo
  $("#btn-exportar").addEventListener("click", exportar);
  $("#btn-importar").addEventListener("click", () => $("#file-importar").click());
  $("#file-importar").addEventListener("change", (e) => { if (e.target.files[0]) importar(e.target.files[0]); e.target.value = ""; });
  $("#btn-borrar-todo").addEventListener("click", borrarTodo);

  initBoletin();
}


/* ================================================================
   BOLETÍN DIARIO (clasificación oficial de cada etapa, para imprimir/PDF)
   ================================================================ */
const ORDINALES_ETAPA = ["", "PRIMERA", "SEGUNDA", "TERCERA", "CUARTA", "QUINTA", "SEXTA", "SÉPTIMA", "OCTAVA", "NOVENA", "DÉCIMA"];

function fmtFechaBol(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || "");
}
// Tiempo para mostrar: segundos enteros (contrarreloj individual: con décimas)
function tiempoBol(seg, conDecimas) {
  if (seg == null || isNaN(seg)) return "";
  if (conDecimas) return segundosATiempoCrono(seg);
  const t = segEnteros(seg), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
}
function difBol(seg) {
  const t = Math.max(0, segEnteros(seg)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
  return h > 0 ? `+${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `+${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
}

// Puntos de un corredor en UNA etapa: Top 10 de llegada + metas volantes
function puntosEtapaBoletin(etapa) {
  const pts = {};
  const pos = calcularPosicionesEtapa(etapa);
  Object.keys(pos).forEach((cid) => { const v = estado.puntuacion.top10[pos[cid]]; if (v) pts[cid] = (pts[cid] || 0) + v; });
  (etapa.metas || []).forEach((m) => {
    const aplica = catsDeItem(m), porCat = m.ganadoresPorCat || {};
    Object.keys(porCat).forEach((cat) => {
      if (!aplica.includes(cat)) return;
      Object.keys(porCat[cat]).forEach((p) => {
        const cid = porCat[cat][p], v = estado.puntuacion.metasVolantes[p];
        if (cid && v) pts[cid] = (pts[cid] || 0) + v;
      });
    });
  });
  // Sanción con pérdida de % de puntos (la decide el comisario por corredor)
  Object.keys(pts).forEach((cid) => {
    const r = (etapa.resultados || {})[cid], pct = r ? parseFloat(r.sancPts) : NaN;
    if (!isNaN(pct) && pct > 0) pts[cid] = Math.round(pts[cid] * (100 - Math.min(pct, 100))) / 100;
  });
  return pts;
}

function tablaHTML(cols, filas) {
  if (!filas.length) return `<p class="muted">Sin datos.</p>`;
  return `<table class="bol-tabla"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
    filas.map((f) => `<tr>${f.map((v) => `<td>${v == null ? "" : v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function listaGanadoresBol(item, tabla, cats) {
  const porCat = item.ganadoresPorCat || {};
  const aplica = catsDeItem(item);
  const bloques = aplica.filter((cat) => porCat[cat] && Object.keys(porCat[cat]).some((p) => porCat[cat][p])).map((cat) => {
    const filas = Object.keys(porCat[cat]).map(Number).sort((a, b) => a - b).filter((p) => porCat[cat][p]).map((p) => {
      const c = corredorPorId(porCat[cat][p]);
      return c ? [p, escapeHtml(c.dorsal), escapeHtml(c.nombre), escapeHtml(c.equipo), (tabla[p] || 0) + " pts"] : null;
    }).filter(Boolean);
    return (aplica.length > 1 ? `<p class="bol-subcat">${escapeHtml(cat)}</p>` : "") + tablaHTML(["Pos.", "Dorsal", "Nombre", "Equipo", "Puntos"], filas);
  });
  return bloques.length ? bloques.join("") : `<p class="muted">Sin resultados registrados.</p>`;
}


const SECCIONES_BOLETIN = [
  ["portada", "Portada"], ["general", "General individual"], ["equipos", "Equipos (etapa y general)"],
  ["pasos", "Pasos de montaña y metas volantes"], ["puntos", "Clasificación por puntos"],
  ["gmontana", "General de la montaña"], ["gmetas", "General de metas volantes"], ["jurado", "Jurado de comisarios"],
  ["caravana", "Orden de caravana (etapa siguiente)"], ["siguiente", "Hoja de la etapa siguiente"],
  ["altimetria", "Altimetría (etapa siguiente)"], ["suéteres", "Portadores de suéteres"], ["firmas", "Firmas"], ["dorsal", "General ordenada por dorsal"]
];
const SUETERES = [
  ["amarillo", "Clasificación general individual", "SUÉTER AMARILLO"],
  ["naranja", "Clasificación por puntos", "SUÉTER NARANJA"],
  ["rosado", "Clasificación general de la montaña", "SUÉTER ROSADO"],
  ["verde", "Clasificación general de metas volantes", "SUÉTER VERDE"],
  ["blanco", "Clasificación general mejor Sub23", "SUÉTER BLANCO"],
  ["azul", "Ganadora de etapa", "SUÉTER AZUL"]
];
const DIAS_ES = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];
const MESES_ES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
function fechaLarga(iso, conDia) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return `${conDia ? DIAS_ES[d.getDay()] + " " : ""}${+m[3]} DE ${MESES_ES[+m[2] - 1]} ${conDia ? "" : "DE "}${m[1]}`.replace(/\s+/g, " ");
}
function secBol(k) { return estado.boletin.sec[k] !== false; }
function nombreCorto(c) { return c ? escapeHtml(c.nombre) : ""; }

// Portadores de suéteres: cada corredora lleva un solo suéter; si la líder ya lleva uno de mayor
// jerarquía, el suéter pasa a la siguiente de su clasificación.
function calcularSueteres(listas) {
  const usados = new Set(), out = {};
  SUETERES.forEach(([k]) => {
    const l = listas[k] || [];
    const lider = l[0] || null;
    const portador = l.find((c) => !usados.has(c.id)) || null;
    if (portador) usados.add(portador.id);
    out[k] = { lider, portador };
  });
  return out;
}

function filaGeneralPuntos(lista, campo) {
  return lista.map((f, i) => [i + 1, escapeHtml(f.corredor.dorsal), escapeHtml(f.corredor.nombre), escapeHtml(f.corredor.categoria), escapeHtml(f.corredor.equipo), f.total]);
}

function construirBoletinHTML(etapaId) {
  const idx = estado.etapas.findIndex((e) => e.id === etapaId);
  if (idx < 0) return `<p class="muted">Primero creá una etapa en “Datos de competencia”.</p>`;
  const e = estado.etapas[idx], hasta = estado.etapas.slice(0, idx + 1);
  const ev = estado.evento, cri = e.tipo === "cri";
  const cats = estado.boletin.cats || [];
  const logo = (src, lado) => `<div class="bol-logo bol-logo-${lado}">${src ? `<img src="${src}" alt="Logo" />` : `<span class="no-print">Logo</span>`}</div>`;

  // ----- Clasificación de la etapa
  const pos = calcularPosicionesEtapa(e);
  const corrOrden = estado.corredores.filter((c) => pos[c.id]).sort((a, b) => pos[a.id] - pos[b.id]);
  const clave = (c) => { const s = tiempoASegundos(e.resultados[c.id].tiempo); return cri ? s : segEnteros(s); };
  const filasEtapa = (lista) => {
    const vistos = new Set(); let primero = null;
    return lista.map((c, i) => {
      const k = clave(c), igual = vistos.has(k); vistos.add(k);
      if (primero == null) primero = k;
      return [i + 1, escapeHtml(c.dorsal), escapeHtml(c.uciid), escapeHtml(c.nombre), escapeHtml(c.categoria), escapeHtml(c.nac), escapeHtml(c.equipo),
        igual ? "mt." : tiempoBol(tiempoASegundos(e.resultados[c.id].tiempo), cri), (i === 0 || igual) ? "" : difBol(k - primero)];
    });
  };
  const colsEtapa = ["Pos.", "Dorsal", "Código UCI", "Nombre", "Categ.", "Nac.", "Equipo", "Tiempo", "Dif."];

  // ----- Datos de la etapa
  const km = parseFloat(String(e.km || "").replace(",", "."));
  const ganadorSeg = corrOrden.length ? tiempoASegundos(e.resultados[corrOrden[0].id].tiempo) : null;
  const vel = (km > 0 && ganadorSeg > 0) ? (km / (ganadorSeg / 3600)).toFixed(2) : "";
  const est = (x) => estado.corredores.filter((c) => (e.resultados[c.id] || {}).estado === x).map((c) => c.dorsal);
  const dns = est("DNS"), dnf = est("DNF"), dsq = est("DSQ");
  const salieron = estado.corredores.length - dns.length;
  const ordinal = ORDINALES_ETAPA[e.numero] ? `${ORDINALES_ETAPA[e.numero]} ETAPA` : `ETAPA ${e.numero}`;

  const pg = {};
  const cierra = (k) => { pg[k] = (pg[k] || "") + html; html = ""; };
  const kmTxt = e.km ? ` ${escapeHtml(e.km)} KM` : "";
  let html = secBol("portada") ? `
    <div class="bol-portada">
      <div class="bol-encabezado">${logo(ev.logoIzq, "izq")}<div class="bol-titulo">${ev.nombre ? `<div class="bol-evento">${escapeHtml(ev.nombre)}</div>` : ""}${ev.organiza ? `<div class="bol-org">${escapeHtml(ev.organiza)}</div>` : ""}</div>${logo(ev.logoDer, "der")}</div>
      <h1>CLASIFICACIÓN ${ordinal}</h1>
      <h2>${escapeHtml((e.recorrido || "").toUpperCase())}${kmTxt}</h2>
      <p>${fechaLarga(e.fecha, false)}</p>
    </div>` : "";
  cierra("portada");
  html += `
    <div class="bol-encabezado">
      ${logo(ev.logoIzq, "izq")}
      <div class="bol-titulo">
        ${ev.nombre ? `<div class="bol-evento">${escapeHtml(ev.nombre)}</div>` : ""}
        ${ev.organiza ? `<div class="bol-org">${escapeHtml(ev.organiza)}</div>` : ""}
        <h2>CLASIFICACIÓN ${ordinal}${e.recorrido ? " " + escapeHtml(e.recorrido) : ""}</h2>
      </div>
      ${logo(ev.logoDer, "der")}
    </div>
    <div class="bol-datos">
      ${e.fecha ? `<div>Fecha / Date: ${fmtFechaBol(e.fecha)}</div>` : ""}
      ${ev.clase ? `<div>Clase de la prueba: ${escapeHtml(ev.clase)}</div>` : ""}
      ${e.km ? `<div>Distancia / Distance: ${escapeHtml(e.km)} Km</div>` : ""}
      ${vel ? `<div>Velocidad promedio / Average speed: ${vel} km/h</div>` : ""}
    </div>
    <h3 class="bol-seccion">Clasificación de la etapa</h3>
    ${tablaHTML(colsEtapa, filasEtapa(corrOrden))}
    <div class="bol-resumen">
      <div>Corredores clasificados: ${corrOrden.length}</div>
      <div>Corredores que tomaron la partida: ${salieron}</div>
      ${dns.length ? `<div>DNS: dorsal(es) ${dns.map(escapeHtml).join(", ")}</div>` : ""}
      ${dnf.length ? `<div>DNF: dorsal(es) ${dnf.map(escapeHtml).join(", ")}</div>` : ""}
      ${dsq.length ? `<div>DSQ: dorsal(es) ${dsq.map(escapeHtml).join(", ")}</div>` : ""}
    </div>`;
  cierra("etapa");

  // ----- General individual (si hay más de una etapa)
  const gen = calcularGeneral(hasta).filter((f) => f.posicion);
  const filasGen = (lista) => {
    const vistos = new Set(); let lider = null;
    return lista.map((f, i) => {
      const k = f.totalSeg, igual = vistos.has(k); vistos.add(k);
      if (lider == null) lider = k;
      const c = f.corredor;
      return [i + 1, escapeHtml(c.dorsal), escapeHtml(c.uciid), escapeHtml(c.nombre), escapeHtml(c.categoria), escapeHtml(c.nac), escapeHtml(c.equipo),
        igual ? "mt." : tiempoBol(k, false), (i === 0 || igual) ? "" : difBol(k - lider)];
    });
  };
  if (hasta.length > 1 && secBol("general")) {
    html += `<h3 class="bol-seccion">Clasificación general individual</h3>${tablaHTML(colsEtapa, filasGen(gen))}`;
  }
  cierra("gen");

  // ----- Por categoría (las que se marcaron)
  cats.forEach((cat) => {
    const deCat = corrOrden.filter((c) => c.categoria === cat);
    html += `<h3 class="bol-seccion">Clasificación de la etapa · ${escapeHtml(cat)}</h3>${tablaHTML(colsEtapa, filasEtapa(deCat))}`;
    cierra("subE");
    if (hasta.length > 1) {
      html += `<h3 class="bol-seccion">Clasificación general · ${escapeHtml(cat)}</h3>${tablaHTML(colsEtapa, filasGen(gen.filter((f) => f.corredor.categoria === cat)))}`;
      cierra("subG");
    }
  });

  // ----- Equipos
  const eqE = secBol("equipos") ? calcularEquiposEtapa(e) : null;
  const filasEq = (lista) => lista.map((f, i) => [i + 1, escapeHtml(f.equipo), tiempoBol(f.seg, false),
    i === 0 || segEnteros(f.seg) === segEnteros(lista[i - 1].seg) ? (i === 0 ? "" : "mt.") : difBol(f.seg - lista[0].seg)]);
  if (eqE) html += `<h3 class="bol-seccion">Clasificación por equipos de la etapa</h3>${tablaHTML(["Pos.", "Equipo", "Tiempo", "Dif."], filasEq(eqE))}`;
  cierra("eqE");
  if (eqE && hasta.length > 1) {
    html += `<h3 class="bol-seccion">Clasificación general por equipos</h3>${tablaHTML(["Pos.", "Equipo", "Tiempo", "Dif."], filasEq(calcularEquiposGeneral(hasta)))}`;
  }
  cierra("eqG");

  // ----- Pasos de montaña y metas volantes (varían por etapa)
  if (secBol("pasos") && (e.montana || []).length) {
    html += `<h3 class="bol-seccion">Pasos de montaña</h3>`;
    e.montana.forEach((pm) => {
      html += `<p class="bol-paso">Paso de montaña ${escapeHtml(pm.categoria)}°: ${escapeHtml(pm.nombre)}</p>` +
        listaGanadoresBol(pm, estado.puntuacion.montana[pm.categoria] || {});
    });
  }
  if (secBol("pasos") && (e.metas || []).length) {
    html += `<h3 class="bol-seccion">Pasos de las metas volantes</h3>`;
    e.metas.forEach((m) => {
      html += `<p class="bol-paso">Meta volante: ${escapeHtml(m.nombre)}</p>` + listaGanadoresBol(m, estado.puntuacion.metasVolantes);
    });
  }
  cierra("pasos");

  // ----- Puntos (Top 10 de la etapa + metas volantes)
  const ptsEt = puntosEtapaBoletin(e), ptsGen = {};
  hasta.forEach((x) => { const p = puntosEtapaBoletin(x); Object.keys(p).forEach((cid) => { ptsGen[cid] = (ptsGen[cid] || 0) + p[cid]; }); });
  const posGen = posicionesGeneralTiempos(hasta);
  const conPts = Object.keys(ptsGen).map(corredorPorId).filter(Boolean).sort((a, b) =>
    (ptsGen[b.id] - ptsGen[a.id]) || ((ptsEt[b.id] || 0) - (ptsEt[a.id] || 0)) || ((posGen[a.id] || 9999) - (posGen[b.id] || 9999)));
  const colsPts = ["Pos.", "Dorsal", "Nombre", "Categ.", "Equipo"];
  if (conPts.length && secBol("puntos")) {
    if (hasta.length === 1) {
      html += `<h3 class="bol-seccion">Clasificación por puntos de la etapa y general</h3>` +
        tablaHTML(colsPts.concat(["Pts. etapa", "Pts. general"]),
          conPts.map((c, i) => [i + 1, escapeHtml(c.dorsal), escapeHtml(c.nombre), escapeHtml(c.categoria), escapeHtml(c.equipo), ptsEt[c.id] || 0, ptsGen[c.id]]));
      cierra("ptsE");
    } else {
      const deEtapa = conPts.filter((c) => ptsEt[c.id]).sort((a, b) => (ptsEt[b.id] - ptsEt[a.id]) || ((posGen[a.id] || 9999) - (posGen[b.id] || 9999)));
      if (deEtapa.length) html += `<h3 class="bol-seccion">Clasificación por puntos de la etapa</h3>` +
        tablaHTML(colsPts.concat(["Puntos"]), deEtapa.map((c, i) => [i + 1, escapeHtml(c.dorsal), escapeHtml(c.nombre), escapeHtml(c.categoria), escapeHtml(c.equipo), ptsEt[c.id]]));
      cierra("ptsE");
      html += `<h3 class="bol-seccion">Clasificación general por puntos</h3>` +
        tablaHTML(colsPts.concat(["Puntos"]), conPts.map((c, i) => [i + 1, escapeHtml(c.dorsal), escapeHtml(c.nombre), escapeHtml(c.categoria), escapeHtml(c.equipo), ptsGen[c.id]]));
      cierra("ptsG");
    }
  }

  // ----- Generales acumuladas de montaña y metas volantes
  const gPM = calcularGeneralPM(hasta), gMV = calcularGeneralMV(hasta);
  if (secBol("gmontana") && gPM.length) {
    html += `<h3 class="bol-seccion">Clasificación general de la montaña</h3>${tablaHTML(["Pos.", "Dorsal", "Nombre", "Categ.", "Equipo", "Puntos"], filaGeneralPuntos(gPM))}`;
  }
  if (secBol("gmetas") && gMV.length) {
    html += `<h3 class="bol-seccion">Clasificación general de metas volantes</h3>${tablaHTML(["Pos.", "Dorsal", "Nombre", "Categ.", "Equipo", "Puntos"], filaGeneralPuntos(gMV))}`;
  }
  cierra("gcl");

  // ----- Jurado de comisarios y observaciones
  const juradoTxt = ((estado.boletin.juradoTxt || {})[etapaId] || "").trim();
  const notas = (estado.boletin.notas || "").trim();
  const sancAuto = Object.keys(e.resultados || {}).map((cid) => {
    const r = e.resultados[cid], c = corredorPorId(cid); if (!c) return null;
    const t = tiempoASegundos(r.sancion) || 0, p = parseFloat(r.sancPts) || 0;
    if (!t && !p) return null;
    return `Dorsal ${escapeHtml(c.dorsal)} ${escapeHtml(c.nombre)}: ${[t ? "+" + segundosATiempo(t) + " de tiempo" : "", p ? "pierde " + p + " % de los puntos" : ""].filter(Boolean).join(" y ")}`;
  }).filter(Boolean);
  if (secBol("jurado") && (juradoTxt || notas || sancAuto.length)) {
    html += `<h3 class="bol-seccion">Boletín del Jurado de Comisarios</h3>`;
    if (sancAuto.length) html += `<p class="bol-notas">${sancAuto.join("<br>")}</p>`;
    if (juradoTxt) html += `<p class="bol-notas">${escapeHtml(juradoTxt).replace(/\n/g, "<br>")}</p>`;
    if (notas) html += `<p class="bol-notas">${escapeHtml(notas).replace(/\n/g, "<br>")}</p>`;
  }
  cierra("jur");

  // ----- Etapa siguiente: caravana, hoja, altimetría
  const sig = estado.etapas[idx + 1];
  if (sig) {
    const ordSig = ORDINALES_ETAPA[sig.numero] ? `${ORDINALES_ETAPA[sig.numero]} ETAPA` : `ETAPA ${sig.numero}`;
    if (secBol("caravana")) {
      // Orden: 1) el que escribió el comisario, 2) mejor corredora de cada equipo en la general individual, 3) rifa
      const manual = ((estado.boletin.caravanaTxt || {})[etapaId] || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const posGen = posicionesGeneralTiempos(hasta), mejor = {};
      estado.corredores.forEach((c) => { const p = posGen[c.id]; if (p && c.equipo && (!mejor[c.equipo] || p < mejor[c.equipo])) mejor[c.equipo] = p; });
      const porGeneral = Object.keys(mejor).sort((x, y) => mejor[x] - mejor[y]);
      const usaRifa = !manual.length && !porGeneral.length && (estado.caravana || []).length;
      const orden = manual.length ? manual : usaRifa ? estado.caravana.map((o) => o.equipo) : porGeneral;
      const nota = manual.length ? "Orden definido por el comisario." : usaRifa ? "Según la rifa de la pestaña Equipos." : "Según la mejor corredora de cada equipo en la general individual (se puede cambiar en Boletín → Orden de caravana).";
      if (orden.length) html += `<h3 class="bol-seccion">Orden de caravana para la ${ordSig.toLowerCase()}</h3><p class="muted no-print">${nota}</p>` +
        tablaHTML(["Orden", "Equipo"], orden.map((q, i) => [i + 1, escapeHtml(q)]));
    }
    cierra("cara");
    if (secBol("siguiente")) {
      const dato = (t, v) => (v ? `<tr><th>${t}</th><td>${escapeHtml(v)}</td></tr>` : "");
      const lista = (arr) => (arr || []).map((x, i) => `${i + 1}. ${escapeHtml(x.nombre)}`).join("<br>");
      html += `<div class="bol-siguiente"><h3 class="bol-seccion">${ordSig} · ${fechaLarga(sig.fecha, true)}</h3>
        <p class="bol-paso">${escapeHtml((sig.recorrido || "").toUpperCase())}${sig.km ? " KM " + escapeHtml(sig.km) : ""}</p>
        <table class="bol-hoja">
          ${dato("Hora de salida / Time to start", sig.salida)}${dato("Sitio de salida / Place to start", sig.sitioSalida)}
          ${dato("Inicio de firmas / Signature", sig.firmaIni)}${dato("Fin de firmas / Finish signature", sig.firmaFin)}
          ${dato("Kilómetro 0", sig.km0)}
          <tr><th>Metas volantes / Sprints</th><td>${(sig.metas || []).length ? lista(sig.metas) : "No hay"}</td></tr>
          <tr><th>Premios de montaña / Mountain</th><td>${(sig.montana || []).length ? (sig.montana || []).map((x, i) => `${i + 1}. ${escapeHtml(x.nombre)} (${escapeHtml(x.categoria)}ª cat.)`).join("<br>") : "No hay"}</td></tr>
          ${dato("Lugar de llegada / Place to finish", sig.lugarLlegada)}${dato("Abastecimiento / Feeding", sig.abastecimiento)}${dato("Límite de clasificación / Time limit", sig.limite || (estado.evento.limitePct ? estado.evento.limitePct + " %" : ""))}
        </table></div>`;
    }
    cierra("hoja");
    if (secBol("altimetria") && sig.altimetria) {
      html += `<h3 class="bol-seccion">Altimetría ${ordSig.toLowerCase()}</h3><div class="bol-altimetria"><img src="${sig.altimetria}" alt="Altimetría" /></div>`;
    }
    cierra("alt");
  }

  // ----- Portadores de suéteres
  if (secBol("suéteres")) {
    const catJ = estado.boletin.catJoven || (cats.find((c) => /sub\s*-?\s*23/i.test(c)) || categoriasCorredores().find((c) => /sub\s*-?\s*23/i.test(c)) || "");
    const listas = {
      amarillo: gen.map((f) => f.corredor),
      naranja: conPts,
      rosado: gPM.map((f) => f.corredor),
      verde: gMV.map((f) => f.corredor),
      blanco: gen.filter((f) => f.corredor.categoria === catJ).map((f) => f.corredor),
      azul: corrOrden
    };
    const sut = calcularSueteres(listas), pat = estado.boletin.patroc || {};
    html += `<h3 class="bol-seccion">Portadores de suéteres de líder</h3>` +
      tablaHTML(["Clasificación", "Patrocinador titular", "Suéter", "Líder", "Portador próxima etapa"],
        SUETERES.map(([k, nom, sue]) => {
          const x = sut[k], t = (c) => c ? `${escapeHtml(c.nombre)}<br><span class="muted">${escapeHtml(c.equipo)}</span>` : "—";
          return [escapeHtml(nom), escapeHtml(pat[k] || ""), `<span class="bol-sueter bol-s-${k}"></span> ${sue}`, t(x.lider), t(x.portador)];
        }).concat([[ "Clasificación general por equipos", escapeHtml(pat.equipos || ""), "DORSALES AMARILLOS", (calcularEquiposGeneral(hasta)[0] || {}).equipo ? escapeHtml(calcularEquiposGeneral(hasta)[0].equipo) : "—", "" ]]));
  }

  cierra("sue");

  // ----- Firmas
  if (secBol("firmas")) {
    const f = estado.boletin.firmas || {};
    html += `<div class="bol-firmas">${[["admin", "DIRECTOR ADMINISTRATIVO"], ["deportivo", "DIRECTOR DEPORTIVO"], ["crono", "CRONOMETRAJE Y RESULTADOS"]].map(([k, r]) =>
      `<div><div class="bol-linea">${escapeHtml(f[k] || "")}</div><div>${r}</div></div>`).join("")}</div>`;
    if (ev.comisario) html += `<p class="bol-firma">Comisario: ${escapeHtml(ev.comisario)}</p>`;
  }
  cierra("fir");

  // ----- General ordenada por dorsal
  if (secBol("dorsal") && gen.length) {
    const lider = gen[0].totalSeg;
    const ord = gen.slice().sort((a, b) => (parseFloat(a.corredor.dorsal) || 1e9) - (parseFloat(b.corredor.dorsal) || 1e9));
    html += `<div><h3 class="bol-seccion">Clasificación general ordenada por dorsal · después de la ${ordinal.toLowerCase()}</h3>
      <table class="bol-tabla bol-dorsal"><thead><tr><th>Dor</th><th>Cls</th><th>Apellido, Nombre</th><th>Cat</th><th>Equipo</th><th>Tiempo</th></tr></thead><tbody>${
      ord.map((f) => `<tr><td>${escapeHtml(f.corredor.dorsal)}</td><td>${gen.indexOf(f) + 1}</td><td>${escapeHtml(f.corredor.nombre)}</td><td>${escapeHtml(f.corredor.categoria || "")}</td><td>${escapeHtml(f.corredor.equipo)}</td><td>${f.totalSeg === lider ? "" : difBol(f.totalSeg - lider).replace("+", "") + " m"}</td></tr>`).join("")}</tbody></table></div>`;
  }
  cierra("dor");

  // Orden y páginas como en el boletín oficial: cada grupo empieza en página nueva
  const SALTO = '<div class="bol-salto"></div>';
  const g = (...k) => k.map((x) => pg[x] || "").join("");
  const grupos = [
    g("etapa"),
    g("subE", "eqE"),
    g("pasos", "ptsE"),
    g("gen"),
    g("subG", "eqG"),
    g("ptsG", "gcl", "cara"),
    g("jur", "hoja"),
    g("alt", "sue", "fir"),
    g("dor")
  ].filter((x) => x.trim());
  return (pg.portada || "") + grupos.join(SALTO);
}

function renderBoletin() {
  const doc = $("#boletin-doc");
  if (!doc) return;
  const b = estado.boletin;
  const sel = $("#bol-etapa");
  sel.innerHTML = estado.etapas.map((e) => `<option value="${e.id}">${escapeHtml(e.nombre)}${e.fecha ? " · " + e.fecha : ""}</option>`).join("");
  if (!estado.etapas.find((e) => e.id === b.etapaId)) b.etapaId = estado.etapas.length ? estado.etapas[0].id : null;
  if (b.etapaId) sel.value = b.etapaId;
  if (document.activeElement !== $("#bol-clase")) $("#bol-clase").value = estado.evento.clase || "";
  if (document.activeElement !== $("#bol-notas")) $("#bol-notas").value = b.notas || "";
  const cats = categoriasCorredores();
  $("#bol-cats").innerHTML = cats.length
    ? cats.map((c) => `<label class="chk"><input type="checkbox" data-bol-cat="${escapeHtml(c)}" ${b.cats.includes(c) ? "checked" : ""}/> ${escapeHtml(c)}</label>`).join(" ")
    : `<span class="muted">Sin categorías.</span>`;
  $$("#bol-cats [data-bol-cat]").forEach((el) => el.addEventListener("change", () => {
    b.cats = $$("#bol-cats [data-bol-cat]").filter((x) => x.checked).map((x) => x.dataset.bolCat);
    guardar(); renderBoletin();
  }));
  // secciones
  $("#bol-secciones").innerHTML = SECCIONES_BOLETIN.map(([k, t]) => `<label><input type="checkbox" data-bol-sec="${k}" ${secBol(k) ? "checked" : ""}/> ${t}</label>`).join("");
  $$("#bol-secciones [data-bol-sec]").forEach((el) => el.addEventListener("change", () => { b.sec[el.dataset.bolSec] = el.checked; guardar(); renderBoletin(); }));
  // suéteres: patrocinadores, categoría joven, firmas
  const setv = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v || ""; };
  SUETERES.forEach(([k]) => setv("#bol-pat-" + k, b.patroc[k]));
  setv("#bol-pat-equipos", b.patroc.equipos);
  ["admin", "deportivo", "crono"].forEach((k) => setv("#bol-firma-" + k, b.firmas[k]));
  $("#bol-catjoven").innerHTML = `<option value="">(automática: Sub23)</option>` + cats.map((c) => `<option value="${escapeHtml(c)}" ${b.catJoven === c ? "selected" : ""}>${escapeHtml(c)}</option>`).join("");
  setv("#bol-jurado", (b.juradoTxt || {})[b.etapaId] || "");
  setv("#bol-caravana", (b.caravanaTxt || {})[b.etapaId] || "");
  $("#bol-logo-izq-estado").textContent = estado.evento.logoIzq ? "✓ cargado" : "sin logo";
  $("#bol-logo-der-estado").textContent = estado.evento.logoDer ? "✓ cargado" : "sin logo";
  doc.innerHTML = construirBoletinHTML(b.etapaId);
}

// Reduce una imagen (por ancho o alto máximo) para no llenar el almacenamiento del navegador
function cargarImagen(file, maxLado, tipo, cb) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxLado / (tipo === "image/png" ? img.height : img.width)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d");
      if (tipo !== "image/png") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      cb(c.toDataURL(tipo, 0.8));
    };
    img.onerror = () => alert("No se pudo leer la imagen.");
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
function cargarLogo(file, campo) {
  cargarImagen(file, 160, "image/png", (url) => { estado.evento[campo] = url; guardar(); renderBoletin(); });
}

function imprimirBoletin() {
  mostrarSoloTab("boletin");
  $("#print-header").innerHTML = ""; // el boletín trae su propio encabezado
  window.print();
}

function initBoletin() {
  $("#bol-etapa").addEventListener("change", (e) => { estado.boletin.etapaId = e.target.value; guardar(); renderBoletin(); });
  $("#bol-clase").addEventListener("input", (e) => { estado.evento.clase = e.target.value; guardar(); renderBoletin(); });
  $("#bol-notas").addEventListener("input", (e) => { estado.boletin.notas = e.target.value; guardar(); renderBoletin(); });
  $("#bol-logo-izq").addEventListener("change", (e) => { cargarLogo(e.target.files[0], "logoIzq"); e.target.value = ""; });
  $("#bol-logo-der").addEventListener("change", (e) => { cargarLogo(e.target.files[0], "logoDer"); e.target.value = ""; });
  $("#bol-logo-izq-quitar").addEventListener("click", () => { delete estado.evento.logoIzq; guardar(); renderBoletin(); });
  $("#bol-logo-der-quitar").addEventListener("click", () => { delete estado.evento.logoDer; guardar(); renderBoletin(); });
  $("#btn-imprimir-boletin").addEventListener("click", imprimirBoletin);
  [...SUETERES.map(([k]) => k), "equipos"].forEach((k) => $("#bol-pat-" + k).addEventListener("change", (e) => { estado.boletin.patroc[k] = e.target.value.trim(); guardar(); renderBoletin(); }));
  ["admin", "deportivo", "crono"].forEach((k) => $("#bol-firma-" + k).addEventListener("change", (e) => { estado.boletin.firmas[k] = e.target.value.trim(); guardar(); renderBoletin(); }));
  $("#bol-catjoven").addEventListener("change", (e) => { estado.boletin.catJoven = e.target.value; guardar(); renderBoletin(); });
  $("#bol-caravana").addEventListener("change", (ev) => { estado.boletin.caravanaTxt[estado.boletin.etapaId] = ev.target.value; guardar(); renderBoletin(); });
  $("#bol-jurado").addEventListener("change", (ev) => { estado.boletin.juradoTxt[estado.boletin.etapaId] = ev.target.value; guardar(); renderBoletin(); });
}

document.addEventListener("DOMContentLoaded", init);
