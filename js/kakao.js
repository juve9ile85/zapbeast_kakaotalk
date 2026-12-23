import { KAKAO_CONFIG } from "./config.js";
import { loadInstallationPhoto } from "./photos.js";


// ========================================
// 카카오 SDK 초기화
// ========================================

export function initKakao() {
  if (!window.Kakao) {
    throw new Error("카카오 SDK가 로드되지 않았어요.");
  }

  if (!KAKAO_CONFIG.javascriptKey) {
    throw new Error("카카오 JavaScript 키를 확인해 주세요.");
  }

  if (!window.Kakao.isInitialized()) {
    window.Kakao.init(KAKAO_CONFIG.javascriptKey);
  }
}


// ========================================
// 대표 설치 사진 업로드
// ========================================

export async function uploadKakaoImage(photoId) {
  initKakao();

  if (!photoId) {
    throw new Error("대표 사진을 선택해 주세요.");
  }

  const photo = await loadInstallationPhoto(photoId);

  if (photo.blob.size > 5 * 1024 * 1024) {
    throw new Error("사진 용량은 5MB 이하여야 합니다.");
  }

  const file = new File(
    [photo.blob],
    `installation-${photoId}.jpg`,
    {
      type: "image/jpeg"
    }
  );

  const transfer = new DataTransfer();

  transfer.items.add(file);

  const response = await window.Kakao.Share.uploadImage({
    file: transfer.files
  });

  const imageUrl = response?.infos?.original?.url;

  if (!imageUrl) {
    throw new Error("카카오 이미지 업로드에 실패했어요.");
  }

  console.log("[Kakao] 이미지 업로드 완료");

  return imageUrl;
}

export async function uploadKakaoImages(photoIds) {
  const ids = [...new Set(photoIds)].slice(0, 3);

  if (!ids.length) {
    throw new Error("공유할 사진을 선택해 주세요.");
  }

  return Promise.all(
    ids.map(id => uploadKakaoImage(id))
  );
}
// ========================================
// 카카오톡 메시지 템플릿 공유
// ========================================

export function shareInstallation(
  installation,
  imageUrls,
  detailUrl
) {
  initKakao();

  const templateId = Number(KAKAO_CONFIG.templateId);

  if (!Number.isInteger(templateId) || templateId <= 0) {
    throw new Error("메시지 템플릿 ID를 확인해 주세요.");
  }

  if (!imageUrls.length) {
    throw new Error("공유할 사진이 없습니다.");
  }

  window.Kakao.Share.sendCustom({
    templateId,
    installTalk: false,

    templateArgs: {
      STORE_NAME: installation.storeName || "",

      INSTALL_DATE:
        (installation.date || "").replaceAll("-", "."),

      AGENT_NAME: installation.agent || "",

      STATION_COUNT: String(
        installation.stations.length
      ),

      ADDRESS: installation.address || "",

      MEMO: installation.memo || "없음",

      IMAGE_URL_1: imageUrls[0],
      IMAGE_URL_2: imageUrls[1] || imageUrls[0],
      IMAGE_URL_3: imageUrls[2] || imageUrls[0],

      DETAIL_PATH:
        "zapbeast_kakaotalk/detail.html" +
        new URL(detailUrl).search
    }
  });
}
