// public/js/pointUtils.js

export let map = null;
export let points = [];
export let currentUserId = null;
export let pointsLayer = null;
export let layerGroup = null;
export let drawnItems = null;
export let markersMap = {};
export let userUsedGeolocation = false;
export let highlightTableRow = () => {};
export let showGroupPoints = false;

import { getIconEmoji } from "./mapCommon.js";
export function resetMarkersMap() {
  markersMap = {}; // reset pulito
}
export function getMarker(id) {
  return markersMap[id];
}
export function setUpdateMapDeps(deps) {
    map = deps.map || map;
    points = deps.points || points;
    currentUserId = deps.currentUserId || currentUserId;
    pointsLayer = deps.pointsLayer || pointsLayer;
    layerGroup = deps.layerGroup || layerGroup;
    drawnItems = deps.drawnItems || drawnItems;
    showGroupPoints = deps.showGroupPoints ?? showGroupPoints;
    userUsedGeolocation = deps.userUsedGeolocation ?? userUsedGeolocation;
    highlightTableRow = deps.highlightTableRow || highlightTableRow;
}

// ------------------------------------
// HTML dei campi dinamici Observation
// ------------------------------------
function buildObservationFieldsHtml(point) {

    // Solo per i gruppi Observation
    if (window.GROUP_TYPE !== "observation") {
        return "";
    }

    // Verifica che il punto abbia degli attributi
    if (
        !point.attributes ||
        typeof point.attributes !== "object"
    ) {
        return "";
    }

    return Object.entries(point.attributes)
        .filter(([key, value]) =>
            value !== undefined &&
            value !== null &&
            value !== ""
        )
        .map(([key, value]) => {
const field = (window.OBSERVATION_FIELDS || [])
    .find(field => field.name === key);

const displayLabel = field ? field.label : key;

const escapeHtml = value => {
    const div = document.createElement("div");
    div.textContent = String(value);
    return div.innerHTML;
};
            // Trasforma i booleani in Oui / Non
            const displayValue =
                typeof value === "boolean"
                    ? (value ? "Oui" : "Non")
                    : value;

            return `
                 <div class="point-popup-observation-field">
                    <strong>${escapeHtml(displayLabel)} :</strong>
${escapeHtml(displayValue)}
                </div>
            `;
        })
        .join("");
}
// ------------------------------------
// HTML dello stato Mobile-service
// ------------------------------------
function buildMobileServiceStatusHtml(point) {

    if (window.GROUP_TYPE !== "mobile-service") {
        return "";
    }

    const isDelivery = point.serviceType === "livrer";

    const isCompleted = isDelivery
        ? point.status === "livre"
        : point.status === "collecte";

    const statusText = isDelivery
        ? (isCompleted ? "✓ Livré" : "🔵 À livrer")
        : (isCompleted ? "✓ Collecté" : "🟠 À collecter");

        const statusClass = isCompleted
            ? "point-popup-status--completed"
            : (isDelivery
                ? "point-popup-status--delivery"
                : "point-popup-status--collection");

    return `
        <div class="point-popup-status">
            <strong>Statut :</strong>
            <span class="point-popup-status-value ${statusClass}">
                ${statusText}
            </span>
         </div>
    `;
}
// ------------------------------------
// HTML della popup di un punto
// ------------------------------------
function buildPointPopupHtml(
    point,
    userPseudonyme,
    collectionStatusHtml,
    observationFieldsHtml,
    isField,
    isMyPoint
) {

    return `
        <div class="point-popup">

            <strong>📍 ${point.name || 'Senza nome'}</strong><br>

            ${userPseudonyme ? `
                👤 Déclarant : <strong>${userPseudonyme}</strong><br>
            ` : ''}

            ${collectionStatusHtml}

            ${observationFieldsHtml}

            ${
                point.description
                      ? `<div class="point-popup-description">
                        📝 ${point.description}
                       </div>`
                    : ''
            }

            ${
                point.image
                    ? `<br><img src="${point.image}" class="point-popup-image">`
                    : ''
            }

            <br><br>

            ${
                (isField && isMyPoint) ? `
                    <button onclick="window.editPoint('${point._id}')">
                        ✏️ Modifier
                    </button>

                    <button onclick="deletePointById('${point._id}')">
                        🗑️ Supprimer
                    </button>
                ` : ''
            }

        </div>
    `;
}
 // -------------------
