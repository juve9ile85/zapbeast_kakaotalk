
import { auth } from "./firebase.js";
import { GAS_API_URL } from "./config.js";

const photoCache = new Map();

const BATCH_SIZE = 6;
const MAX_CACHE_SIZE = 60;

let cacheGeneration = 0;


// ========================================
// Base64 이미지 변환 및 캐싱
// ========================================

function cachePhoto(photo) {
  if (photoCache.has(photo.id)) {
    return photoCache.get(photo.id);
  }

  const binary = atob(photo.base64);

  const bytes = Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );

  const blob = new Blob(
    [bytes],
    { type: photo.mimeType }
  );

  const result = {
    id: photo.id,
    blob,
    url: URL.createObjectURL(blob)
  };

  photoCache.set(photo.id, result);

  return result;
}


// ========================================
// 사진 일괄 조회
// ========================================

export async function loadInstallationPhotos(photoIds) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("로그인이 필요해요.");
  }

  const generation = cacheGeneration;

  const ids = [...new Set(photoIds)];
  const results = new Map();

  // 이미 다운로드한 사진 재사용
  ids.forEach(id => {
    if (photoCache.has(id)) {
      results.set(id, photoCache.get(id));
    }
  });

  const missingIds = ids.filter(
    id => !photoCache.has(id)
  );

  if (!missingIds.length) {
    return results;
  }

  const token = await user.getIdToken();

  // 최대 6장씩 묶어서 요청
  for (
    let index = 0;
    index < missingIds.length;
    index += BATCH_SIZE
  ) {
    const batch = missingIds.slice(
      index,
      index + BATCH_SIZE
    );

    const response = await fetch(GAS_API_URL, {
      method: "POST",

      headers: {
        "Content-Type": "text/plain;charset=UTF-8"
      },

      body: JSON.stringify({
        action: "getWebInstallationPhotos",
        token,

        data: {
          photoIds: batch
        }
      })
    });

    if (!response.ok) {
      throw new Error("사진 요청에 실패했어요.");
    }

    const result = await response.json();

    if (!result.success) {
      throw new Error(
        result.message ||
        "사진을 불러오지 못했어요."
      );
    }

    if (
      generation !== cacheGeneration ||
      auth.currentUser?.uid !== user.uid
    ) {
      throw new Error("로그인 상태가 변경됐어요.");
    }

    const photos = result.data.photos || [];

    photos.forEach(photo => {
      const loaded = cachePhoto(photo);

      results.set(photo.id, loaded);
    });

    const failed = result.data.failed || [];

    if (failed.length) {
      console.warn("[Photo] 일부 조회 실패:", failed);
    }
  }

  return results;
}


// ========================================
// 기존 단일 사진 조회 호환
// ========================================

export async function loadInstallationPhoto(photoId) {
  const photos = await loadInstallationPhotos([
    photoId
  ]);

  const photo = photos.get(photoId);

  if (!photo) {
    throw new Error("사진을 불러오지 못했어요.");
  }

  return photo;
}


// ========================================
// 캐시 용량 관리
// 상세 패널을 닫은 후 실행
// ========================================

export function trimPhotoCache() {
  while (photoCache.size > MAX_CACHE_SIZE) {
    const oldestId =
      photoCache.keys().next().value;

    const photo = photoCache.get(oldestId);

    URL.revokeObjectURL(photo.url);
    photoCache.delete(oldestId);
  }
}


// ========================================
// 로그아웃 시 캐시 초기화
// ========================================

export function clearPhotoCache() {
  cacheGeneration++;

  photoCache.forEach(photo => {
    URL.revokeObjectURL(photo.url);
  });

  photoCache.clear();
}
