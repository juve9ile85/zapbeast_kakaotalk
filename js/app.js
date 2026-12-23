import {
  db,
  auth,
  ref,
  onValue,
  set,
  serverTimestamp
} from "./firebase.js";

import { initAuth } from "./auth.js";

import {
  loadInstallationPhotos,
  clearPhotoCache,
  trimPhotoCache
} from "./photos.js";

import {
  uploadKakaoImages,
  shareInstallation
} from "./kakao.js";
import { createShareLink } from "./share.js";

console.log("[Firebase] Database:", db.app.name);
console.log("[Firebase] Auth:", auth.app.name);

let installations = [];
let unsubscribeInstallations = null;
let pendingDetailId =
  new URLSearchParams(window.location.search).get("id");
const $ = (id) => document.getElementById(id);

let selectedInstallation = null;
let toastTimer = null;
let selectedPhotoIds = [];
let preparedShare = null;
let photoRenderVersion = 0;
let shareHistory = {};
let unsubscribeShareHistory = null;
function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]
  );
}

function renderIcons() {
  window.lucide?.createIcons();
}

function getPhotoCount(item) {
  return item.stations.reduce(
    (sum, station) => sum + station.photoCount,
    0
  );
}

function getInstallationPhotos(item) {
  return item.stations.flatMap(station =>
    Object.values(station.photos || {})
      .filter(photo => photo.id)
      .map(photo => ({
        id: photo.id,
        url: photo.url,
        qrCode: station.qrCode,
        location: station.location
      }))
  );
}

function renderStats() {
  $("storeCount").textContent = new Set(
    installations.map(item =>
      `${item.storeName}|${item.address}`
    )
  ).size;

  $("stationCount").textContent =
    installations.reduce(
      (sum, item) => sum + item.stations.length,
      0
    );

  $("photoCount").textContent =
    installations.reduce(
      (sum, item) => sum + getPhotoCount(item),
      0
    );
}

function getFilteredData() {
  const keyword = $("searchInput")
    .value.trim().toLowerCase();

  const agent = $("agentFilter").value;
  const date = $("dateFilter").value;

  return installations.filter(item => {
    const searchText = [
      item.storeName,
      item.address,
      item.agent,
      ...item.stations.map(s => s.qrCode)
    ].join(" ").toLowerCase();

    return (
      searchText.includes(keyword) &&
      (!agent || item.agent === agent) &&
      (!date || item.date === date)
    );
  });
}

function renderTable() {
  const data = getFilteredData();

  $("resultCount").textContent =
    `총 ${data.length}건`;

  $("emptyState").hidden = data.length !== 0;

  $("installationTable").innerHTML = data.map(item => `
        <tr
    data-id="${escapeHtml(item.id)}"
    class="${isShared(item.id)
    ? "row-shared"
    : "row-unshared"}"
>
            <td>${escapeHtml(item.date.replaceAll("-", "."))}</td>

            <td class="store-name">
                ${escapeHtml(item.storeName)}
            </td>

            <td>${escapeHtml(item.agent)}</td>

            <td class="address-cell"
                title="${escapeHtml(item.address)}">
                ${escapeHtml(item.address)}
            </td>

            <td>${item.stations.length}대</td>

            <td>
                <span class="photo-count">
                    <i data-lucide="image"></i>
                    ${getPhotoCount(item)}장
                </span>
            </td>

            <td>
                <button
    class="share-small ${isShared(item.id)
    ? "share-completed"
    : ""}"
    data-share="${escapeHtml(item.id)}"
>
    <i data-lucide="${isShared(item.id)
    ? "check-circle"
    : "message-circle"}"></i>

    ${isShared(item.id) ? "완료" : "공유"}
</button>
            </td>
        </tr>
    `).join("");

  renderIcons();
}

