
// public/js/officeParcelleTable.js

export function createOfficeParcelleTable(parcelles) {

  const dtParcelles = parcelles.map((p) => ({
    name: p.name,
    category: p.category || '',
    icon: p.icon || null,
    createdAtFormatted: p.createdAtFormatted,
    createdAtISO: p.createdAtISO,
    userEmail: p.userEmail || "❓utente sconosciuto",
    userId: p.userId || null,
    _id: p._id,
    coordinates: p.coordinates || p.geometry?.coordinates || []
  }));

  console.log("💠 dtParcelles per DataTables:", dtParcelles);

  const table = $("#main-table").DataTable({
    data: dtParcelles,

    columns: [
      { data: 'name', title: 'Name' },
      { data: 'category', title: 'Category' },
      { data: 'createdAtFormatted', title: 'Date' },
      { data: 'createdAtISO', visible: false },
      {
        data: null,
        title: 'Action',
        orderable: false,
 render: function (data, type, row) {
  return `
    <form method="post"
          action="/delete-parcelle/${encodeURIComponent(row._id)}"
          onclick="event.stopPropagation()"
          onsubmit="return confirm('Supprimer cette parcelle ?')">
      <button type="submit" class="btn btn-xs btn-error"
              aria-label="Supprimer la parcelle">
        <i class="fas fa-trash" aria-hidden="true"></i>
      </button>
    </form>`;
}
      }
    ],

    rowCallback: function(row, data) {
      $(row).attr('data-id', data._id);
    },

    order: [[1, 'asc']],

    rowGroup: {
      dataSrc: "userId",
      startRender: function(rows, group) {
        const email = rows.data().pluck("userEmail")[0];

        return $('<tr/>')
          .addClass('group-row')
          .append(`
            <td colspan="5" class="bg-base-300 font-bold">
              <i class="fas fa-user"></i> ${email}
            </td>
          `);
      }
    },

    autoWidth: false,
    scrollX: false,
    responsive: true
  });

  return { table, dtParcelles };
}

export function initOfficeParcelleFilters(table, dtParcelles, updateMap, updateInsightPanel) {

  // Popola il filtro categorie
  const uniqueCategories = [
    ...new Set(dtParcelles.map(p => p.category).filter(Boolean))
  ];

  uniqueCategories.forEach(cat => {
    $("#filter-category").append(`<option value="${cat}">${cat}</option>`);
  });

  // Filtro data
  $("#filter-date").on("change", function () {
    const val = this.value;
    table.column(3).search(val || "").draw();
    console.log("🔍 Filtro data attivo:", val);
  });

  // Filtro categoria
  $("#filter-category").on("change", function () {
    const val = this.value;

    table.column(1)
      .search(val ? "^" + val + "$" : "", true, false)
      .draw();

    console.log("🔍 Filtro categoria attivo:", val);

    const filteredData = table.rows({ filter: "applied" }).data().toArray();

    updateInsightPanel(filteredData);
    updateMap(filteredData);
  });

  // Numero di righe visualizzate
  $("#page-length").on("change", function () {
    table.page.len($(this).val()).draw();
  });

  table.on("length.dt", function (e, settings, len) {
    $("#page-length").val(len);
  });
}

export function initOfficeParcelleTableMapInteractions(table, map, parcelLayers) {
  let lastHighlighted = null;
  let clickHighlightTimeout = null;

  // Hover sulla riga → evidenzia la parcella
  $('#main-table').on('mouseenter', 'tbody tr', function () {
    if (clickHighlightTimeout) return;

    const data = table.row(this).data();
    if (!data) return;

    const layer = parcelLayers[data._id];
    if (!layer) return;

    if (lastHighlighted && lastHighlighted !== layer) {
      lastHighlighted.setStyle({ weight: 2, fillOpacity: 0.2 });
    }

    layer.setStyle({ weight: 4, fillOpacity: 0.6 });
    lastHighlighted = layer;
  });

  // Uscita dalla riga → ripristina la parcella
  $('#main-table').on('mouseleave', 'tbody tr', function () {
    if (clickHighlightTimeout) return;

    const data = table.row(this).data();
    if (!data) return;

    const layer = parcelLayers[data._id];
    if (!layer) return;

    layer.setStyle({ weight: 2, fillOpacity: 0.2 });
    lastHighlighted = null;
  });

  // Clic sulla riga → zoom + evidenziazione per 4 secondi
  $('#main-table').on('click', 'tbody tr', function () {
    const data = table.row(this).data();
    if (!data) return;

    const layer = parcelLayers[data._id];
    if (!layer) return;

    if (layer.getBounds) {
      map.fitBounds(layer.getBounds(), { padding: [30, 30] });
    }

    if (clickHighlightTimeout) {
      clearTimeout(clickHighlightTimeout);
    }

    const originalStyle = {
      weight: layer.options.style?.weight || 2,
      fillOpacity: layer.options.style?.fillOpacity || 0.2
    };

    layer.setStyle({ weight: 4, fillOpacity: 0.6 });

    clickHighlightTimeout = setTimeout(() => {
      layer.setStyle(originalStyle);
      clickHighlightTimeout = null;
    }, 4000);

    console.log("DATI RIGA:", data);
  });
}