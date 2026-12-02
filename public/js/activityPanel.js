

// public/js/activityPanel.js

       document.addEventListener("DOMContentLoaded", () => {
                const btn = document.getElementById("activity-btn");
                const panel = document.getElementById("activity-panel");
                const close = document.getElementById("close-activity");
                const list = document.getElementById("activity-list");

                if (!btn || !panel || !close || !list) return;

                function pointDate(point) {
                  const value = point.createdAtISO || point.createdAt;
                  const timestamp = value ? new Date(value).getTime() : NaN;
                  return Number.isFinite(timestamp) ? timestamp : null;
                }

                btn.addEventListener("click", () => {
                  panel.classList.toggle("hidden");
                  if (panel.classList.contains("hidden")) return;

                  list.replaceChildren();

                  const latest = (window.points || [])
                    .filter(p => pointDate(p) !== null)
                    .sort((a, b) => pointDate(b) - pointDate(a))
                    .slice(0, 5);

                  if (!latest.length) {
                    const li = document.createElement("li");
                    li.textContent = "Aucune observation datée disponible";
                    list.appendChild(li);
                    return;
                  }

                  latest.forEach(point => {
                    const li = document.createElement("li");
                    li.className = "border-b pb-2 text-sm";

                    const name = document.createElement("div");
                    name.className = "font-semibold";
                    name.textContent =
                      `${point.category || "📍"} — ${point.name || "Observation"}`;

                    const date = document.createElement("div");
                    date.className = "text-xs text-gray-500";
                    date.textContent =
                      new Date(pointDate(point)).toLocaleString("fr-FR");

                    li.append(name, date);
                    list.appendChild(li);
                  });
                });

                close.addEventListener("click", () => {
                  panel.classList.add("hidden");
                });
              });