// FUNZIONE AGGIORNA MAPPA
// -------------------
export function updateMap() {
    console.log("🔍 updateMap() chiamato — punti ricevuti: ", points);
    console.log("🔍 pointsLayer esiste?", !!pointsLayer, pointsLayer);
    console.log("🔥 updateMap chiamato");
    if (!map || !pointsLayer) return;
     // 👇 QUI
    const isField = window.APP_VIEW === "field";
    const isOpen = window.APP_VIEW === "open";

    // -------------------
    // 1️⃣ Pulisci layer esistenti
    // -------------------
    console.log("💣 CLEAR LAYERS");

    console.log("Popup aperta:", map._popup);

    pointsLayer.clearLayers();

    console.log("Popup dopo clear:", map._popup);

    console.log("Layers dopo clear:", pointsLayer.getLayers().length);

    drawnItems?.clearLayers();
    layerGroup?.clearLayers();
    resetMarkersMap();   // JS state pulito

    // -------------------
    // 2️⃣ Determina quali punti mostrare
    // -------------------
    // CONDIZIONE AVVOLGIMENTO
        const pointsToShow = points.filter(point => {
            if (!point.coordinates || point.coordinates.length !== 2) return false;

            const userId =
                typeof point.user === "object"
                    ? point.user?._id
                    : point.user;
        if (!userId)
                return false;

            if (
                isField &&
                !showGroupPoints &&
                String(userId) !== String(currentUserId)
            ) {
                return false;
            }

            return true;
        });

    console.log("🔄 Punti filtrati:", pointsToShow);
    
    // -------------------
    // 3️⃣ Crea i marker
    // -------------------
    const markers = pointsToShow.map(point => {
        const userId =
        typeof point.user === "object"
            ? point.user?._id
            : point.user;

    const userPseudonyme =
        typeof point.user === "object"
            ? point.user?.pseudonyme
            : null;

        const isMyPoint = String(userId) === String(currentUserId);
 
     
const collectionStatusHtml = buildMobileServiceStatusHtml(point);
       const iconEmoji = getIconEmoji(point);
        const markerClass = isMyPoint
            ? "point-marker-icon--mine"
            : "point-marker-icon--other";
   const observationFieldsHtml = buildObservationFieldsHtml(point);
        const popupHtml = buildPointPopupHtml(
            point,
            userPseudonyme,
            collectionStatusHtml,
            observationFieldsHtml,
            isField,
            isMyPoint
        );
const marker = L.marker([point.coordinates[1], point.coordinates[0]], {

    icon: new L.divIcon({
        html: `
            <div class="point-marker-wrapper">
                <div class="point-marker-icon ${markerClass}">
                    ${iconEmoji}
                </div>
            </div>
        `,
        className: '',
        iconSize: [30, 30],
        iconAnchor: [15, 15]
    }),

    className: ''

})
.bindPopup(popupHtml)
.addTo(pointsLayer);

marker.on('click', (e) => {
  console.log("MARKER CLICK:", point._id);
  e.originalEvent?.stopPropagation();
    highlightTableRow(point._id);
});
     
        markersMap[point._id] = marker;
        return marker;
      
        });
          console.log("Marker creati:", markers.length);
    // -------------------
    // 4️⃣ Centra la mappa sui marker (se non geolocalizzato)
    // -------------------
    if (!userUsedGeolocation && markers.length) {
        if (markers.length === 1) {
            map.setView(markers[0].getLatLng(), 14);
        } else {
            map.fitBounds(L.latLngBounds(markers.map(m => m.getLatLng())), { padding: [30, 30] });
        }
    }
}

