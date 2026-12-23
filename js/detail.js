import { GAS_API_URL } from "./config.js";

const $ = id => document.getElementById(id);

const shareToken =
  new URLSearchParams(location.search).get("share");

const loadedPhotos = [];

let viewerIndex = 0;

function renderIcons() {
  window.lucide?.createIcons();
}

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


// ========================================
// 공유 전용 GAS API
// ========================================

async function requestShareApi(action, data = {}) {
  const response = await fetch(GAS_API_URL, {
    method: "POST",

    headers: {
      "Content-Type": "text/plain;charset=UTF-8"
    },

    body: JSON.stringify({
      action,

      data: {
        ...data,
        shareToken
      }
    })
  });

  if (!response.ok) {
    throw new Error("서버 연결에 실패했어요.");
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(
      result.message ||
      "설치 정보를 확인할 수 없어요."
    );
  }

  return result.data;
}


// ========================================
// 설치 정보 렌더링
// ========================================

function renderReport(item) {
  $("storeName").textContent = item.storeName;
  $("address").textContent = item.address;

  $("installDate").textContent =
    (item.date || "").replaceAll("-", ".");

  $("agentName").textContent = item.agent || "-";

  $("stationCount").textContent =
    `${item.stations.length}대`;

  $("stationTotal").textContent =
    `${item.stations.length}대`;

  $("memo").textContent = item.memo || "없음";

  $("stationList").innerHTML =
    item.stations.map(station => `
            <div class="station-item">

                <i data-lucide="qr-code"
                   class="station-icon"></i>

                <div class="station-info">

                    <div class="station-location">
                        ${escapeHtml(station.location)}
                    </div>

                    <div class="station-code">
                        ${escapeHtml(station.qrCode)}
                    </div>

                </div>

                <i data-lucide="check-circle"
                   class="station-check"></i>

            </div>
        `).join("");

  $("loadingState").hidden = true;
  $("reportContent").hidden = false;

  renderIcons();
}


// ========================================
// 사진 목록
// ========================================

function getPhotos(item) {
  const photos = item.stations.flatMap(station =>
    Object.values(station.photos || {})
      .filter(photo => photo.id)
      .map(photo => ({
        id: photo.id,
        location: station.location
      }))
  );

  return [...new Map(
    photos.map(photo => [photo.id, photo])
  ).values()];
}


// ========================================
// Base64 → Blob URL
// ========================================

function createPhotoUrl(photo) {
  const bytes = Uint8Array.from(
    atob(photo.base64),
    char => char.charCodeAt(0)
  );

  const blob = new Blob(
    [bytes],
    { type: photo.mimeType }
  );

  return URL.createObjectURL(blob);
}


// ========================================
// 설치 사진 일괄 조회
// ========================================

async function renderPhotos(item) {
  const photos = getPhotos(item);
  const grid = $("photoGrid");

  $("photoTotal").textContent =
    `${photos.length}장`;

  if (!photos.length) {
    grid.innerHTML = `
            <div class="photo-empty">
                첨부된 설치 사진이 없어요.
            </div>
        `;

    return;
  }

  grid.innerHTML = photos.map((photo, index) => `
        <button class="photo-item"
                data-index="${index}"
                disabled>

            <div class="photo-loading">
                <div class="spinner"></div>
            </div>

            <span class="photo-caption">
                ${escapeHtml(photo.location)}
            </span>

        </button>
    `).join("");

  const buttons = [
    ...grid.querySelectorAll(".photo-item")
  ];

  const BATCH_SIZE = 6;

  for (
    let offset = 0;
    offset < photos.length;
    offset += BATCH_SIZE
  ) {
    const batch = photos.slice(
      offset,
      offset + BATCH_SIZE
    );

    try {
      const result = await requestShareApi(
        "getSharedInstallationPhotos",
        {
          photoIds: batch.map(photo => photo.id)
        }
      );

      const photoMap = new Map(
        (result.photos || []).map(photo =>
          [photo.id, photo]
        )
      );

      batch.forEach((photo, index) => {
        const button = buttons[offset + index];

        const image = photoMap.get(photo.id);

        if (!image) {
          button.innerHTML = `
                        <div class="photo-loading">
                            사진 조회 실패
                        </div>
                    `;

          return;
        }

        const url = createPhotoUrl(image);

        const currentIndex = loadedPhotos.length;

        loadedPhotos.push({
          id: photo.id,
          url,
          location: photo.location
        });

        button.innerHTML = `
                    <img src="${url}"
                         alt="${escapeHtml(photo.location)}">

                    <span class="photo-caption">
                        ${escapeHtml(photo.location)}
                    </span>
                `;

        button.disabled = false;

        button.addEventListener("click", () => {
          openViewer(currentIndex);
        });
      });

    } catch (error) {
      console.error("[Shared Photo]", error);

      batch.forEach((_, index) => {
        buttons[offset + index].innerHTML = `
                    <div class="photo-loading">
                        사진 조회 실패
                    </div>
                `;
      });
    }
  }
}


// ========================================
// 사진 확대 보기
// ========================================

function updateViewer() {
  const photo = loadedPhotos[viewerIndex];

  if (!photo) return;

  $("viewerImage").src = photo.url;

  $("viewerCounter").textContent =
    `${viewerIndex + 1} / ${loadedPhotos.length}`;

  $("prevPhoto").disabled = viewerIndex === 0;

  $("nextPhoto").disabled =
    viewerIndex >= loadedPhotos.length - 1;
}

function openViewer(index) {
  viewerIndex = index;

  updateViewer();

  $("photoViewer").showModal();
}

function closeViewer() {
  $("photoViewer").close();
}

function bindEvents() {
  $("closeViewer").addEventListener(
    "click", closeViewer
  );

  $("prevPhoto").addEventListener("click", () => {
    if (viewerIndex > 0) {
      viewerIndex--;
      updateViewer();
    }
  });

  $("nextPhoto").addEventListener("click", () => {
    if (viewerIndex < loadedPhotos.length - 1) {
      viewerIndex++;
      updateViewer();
    }
  });

  document.addEventListener("keydown", event => {
    if (!$("photoViewer").open) return;

    if (event.key === "ArrowLeft") {
      $("prevPhoto").click();
    }

    if (event.key === "ArrowRight") {
      $("nextPhoto").click();
    }
  });
}


// ========================================
// 오류 화면
// ========================================

function showError(message) {
  $("loadingState").hidden = true;
  $("reportContent").hidden = true;
  $("errorState").hidden = false;

  $("errorMessage").textContent = message;

  renderIcons();
}


// ========================================
// 초기화
// ========================================

async function init() {
  bindEvents();
  renderIcons();

  if (
    !shareToken ||
    !/^[a-f0-9]{64}$/i.test(shareToken)
  ) {
    showError("유효하지 않은 공유 링크예요.");
    return;
  }

  try {
    const item = await requestShareApi(
      "getSharedInstallation"
    );

    renderReport(item);

    await renderPhotos(item);

  } catch (error) {
    console.error("[Shared Installation]", error);

    showError(error.message);
  }
}

window.addEventListener("pagehide", event => {
  if (event.persisted) return;

  loadedPhotos.forEach(photo => {
    URL.revokeObjectURL(photo.url);
  });
});

init();