function openDetail(id) {
  const item = installations.find(
    installation => installation.id === id
  );

  if (!item) return;

  selectedInstallation = item;

  $("drawerBody").innerHTML = `
        <h3 class="detail-store">
            ${escapeHtml(item.storeName)}
        </h3>

        <p class="detail-address">
            ${escapeHtml(item.address)}
        </p>

        <div class="detail-info">
            <div class="detail-row">
                <span>설치일</span>
                <strong>${escapeHtml(item.date)}</strong>
            </div>

            <div class="detail-row">
                <span>담당자</span>
                <strong>${escapeHtml(item.agent)}</strong>
            </div>

            <div class="detail-row">
                <span>설치 대수</span>
                <strong>${item.stations.length}대</strong>
            </div>

            <div class="detail-row">
                <span>설치 사진</span>
                <strong>${getPhotoCount(item)}장</strong>
            </div>
        </div>

        <h3 class="section-title">설치 스테이션</h3>

        ${item.stations.map(station => `
            <div class="station-card">
                <div class="station-location">
                    ${escapeHtml(station.location)}
                </div>

                <div class="station-code">
                    ${escapeHtml(station.qrCode)}
                </div>
            </div>
        `).join("")}



        <h3 class="section-title">설치 사진</h3>

<p class="photo-guide">
    공유할 설치 사진을 최대 3장 선택해 주세요.
</p>

<div class="photo-grid" id="detailPhotoGrid"></div>

        <h3 class="section-title">특이사항</h3>

        <p class="detail-address">
            ${escapeHtml(item.memo || "특이사항 없음")}
        </p>
    `;

  $("detailDrawer").classList.add("active");
  $("drawerOverlay").classList.add("active");
  $("detailDrawer").setAttribute("aria-hidden", "false");

  document.body.style.overflow = "hidden";

  renderIcons();
  void renderInstallationPhotos(item);
  $("closeDrawer").focus();
  updateShareStatusButton();
}

async function renderInstallationPhotos(item) {
  const version = ++photoRenderVersion;
  const grid = $("detailPhotoGrid");
  const photos = getInstallationPhotos(item);

  selectedPhotoIds = [];
  preparedShare = null;
  updateShareButton();

  if (!grid) return;

  if (!photos.length) {
    grid.innerHTML = `
            <div class="photo-empty">
                첨부된 설치 사진이 없어요.
            </div>
        `;

    return;
  }

  grid.innerHTML = photos.map((photo, index) => `
        <button
            type="button"
            class="installation-photo"
            data-photo-index="${index}"
            disabled
        >
            <div class="photo-loading">
                <span class="photo-spinner"></span>
            </div>

            <span class="photo-label">
                사진 ${index + 1}
            </span>
        </button>
    `).join("");

  const buttons = [
    ...grid.querySelectorAll(".installation-photo")
  ];

  const startedAt = performance.now();

  try {
    // 사진 일괄 조회
    const loadedPhotos = await loadInstallationPhotos(
      photos.map(photo => photo.id)
    );

    if (version !== photoRenderVersion) return;

    photos.forEach((photo, index) => {
      const button = buttons[index];

      const loaded = loadedPhotos.get(photo.id);

      if (!loaded) {
        button.innerHTML = `
                    <div class="photo-loading">
                        사진 조회 실패
                    </div>
                `;

        return;
      }

      button.innerHTML = `
                <img
                    src="${loaded.url}"
                    alt="${escapeHtml(photo.location)}"
                    class="installation-thumbnail"
                >

                <span class="photo-selected-label"></span>

                <span class="photo-label">
                    ${escapeHtml(photo.location)}
                </span>
            `;

      button.disabled = false;

      button.addEventListener("click", () => {
        const exists = selectedPhotoIds.includes(photo.id);

        if (exists) {
          selectedPhotoIds = selectedPhotoIds.filter(
            id => id !== photo.id
          );

        } else {
          if (selectedPhotoIds.length >= 3) {
            showToast("사진은 최대 3장까지 선택할 수 있어요.");
            return;
          }

          selectedPhotoIds.push(photo.id);
        }

        preparedShare = null;

        buttons.forEach((element, i) => {
          const order = selectedPhotoIds.indexOf(
            photos[i].id
          );

          element.classList.toggle(
            "selected",
            order !== -1
          );

          const label = element.querySelector(
            ".photo-selected-label"
          );

          if (label) {
            label.textContent =
              order !== -1 ? String(order + 1) : "";
          }
        });

        updateShareButton();
      });

// 최초 사진 최대 3장 자동 선택
      if (selectedPhotoIds.length < 3) {
        button.click();
      }

      // 최초 사진 최대 3장 자동 선택
      if (selectedPhotoIds.length < 3) {
        button.click();
      }
    });

    console.log(
      `[Photo] ${loadedPhotos.size}장 조회 완료: ` +
      `${Math.round(performance.now() - startedAt)}ms`
    );

  } catch (error) {
    if (version !== photoRenderVersion) return;

    buttons.forEach(button => {
      button.innerHTML = `
                <div class="photo-loading">
                    사진 조회 실패
                </div>
            `;
    });

    console.error("[Photo]", error);

    showToast("설치 사진을 불러오지 못했어요.");
  }
}