export function updateTable() {

    console.log("🟢 updateTable chiamata");

    if (!currentUserId) {
        currentUserId = window.currentUserId;
    }

    console.log("TABLE", points?.length, currentUserId);

    if (!points) return;

    const dtMobile = $('#main-table-mobile').DataTable();
    const dtDesktop = $('#main-table-desktop').DataTable();

    dtMobile.clear();
    dtDesktop.clear();

    const showGroupPoints =
        !!document.getElementById("toggleGroupPoints")?.checked;

    console.log("TOGGLE =", showGroupPoints);

    const isOpen = window.APP_VIEW === "open";

    // Filtra i punti visibili
    const filteredPoints = points.filter(point => {

        if (isOpen) return true;

        const userId = point.user?._id ?? point.user;

        return (
            showGroupPoints ||
            String(userId) === String(currentUserId)
        );
    });

    // Raggruppa i punti per email del dichiarante
    console.log(
    "🔎 VERIFICA USER DEI PUNTI:",
    points.map(point => ({
        name: point.name,
        user: point.user,
        userType: typeof point.user,
        pseudonyme: point.user?.pseudonyme,
        email: point.user?.email,
        userId: point.user?._id ?? point.user
    }))
);
    const groupedPoints = new Map();

    filteredPoints.forEach(point => {

        const authorName =
            typeof point.user === "object" && point.user
                ? point.user.pseudonyme
                : null;

        const authorEmail = authorName  || "Déclarant inconnu";

        if (!groupedPoints.has(authorEmail)) {
            groupedPoints.set(authorEmail, []);
        }

        groupedPoints.get(authorEmail).push(point);
    });

    // Aggiunge intestazioni e punti alle due tabelle
    groupedPoints.forEach((authorPoints, authorEmail) => {

                // Intestazione del dichiarante
        const headerRow = `
            <div class="bg-base-200 font-bold text-xs px-2 py-2">
                👤 ${authorEmail} (${authorPoints.length})
            </div>
        `;

        const headerMobile = dtMobile.row.add([
            headerRow,
            ''
        ]).node();

        const headerDesktop = dtDesktop.row.add([
            headerRow,
            ''
        ]).node();

        $(headerMobile).addClass('declarant-header');
        $(headerDesktop).addClass('declarant-header');

        authorPoints.forEach(point => {

            const userId = point.user?._id ?? point.user;
            const isMine =
                String(userId) === String(currentUserId);

            const name = point.name || 'Senza nome';

            const dateText = point.createdAt
                ? new Date(point.createdAt).toLocaleDateString('fr-FR')
                : '';

            const rowContent = `
                <div class="flex flex-col">
                    <div class="flex items-center gap-2">
                        <span>${getIconEmoji(point)}</span>
                        <span>${name}</span>
                    </div>
                    <div class="text-[10px] text-gray-500 ml-6">
                        ${dateText}
                    </div>
                </div>
            `;

            const categoryContent = `
                <span class="text-sm">
                    ${point.category || '—'}
                </span>
            `;

            const newRowMobile = dtMobile.row.add([
                rowContent,
                categoryContent
            ]).node();

            const newRowDesktop = dtDesktop.row.add([
                rowContent,
                categoryContent
            ]).node();

            $(newRowMobile).attr('data-point-id', point._id);
            $(newRowDesktop).attr('data-point-id', point._id);
        });
    });

dtMobile.page.len(-1).draw();
dtDesktop.page.len(-1).draw();

    // Clic sulla riga: evidenzia il punto e apre la popup
    $('#main-table-mobile tbody tr, #main-table-desktop tbody tr')
        .each(function() {

            const pointId = $(this).attr('data-point-id');

            if (pointId) {
                $(this).off('click').on('click', function() {

                    highlightTableRow(pointId);

                    const marker = getMarker(pointId);

                    if (marker) {
                        marker.openPopup();

                        if (marker._icon) {
                            marker._icon.classList.add('marker-highlight');

                            setTimeout(() => {
                                if (marker._icon) {
                                    marker._icon.classList.remove(
                                        'marker-highlight'
                                    );
                                }
                            }, 1000);
                        }
                    }
                });
            }
        });
}
