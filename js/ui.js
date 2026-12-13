import { CONFIG } from "./config.js";

const PLACEHOLDER_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" fill="#e2e8f0"><rect width="400" height="300"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="18">No Photo</text></svg>`
  );

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatPrice(price) {
  const num = Number(price) || 0;
  return CONFIG.CURRENCY_PREFIX + num.toLocaleString("en-LK");
}

export function showToast(message, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = isError ? "toast error" : "toast";
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

export function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

export function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

// Build WhatsApp share link with vehicle details + direct URL (?id=...)
function buildWhatsAppShareUrl(vehicle) {
  const shareUrl = new URL(window.location.href);
  shareUrl.searchParams.set("id", vehicle.id);

  const lines = [
    `*Smart Ride Hub*`,
    `Vehicle: ${vehicle.model} (${vehicle.type})`,
    `YOM: ${vehicle.yom}`,
    `Price: ${formatPrice(vehicle.price)}`,
    vehicle.down_payment ? `Down Payment: ${formatPrice(vehicle.down_payment)}` : "",
    vehicle.location ? `Location: ${vehicle.location}` : "",
    ``,
    `View photos & details:`,
    shareUrl.toString(),
  ].filter(Boolean);

  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

// Render pending approval items for Admins
export function renderPendingList(pendingVehicles, handlers) {
  const list = document.getElementById("pending-list");
  list.innerHTML = "";

  if (!pendingVehicles.length) {
    list.innerHTML = `<p class="card-meta">No pending vehicles waiting for approval.</p>`;
    return;
  }

  pendingVehicles.forEach((v) => {
    const photos = Array.isArray(v.photos) && v.photos.length ? v.photos : [PLACEHOLDER_IMG];
    const item = document.createElement("div");
    item.className = "pending-item";
    item.innerHTML = `
      <div class="pending-item-top">
        <img src="${escapeHtml(photos[0])}" alt="${escapeHtml(v.model)}" />
        <div>
          <strong>${escapeHtml(v.model)}</strong>
          <div class="card-meta">${escapeHtml(v.type)} • YOM ${escapeHtml(v.yom)}</div>
          <div class="card-meta">${formatPrice(v.price)}</div>
        </div>
      </div>
      <div class="pending-item-actions">
        <button class="btn btn-whatsapp btn-sm btn-approve" type="button">Approve</button>
        <button class="btn btn-danger btn-sm btn-reject" type="button">Reject</button>
      </div>
    `;
    item.querySelector(".pending-item-top").addEventListener("click", () => handlers.onView(v));
    item.querySelector(".btn-approve").addEventListener("click", () => handlers.onApprove(v));
    item.querySelector(".btn-reject").addEventListener("click", () => handlers.onReject(v));
    list.appendChild(item);
  });
}

// Render the main vehicle card grid with Price, Down Payment, Share/Call buttons & Ad Banner
export function renderVehicleGrid(vehicles, settings, onCardClick) {
  const grid = document.getElementById("vehicle-grid");
  const empty = document.getElementById("empty-state");

  grid.innerHTML = "";
  if (!vehicles.length) {
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  vehicles.forEach((v, idx) => {
    const photos = Array.isArray(v.photos) && v.photos.length ? v.photos : [PLACEHOLDER_IMG];
    const contact = v.contact_number || settings?.default_whatsapp || "";
    const waShareUrl = buildWhatsAppShareUrl(v);

    const wrapper = document.createElement("div");
    wrapper.className = "vehicle-item";

    const card = document.createElement("article");
    card.className = `vehicle-card ${v.is_sold ? "is-sold" : ""}`;
    card.innerHTML = `
      <div class="card-media">
        <img src="${escapeHtml(photos[0])}" alt="${escapeHtml(v.model)}" loading="lazy" />
        <span class="badge-type">${escapeHtml(v.type)}</span>
        ${v.is_sold ? '<span class="badge-sold">SOLD</span>' : ""}
        ${photos.length > 1 ? `<span class="photo-count">${photos.length} Photos</span>` : ""}
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(v.model)}</h3>
        <p class="card-meta">YOM: ${escapeHtml(v.yom)}${v.location ? ` • ${escapeHtml(v.location)}` : ""}</p>
        <div class="card-footer">
          <div class="card-price-wrap">
            <div class="card-price">${formatPrice(v.price)}</div>
            ${
              v.down_payment
                ? `<div class="card-down-payment">මූලික ගෙවීම: ${formatPrice(v.down_payment)}</div>`
                : ""
            }
          </div>
          <div class="card-actions">
            <a
              class="btn-card-action btn-card-wa"
              href="${waShareUrl}"
              target="_blank"
              rel="noopener"
              title="Share on WhatsApp"
            >Share</a>
            ${
              contact
                ? `<a
                    class="btn-card-action btn-card-call"
                    href="tel:${escapeHtml(contact)}"
                    title="Call ${escapeHtml(contact)}"
                  >Call</a>`
                : ""
            }
          </div>
        </div>
      </div>
    `;

    // Prevent card modal from opening when clicking Share or Call buttons
    card.querySelectorAll(".btn-card-action").forEach((btn) => {
      btn.addEventListener("click", (e) => e.stopPropagation());
    });

    card.addEventListener("click", () => onCardClick(v));
    wrapper.appendChild(card);

    // Thin ad banner slot between every listing (auto-hides until assets/ad-banner.png exists)
    if (idx < vehicles.length - 1) {
      const banner = document.createElement("div");
      banner.className = "ad-banner-slot";
      banner.innerHTML = `<img src="assets/ad-banner.png" alt="Advertisement" loading="lazy" onerror="this.parentElement.style.display='none'" />`;
      wrapper.appendChild(banner);
    }

    grid.appendChild(wrapper);
  });
}

// Render Vehicle Detail Modal with 4-photo slider
export function renderDetailModal(vehicle, settings, role, handlers) {
  const container = document.getElementById("detail-content");
  const photos = Array.isArray(vehicle.photos) && vehicle.photos.length ? vehicle.photos : [PLACEHOLDER_IMG];
  let currentIdx = 0;

  const contact = vehicle.contact_number || settings?.default_whatsapp || "";
  const waShareUrl = buildWhatsAppShareUrl(vehicle);
  const isAdmin = role === "admin" || role === "super_admin";
  const isPending = vehicle.status === "pending";

  container.innerHTML = `
    <div class="slider-wrap">
      <div class="slider-main">
        <img id="slider-active-img" src="${escapeHtml(photos[0])}" alt="${escapeHtml(vehicle.model)}" />
        ${
          photos.length > 1
            ? `<button class="slider-nav slider-prev" id="slider-prev" type="button" aria-label="Previous">&#8249;</button>
               <button class="slider-nav slider-next" id="slider-next" type="button" aria-label="Next">&#8250;</button>`
            : ""
        }
      </div>
      ${
        photos.length > 1
          ? `<div class="slider-thumbs">
              ${photos
                .map(
                  (url, i) => `
                <button class="slider-thumb ${i === 0 ? "active" : ""}" data-idx="${i}" type="button">
                  <img src="${escapeHtml(url)}" alt="Photo ${i + 1}" />
                </button>`
                )
                .join("")}
            </div>`
          : ""
      }
    </div>

    <div class="detail-header">
      <div>
        <h2 class="modal-title">${escapeHtml(vehicle.model)}</h2>
        <span class="card-meta">${escapeHtml(vehicle.type)} • YOM ${escapeHtml(vehicle.yom)}</span>
      </div>
      <div class="detail-price">
        ${vehicle.is_sold ? '<span style="color:#dc2626">SOLD • </span>' : ""}${formatPrice(vehicle.price)}
      </div>
    </div>

    <div class="detail-specs">
      <div class="spec-item"><span>Down Payment (මූලික ගෙවීම)</span><strong>${vehicle.down_payment ? formatPrice(vehicle.down_payment) : "N/A"}</strong></div>
      <div class="spec-item"><span>YOM</span><strong>${escapeHtml(vehicle.yom)}</strong></div>
      <div class="spec-item"><span>Mileage</span><strong>${escapeHtml(vehicle.mileage || "N/A")}</strong></div>
      <div class="spec-item"><span>Condition</span><strong>${escapeHtml(vehicle.condition || "N/A")}</strong></div>
      <div class="spec-item"><span>Location</span><strong>${escapeHtml(vehicle.location || "N/A")}</strong></div>
    </div>

    ${vehicle.description ? `<p class="detail-desc">${escapeHtml(vehicle.description)}</p>` : ""}

    <div class="detail-actions">
      <a class="btn btn-whatsapp" href="${waShareUrl}" target="_blank" rel="noopener">
        Share on WhatsApp
      </a>
      ${
        contact
          ? `<a class="btn btn-primary" href="tel:${escapeHtml(contact)}">Call ${escapeHtml(contact)}</a>`
          : ""
      }
      <button class="btn btn-outline" id="btn-copy-link" type="button">Copy Link</button>
    </div>

    ${
      isAdmin
        ? `<div class="admin-bar">
            ${
              isPending
                ? `<button class="btn btn-whatsapp btn-sm" id="btn-approve-vehicle" type="button">Approve & Publish</button>`
                : ""
            }
            <button class="btn btn-secondary btn-sm" id="btn-edit-vehicle" type="button">Edit Details</button>
            ${
              !isPending
                ? `<button class="btn btn-outline btn-sm" id="btn-toggle-sold" type="button">
                    ${vehicle.is_sold ? "Mark as Available" : "Mark as Sold"}
                  </button>`
                : ""
            }
            <button class="btn btn-danger btn-sm" id="btn-delete-vehicle" type="button">
              ${isPending ? "Reject & Delete" : "Delete"}
            </button>
          </div>`
        : ""
    }
  `;

  // Photo slider switching logic
  const activeImg = container.querySelector("#slider-active-img");
  const thumbBtns = container.querySelectorAll(".slider-thumb");

  function setSlide(idx) {
    currentIdx = (idx + photos.length) % photos.length;
    activeImg.src = photos[currentIdx];
    thumbBtns.forEach((b, i) => b.classList.toggle("active", i === currentIdx));
  }

  container.querySelector("#slider-prev")?.addEventListener("click", () => setSlide(currentIdx - 1));
  container.querySelector("#slider-next")?.addEventListener("click", () => setSlide(currentIdx + 1));
  thumbBtns.forEach((btn) =>
    btn.addEventListener("click", () => setSlide(Number(btn.dataset.idx)))
  );

  // Copy direct link
  container.querySelector("#btn-copy-link").addEventListener("click", async () => {
    const link = new URL(window.location.href);
    link.searchParams.set("id", vehicle.id);
    await navigator.clipboard.writeText(link.toString());
    showToast("Vehicle link copied!");
  });

  // Admin actions
  if (isAdmin) {
    container.querySelector("#btn-approve-vehicle")?.addEventListener("click", () => handlers.onApprove(vehicle));
    container.querySelector("#btn-edit-vehicle").addEventListener("click", () => handlers.onEdit(vehicle));
    container.querySelector("#btn-toggle-sold")?.addEventListener("click", () => handlers.onToggleSold(vehicle));
    container.querySelector("#btn-delete-vehicle").addEventListener("click", () => handlers.onDelete(vehicle));
  }

  openModal("detail-modal");
}