function closeDetail() {
  $("detailDrawer").classList.remove("active");
  $("drawerOverlay").classList.remove("active");
  $("detailDrawer").setAttribute("aria-hidden", "true");

  document.body.style.overflow = "";
  selectedInstallation = null;
  photoRenderVersion++;
  selectedPhotoIds = [];
  preparedShare = null;
  updateShareButton();
  $("drawerBody").innerHTML = "";
  trimPhotoCache();
}
function updateShareButton() {
  const button = $("shareBtn");

  button.innerHTML = `
        <i data-lucide="message-circle"></i>
        카카오톡 공유하기 (${selectedPhotoIds.length}장)
    `;

  renderIcons();
}
function showToast(message) {
  clearTimeout(toastTimer);

  $("toast").textContent = message;
  $("toast").classList.add("active");

  toastTimer = setTimeout(() => {
    $("toast").classList.remove("active");
  }, 2500);
}

function resetFilters() {
  $("searchInput").value = "";
  $("agentFilter").value = "";
  $("dateFilter").value = "";

  renderTable();
}

function bindEvents() {
  $("searchInput").addEventListener(
    "input", renderTable
  );

  $("agentFilter").addEventListener(
    "change", renderTable
  );

  $("dateFilter").addEventListener(
    "change", renderTable
  );

  $("resetBtn").addEventListener(
    "click", resetFilters
  );

  $("installationTable").addEventListener(
    "click",
    event => {
      const share = event.target.closest(
        "[data-share]"
      );

      if (share) {
        openDetail(share.dataset.share);
        return;
      }

      const row = event.target.closest(
        "tr[data-id]"
      );

      if (row) {
        openDetail(row.dataset.id);
      }
    }
  );

  $("closeDrawer").addEventListener(
    "click", closeDetail
  );

  $("drawerOverlay").addEventListener(
    "click", closeDetail
  );

  $("refreshBtn").addEventListener("click", () => {
    renderStats();
    renderTable();
    showToast("샘플 데이터를 갱신했어요.");
  });
  $("shareStatusBtn").addEventListener("click", async () => {
    if (!selectedInstallation) return;

    const id = selectedInstallation.id;

    try {
      if (isShared(id)) {
        await resetSharedStatus(id);

        showToast("미공유 상태로 변경했어요.");

      } else {
        await markAsShared(id);

        showToast("공유 완료 처리했어요.");
      }

      updateShareStatusButton();

    } catch (error) {
      console.error("[ShareHistory]", error);
      showToast("공유 상태를 변경하지 못했어요.");
    }
  });



  $("shareBtn").addEventListener("click", async () => {
    if (!selectedInstallation) return;

    if (!selectedPhotoIds.length) {
      showToast("공유할 사진을 선택해 주세요.");
      return;
    }

    const button = $("shareBtn");
    const installation = selectedInstallation;
    const photoIds = [...selectedPhotoIds];

    const shareKey =
      `${installation.id}:${photoIds.join(",")}`;

    button.disabled = true;
    button.textContent = "카카오톡 공유 준비 중...";

    try {
      // 기존에 준비된 사진과 링크 재사용
      if (preparedShare?.key !== shareKey) {

        const [imageUrls, detailUrl] = await Promise.all([
          uploadKakaoImages(photoIds),
          createShareLink(installation.id)
        ]);

        // 준비 도중 선택한 설치 건이나 사진이 변경된 경우 중단
        if (
          selectedInstallation !== installation ||
          selectedPhotoIds.join(",") !== photoIds.join(",") ||
          !auth.currentUser
        ) {
          return;
        }

        preparedShare = {
          key: shareKey,
          imageUrls,
          detailUrl
        };
      }

      // 준비 완료 후 즉시 카카오톡 공유 실행
      shareInstallation(
        installation,
        preparedShare.imageUrls,
        preparedShare.detailUrl
      );

    } catch (error) {
      console.error("[Kakao]", error);

      showToast(
        error.message ||
        "카카오톡 공유에 실패했어요."
      );

    } finally {
      button.disabled = false;
      updateShareButton();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeDetail();
    }
  });
}

