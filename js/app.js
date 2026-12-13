import { CONFIG } from "./config.js";
import {
  isConfigured,
  fetchSettings,
  updateSettings,
  fetchVehicles,
  uploadVehiclePhotos,
  createVehicle,
  updateVehicle,
  approveVehicle,
  toggleSoldStatus,
  deleteVehicle,
} from "./supabase.js";
import {
  renderPendingList,
  renderVehicleGrid,
  renderDetailModal,
  openModal,
  closeModal,
  showToast,
} from "./ui.js";

const state = {
  vehicles: [],
  pendingVehicles: [],
  settings: null,
  role: sessionStorage.getItem("srh_role") || "viewer", // "viewer" | "admin" | "super_admin"
  existingPhotos: [], // photos kept when editing
  newFiles: [], // newly selected File objects
};

// Update header buttons based on current role & pending count
function updateAuthUI() {
  const isAdmin = state.role === "admin" || state.role === "super_admin";
  const isSuper = state.role === "super_admin";

  document.getElementById("btn-sell-vehicle").classList.toggle("hidden", isAdmin);
  document.getElementById("btn-add-vehicle").classList.toggle("hidden", !isAdmin);
  document.getElementById("btn-settings").classList.toggle("hidden", !isSuper);
  document.getElementById("btn-logout").classList.toggle("hidden", !isAdmin);
  document.getElementById("btn-admin-login").classList.toggle("hidden", isAdmin);

  const pendingBtn = document.getElementById("btn-pending-approvals");
  pendingBtn.textContent = `Pending (${state.pendingVehicles.length})`;
  pendingBtn.classList.toggle("hidden", !isAdmin || state.pendingVehicles.length === 0);

  if (!isAdmin) {
    document.getElementById("pending-section").classList.add("hidden");
  }

  const banner = document.getElementById("status-banner");
  if (isSuper) {
    banner.textContent = "Logged in as Super Admin (Full Access + Settings)";
    banner.classList.remove("hidden");
  } else if (isAdmin) {
    banner.textContent = "Logged in as Admin (Can Add, Edit, Approve, and Mark Sold)";
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
}

// Apply search, type, and sold filters
function applyFilters() {
  const query = document.getElementById("search-input").value.trim().toLowerCase();
  const type = document.getElementById("type-filter").value;
  const status = document.getElementById("status-filter").value;

  const filtered = state.vehicles.filter((v) => {
    const matchesQuery =
      !query ||
      v.model.toLowerCase().includes(query) ||
      String(v.yom).includes(query) ||
      (v.location || "").toLowerCase().includes(query);
    const matchesType = type === "ALL" || v.type === type;
    const matchesStatus =
      status === "ALL" ||
      (status === "AVAILABLE" && !v.is_sold) ||
      (status === "SOLD" && v.is_sold);

    return matchesQuery && matchesType && matchesStatus;
  });

  renderVehicleGrid(filtered, state.settings, (vehicle) => handleOpenDetail(vehicle));
}

async function handleApprove(v) {
  try {
    await approveVehicle(v.id);
    closeModal("detail-modal");
    showToast("Vehicle approved & published!");
    await loadAppData();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleDelete(v) {
  const msg =
    v.status === "pending"
      ? `Reject and delete "${v.model}"?`
      : `Delete "${v.model}" and its photos permanently?`;
  if (!confirm(msg)) return;
  try {
    await deleteVehicle(v.id, v.photos);
    closeModal("detail-modal");
    showToast("Vehicle deleted");
    await loadAppData();
  } catch (err) {
    showToast(err.message, true);
  }
}

function handleOpenDetail(vehicle) {
  renderDetailModal(vehicle, state.settings, state.role, {
    onApprove: handleApprove,
    onEdit: (v) => {
      closeModal("detail-modal");
      openVehicleForm(v);
    },
    onToggleSold: async (v) => {
      try {
        await toggleSoldStatus(v.id, !v.is_sold);
        closeModal("detail-modal");
        showToast(v.is_sold ? "Marked as Available" : "Marked as Sold");
        await loadAppData();
      } catch (err) {
        showToast(err.message, true);
      }
    },
    onDelete: handleDelete,
  });
}

// Render photo previews inside Add/Edit/Sell modal
function renderFormPhotoPreviews() {
  const container = document.getElementById("vf-photo-preview");
  container.innerHTML = "";

  state.existingPhotos.forEach((url, idx) => {
    const div = document.createElement("div");
    div.className = "preview-item";
    div.innerHTML = `
      <img src="${url}" alt="Existing photo" />
      <button type="button" class="preview-remove" title="Remove">&times;</button>
    `;
    div.querySelector(".preview-remove").addEventListener("click", () => {
      state.existingPhotos.splice(idx, 1);
      renderFormPhotoPreviews();
    });
    container.appendChild(div);
  });

  state.newFiles.forEach((file, idx) => {
    const div = document.createElement("div");
    div.className = "preview-item";
    const objUrl = URL.createObjectURL(file);
    div.innerHTML = `
      <img src="${objUrl}" alt="New photo" />
      <button type="button" class="preview-remove" title="Remove">&times;</button>
    `;
    div.querySelector(".preview-remove").addEventListener("click", () => {
      state.newFiles.splice(idx, 1);
      renderFormPhotoPreviews();
    });
    container.appendChild(div);
  });
}

function openVehicleForm(vehicle = null) {
  const isAdmin = state.role === "admin" || state.role === "super_admin";
  document.getElementById("vehicle-form").reset();
  document.getElementById("vf-id").value = vehicle ? vehicle.id : "";

  // Down Payment field is visible to Admins only
  document.getElementById("vf-down-payment-field").classList.toggle("hidden", !isAdmin);

  const titleEl = document.getElementById("vehicle-form-title");
  const noteEl = document.getElementById("vehicle-form-note");

  if (vehicle) {
    titleEl.textContent = "Edit Vehicle";
    noteEl.classList.add("hidden");
  } else if (isAdmin) {
    titleEl.textContent = "Add New Vehicle";
    noteEl.classList.add("hidden");
  } else {
    titleEl.textContent = "Sell Your Vehicle";
    noteEl.textContent = "Your listing will be published after Admin approval.";
    noteEl.classList.remove("hidden");
  }

  if (vehicle) {
    document.getElementById("vf-model").value = vehicle.model || "";
    document.getElementById("vf-type").value = vehicle.type || "Bike";
    document.getElementById("vf-yom").value = vehicle.yom || "";
    document.getElementById("vf-price").value = vehicle.price || "";
    document.getElementById("vf-down-payment").value = vehicle.down_payment || "";
    document.getElementById("vf-mileage").value = vehicle.mileage || "";
    document.getElementById("vf-condition").value = vehicle.condition || "";
    document.getElementById("vf-location").value = vehicle.location || "";
    document.getElementById("vf-contact").value = vehicle.contact_number || "";
    document.getElementById("vf-description").value = vehicle.description || "";
    state.existingPhotos = Array.isArray(vehicle.photos) ? [...vehicle.photos] : [];
  } else {
    state.existingPhotos = [];
  }
  state.newFiles = [];
  renderFormPhotoPreviews();
  openModal("vehicle-form-modal");
}

async function loadAppData() {
  const loading = document.getElementById("loading-state");
  loading.classList.remove("hidden");

  if (!isConfigured) {
    loading.textContent = "Setup needed: Add your Supabase URL & Anon Key in js/config.js";
    return;
  }

  try {
    const isAdmin = state.role === "admin" || state.role === "super_admin";
    state.settings = await fetchSettings();
    const hours = state.settings?.auto_delete_sold_hours ?? 24;
    const allFetched = await fetchVehicles(hours, isAdmin);

    state.pendingVehicles = allFetched.filter((v) => v.status === "pending");
    state.vehicles = allFetched.filter((v) => v.status !== "pending");

    loading.classList.add("hidden");
    updateAuthUI();
    renderPendingList(state.pendingVehicles, {
      onView: handleOpenDetail,
      onApprove: handleApprove,
      onReject: handleDelete,
    });
    applyFilters();

    // Open specific vehicle if ?id=... is in URL (from WhatsApp share)
    const targetId = new URLSearchParams(window.location.search).get("id");
    if (targetId) {
      const found = state.vehicles.find((v) => v.id === targetId);
      if (found) handleOpenDetail(found);
    }
  } catch (err) {
    loading.textContent = `Failed to load data: ${err.message}`;
  }
}

function bindEvents() {
  // Close modals on backdrop or close button click
  document.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => closeModal(el.dataset.close));
  });

  // Search & filters
  document.getElementById("search-input").addEventListener("input", applyFilters);
  document.getElementById("type-filter").addEventListener("change", applyFilters);
  document.getElementById("status-filter").addEventListener("change", applyFilters);

  // Pending Approvals panel toggle
  document.getElementById("btn-pending-approvals").addEventListener("click", () => {
    document.getElementById("pending-section").classList.toggle("hidden");
  });
  document.getElementById("btn-close-pending").addEventListener("click", () => {
    document.getElementById("pending-section").classList.add("hidden");
  });

  // Auth buttons
  document.getElementById("btn-admin-login").addEventListener("click", () => {
    document.getElementById("login-form").reset();
    openModal("login-modal");
  });

  document.getElementById("btn-logout").addEventListener("click", async () => {
    state.role = "viewer";
    sessionStorage.removeItem("srh_role");
    updateAuthUI();
    showToast("Logged out");
    await loadAppData();
  });

  // Login submit
  document.getElementById("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = document.getElementById("login-password").value;

    try {
      if (!state.settings) state.settings = await fetchSettings();
      if (pass === state.settings.super_admin_password) {
        state.role = "super_admin";
      } else if (pass === state.settings.admin_password) {
        state.role = "admin";
      } else {
        showToast("Incorrect password", true);
        return;
      }
      sessionStorage.setItem("srh_role", state.role);
      closeModal("login-modal");
      showToast(state.role === "super_admin" ? "Welcome, Super Admin!" : "Welcome, Admin!");
      await loadAppData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Sell (Viewer) & Add (Admin) buttons
  document.getElementById("btn-sell-vehicle").addEventListener("click", () => openVehicleForm());
  document.getElementById("btn-add-vehicle").addEventListener("click", () => openVehicleForm());

  // Photo file input (max 4 total)
  document.getElementById("vf-photos").addEventListener("change", (e) => {
    const selected = Array.from(e.target.files || []);
    const remainingSlots = CONFIG.MAX_PHOTOS - state.existingPhotos.length - state.newFiles.length;

    if (selected.length > remainingSlots) {
      showToast(`Maximum ${CONFIG.MAX_PHOTOS} photos allowed per vehicle.`, true);
    }
    state.newFiles.push(...selected.slice(0, Math.max(0, remainingSlots)));
    e.target.value = "";
    renderFormPhotoPreviews();
  });

  // Add / Edit / Sell vehicle submit
  document.getElementById("vehicle-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("vf-submit-btn");
    btn.disabled = true;
    btn.textContent = "Saving...";

    try {
      const isAdmin = state.role === "admin" || state.role === "super_admin";
      const id = document.getElementById("vf-id").value;
      const uploadedUrls = state.newFiles.length
        ? await uploadVehiclePhotos(state.newFiles)
        : [];

      const downPaymentVal = isAdmin ? document.getElementById("vf-down-payment").value : "";

      const payload = {
        model: document.getElementById("vf-model").value.trim(),
        type: document.getElementById("vf-type").value,
        yom: Number(document.getElementById("vf-yom").value),
        price: Number(document.getElementById("vf-price").value),
        down_payment: downPaymentVal ? Number(downPaymentVal) : null,
        mileage: document.getElementById("vf-mileage").value.trim(),
        condition: document.getElementById("vf-condition").value.trim(),
        location: document.getElementById("vf-location").value.trim(),
        contact_number: document.getElementById("vf-contact").value.trim(),
        description: document.getElementById("vf-description").value.trim(),
        photos: [...state.existingPhotos, ...uploadedUrls].slice(0, CONFIG.MAX_PHOTOS),
      };

      if (id) {
        await updateVehicle(id, payload);
        showToast("Vehicle updated!");
      } else {
        payload.status = isAdmin ? "approved" : "pending";
        await createVehicle(payload);
        showToast(
          isAdmin
            ? "Vehicle added!"
            : "Submitted! Your vehicle will appear after Admin approval."
        );
      }

      closeModal("vehicle-form-modal");
      await loadAppData();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Save Vehicle";
    }
  });

  // Super Admin Settings
  document.getElementById("btn-settings").addEventListener("click", () => {
    if (!state.settings) return;
    document.getElementById("set-admin-pass").value = state.settings.admin_password || "";
    document.getElementById("set-super-pass").value = state.settings.super_admin_password || "";
    document.getElementById("set-whatsapp").value = state.settings.default_whatsapp || "";
    document.getElementById("set-sold-hours").value = state.settings.auto_delete_sold_hours ?? 24;
    openModal("settings-modal");
  });

  document.getElementById("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      state.settings = await updateSettings({
        admin_password: document.getElementById("set-admin-pass").value.trim(),
        super_admin_password: document.getElementById("set-super-pass").value.trim(),
        default_whatsapp: document.getElementById("set-whatsapp").value.trim(),
        auto_delete_sold_hours: Number(document.getElementById("set-sold-hours").value),
      });
      closeModal("settings-modal");
      showToast("Settings saved!");
      await loadAppData();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

// Start App
bindEvents();
updateAuthUI();
loadAppData();
