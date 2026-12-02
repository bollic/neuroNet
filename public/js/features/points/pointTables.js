
 // public/js/features/points/pointTables.js

export function highlightTableRow(pointId) {

  console.log("🟢 highlightTableRow CHIAMATA:", pointId);

  // Rimuove l'evidenziazione precedente
  $('#main-table-mobile tbody tr, #main-table-desktop tbody tr')
    .removeClass('highlight-row');

  // Cerca il punto nelle due tabelle
  const row = $(
    `#main-table-mobile tbody tr[data-point-id='${pointId}'],
     #main-table-desktop tbody tr[data-point-id='${pointId}']`
  );

  console.log("ROW TROVATA:", row.length, row);

  if (row.length > 0) {
    row.addClass('highlight-row');

    const container = $('.dataTables_scrollBody');

    if (container.length) {
      container.animate({
        scrollTop: row.position().top + container.scrollTop() - 100
      }, 300);
    }
  }
}

export function initPointTables() {

  const tableOptions = {
    paging: false,
    ordering: false,
    scrollX: false,
    autoWidth: false,
    responsive: false,
    columnDefs: [{ targets: 0, orderable: false }],
    language: {
      url: 'https://cdn.datatables.net/plug-ins/1.11.5/i18n/fr-FR.json'
    }
  };

  $('#main-table-mobile').DataTable(tableOptions);
  $('#main-table-desktop').DataTable(tableOptions);

  $('#main-table-mobile tbody, #main-table-desktop tbody')
    .on('submit', '.delete-point-form', function (e) {
      const btn = this.querySelector('button');

      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳';
      }
    });
}


export function initPointTableControls() {

  $('#page-length').on('change', function() {
    const len = $(this).val();

    $('#main-table-mobile').DataTable().page.len(len).draw();
    $('#main-table-desktop').DataTable().page.len(len).draw();
  });

  $('#main-table-mobile').on('length.dt', function(e, settings, len) {
    $('#page-length').val(len);
  });

  $('#main-table-desktop').on('length.dt', function(e, settings, len) {
    $('#page-length').val(len);
  });

  console.log("DataTables inizializzato:", {
    mobile: $('#main-table-mobile').DataTable(),
    desktop: $('#main-table-desktop').DataTable()
  });

  console.log("Elementi tabella mobile:",
    $('#main-table-mobile').DataTable().rows().count()
  );

  console.log("Elementi tabella desktop:",
    $('#main-table-desktop').DataTable().rows().count()
  );

}