function updateShareStatusButton() {
  const button = $("shareStatusBtn");

  const shared = selectedInstallation &&
    isShared(selectedInstallation.id);

  button.innerHTML = `
        <i data-lucide="${shared
    ? "undo-2"
    : "check-circle"}"></i>

        ${shared
    ? "공유 완료 취소"
    : "공유 완료 처리"}
    `;

  renderIcons();
}

function subscribeShareHistory() {
  unsubscribeShareHistory?.();

  unsubscribeShareHistory = onValue(
    ref(db, "shareHistory"),

    snapshot => {
      shareHistory = snapshot.val() || {};

      renderTable();

      // 상세 패널 공유 상태 버튼 갱신
      updateShareStatusButton();
    },

    error => {
      console.error("[ShareHistory]", error);
    }
  );
}

function isShared(installationId) {
  return shareHistory[installationId]?.shared === true;
}

async function markAsShared(installationId) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("로그인이 필요해요.");
  }

  await set(
    ref(db, `shareHistory/${installationId}`),
    {
      shared: true,
      sharedAt: serverTimestamp(),
      sharedBy: user.uid
    }
  );
}

async function resetSharedStatus(installationId) {
  await set(
    ref(db, `shareHistory/${installationId}`),
    null
  );
}
function subscribeInstallations() {
  unsubscribeInstallations?.();

  const installationsRef = ref(db, "installations");

  unsubscribeInstallations = onValue(
    installationsRef,

    snapshot => {
      const data = snapshot.val() || {};

      installations = Object.entries(data)
        .map(([id, item]) => ({
          id,
          date: item.date || String(
            item.registeredAt || ""
          ).slice(0, 10),

          agent: item.agentName || item.agent || "",
          storeName: item.storeName || "",
          address: item.address || "",
          memo: item.memo || "",

          stations: Object.entries(
            item.stations || {}
          ).map(([qrCode, station]) => ({
            ...station,
            qrCode: station.qrCode || qrCode,
            location: station.location || "",
            photoCount: Number(
              station.photoCount || 0
            )
          }))
        }))
        .sort((a, b) =>
          b.date.localeCompare(a.date)
        );

      renderStats();
      renderTable();
      if (pendingDetailId) {
        const exists = installations.some(
          item => item.id === pendingDetailId
        );

        if (exists) {
          openDetail(pendingDetailId);
        } else {
          showToast("설치 내역을 찾을 수 없어요.");
        }

        pendingDetailId = null;
      }

      console.log(
        "[Firebase] 설치 내역:",
        installations.length
      );
    },

    error => {
      console.error("[Firebase]", error);

      showToast("설치 데이터를 불러오지 못했어요.");
    }
  );
}

function clearInstallations() {
  unsubscribeInstallations?.();
  unsubscribeInstallations = null;

  installations = [];

  closeDetail();
  renderStats();
  renderTable();
  clearPhotoCache();
  unsubscribeShareHistory?.();
  unsubscribeShareHistory = null;
  shareHistory = {};
}

function init() {
  $("today").textContent =
    new Date().toLocaleDateString("ko-KR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "long"
    });

  bindEvents();
  renderIcons();

  initAuth(
    () => {
      subscribeShareHistory();
      subscribeInstallations();
    },
    clearInstallations
  );
}

init();

