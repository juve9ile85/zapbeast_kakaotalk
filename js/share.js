import { auth } from "./firebase.js";

import {
  GAS_API_URL,
  WEB_BASE_URL
} from "./config.js";

export async function createShareLink(installationId) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("로그인이 필요해요.");
  }

  const token = await user.getIdToken();

  const response = await fetch(GAS_API_URL, {
    method: "POST",

    headers: {
      "Content-Type": "text/plain;charset=UTF-8"
    },

    body: JSON.stringify({
      action: "createInstallationShare",
      token,

      data: {
        installationId
      }
    })
  });

  if (!response.ok) {
    throw new Error("공유 링크 생성에 실패했어요.");
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(
      result.message ||
      "공유 링크 생성에 실패했어요."
    );
  }

  const url = new URL("detail.html", WEB_BASE_URL);

  url.searchParams.set(
    "share",
    result.data.shareToken
  );

  return url.href;
}
