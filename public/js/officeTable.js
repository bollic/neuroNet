// public/js/officeTable.js
export function createOfficeTable(points, getIconEmoji) {

  const dtPoints = points.map((p) => {
    const rowContent = `
      <div class="flex flex-col">
        <div class="flex items-center gap-2 justify-between">
          <div class="flex items-center gap-2">
            <span>${getIconEmoji(p)}</span>
            <span>${p.name || 'Sans nom'}</span>
          </div>

          <button
            class="delete-btn text-red-500 text-xs ml-2"
            data-id="${p._id}">
            🗑
          </button>
        </div>

        <div class="text-[10px] text-gray-500 ml-6">
          ${p.createdAtFormatted || ''}
        </div>
      </div>
    `;

    return {
      signalement: rowContent,
      createdAtISO: p.createdAtISO,
      pseudonyme: p.pseudonyme,
      category: p.category,
      userId: p.userId || null,
      _id: p._id
    };
  });

  return dtPoints;
}

export function initOfficeDataTable(dtPoints) {
  return $("#main-table").DataTable({
    data: dtPoints,
    columns: [
      { data: 'signalement', title: 'Signalement' },
      { data: 'createdAtISO', visible: false },
      { data: 'pseudonyme', visible: false },
      { data: 'category', visible: false }
    ],
    rowCallback: function(row, data) {
      $(row).attr('data-id', data._id);
    },
    rowGroup: {
      dataSrc: "pseudonyme",
      startRender: function(rows, group) {
        const shortName = group.split("@")[0];
        return `${shortName} (${rows.count()})`;
      }
    },
    order: [[1, "desc"]]
  });
}

export function initOfficeTableHover(markerMap) {
  $('#main-table').on('mouseenter', 'tbody tr', function () {
    const id = $(this).data('id');
    const marker = markerMap[id];

    if (marker && marker._icon) {
      const el = marker._icon.querySelector('.marker');
      if (el) el.style.transform = 'scale(1.5)';
    }
  });

  $('#main-table').on('mouseleave', 'tbody tr', function () {
    const id = $(this).data('id');
    const marker = markerMap[id];

    if (marker && marker._icon) {
      const el = marker._icon.querySelector('.marker');
      if (el) el.style.transform = 'scale(1)';
    }
  });
}

export function initOfficeTableFilters(points, table, updateMap) {

  // Filtro combinato categoria + data
  $.fn.dataTable.ext.search.push(function(settings, data) {
    if (settings.nTable.id !== "main-table") return true;

    const filterCategory = $('#filter-category').val();
    const filterDate = $('#filter-date').val();

    const createdAtISO = data[1];
    const category = data[3];

    const categoryMatch =
      !filterCategory || category === filterCategory;

    const dateMatch =
      !filterDate ||
      (createdAtISO && createdAtISO.startsWith(filterDate));

    return categoryMatch && dateMatch;
  });

  // Popola le categorie effettivamente utilizzate
  const usedCategories = [
    ...new Set(points.map(p => p.category).filter(c => c))
  ];

  const filterSelect = $("#filter-category");
  filterSelect.empty();
  filterSelect.append(
    `<option value="">Toutes les catégories</option>`
  );

  usedCategories.forEach(catName => {
    filterSelect.append(
      `<option value="${catName}">${catName}</option>`
    );
  });

  // Ricerca globale
  $('#main-table_filter input').on('input', function() {
    table.draw();
  });

  // Filtri categoria e data
  $("#filter-category, #filter-date").on("change", function() {

    table.search('');

    const filterCategory = $("#filter-category").val();
    const filterDate = $("#filter-date").val();

    table.draw();
    updateMap(filterCategory, filterDate);
  });
}