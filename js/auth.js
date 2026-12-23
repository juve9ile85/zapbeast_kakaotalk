import {
  auth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "./firebase.js";

const ADMIN_UID = "Khn6xBGT0MPdwMuupN59H7Z175X2";

const $ = id => document.getElementById(id);

export function initAuth(onLogin, onLogout) {

  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();

    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;

    $("loginBtn").disabled = true;
    $("loginBtn").textContent = "로그인 중...";
    $("loginError").textContent = "";

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      if (result.user.uid !== ADMIN_UID) {
        await signOut(auth);

        throw new Error("관리자 권한이 없습니다.");
      }

    } catch (error) {
      $("loginError").textContent =
        error.code
          ? "로그인 정보를 확인해 주세요."
          : error.message;

    } finally {
      $("loginBtn").disabled = false;
      $("loginBtn").textContent = "로그인";
      $("loginPassword").value = "";
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    try {
      await signOut(auth);
    } catch {
      alert("로그아웃하지 못했어요.");
    }
  });

  onAuthStateChanged(auth, async user => {
    if (user && user.uid === ADMIN_UID) {
      $("loginScreen").hidden = true;
      document.body.classList.remove("auth-locked");

      onLogin(user);

    } else {
      document.body.classList.add("auth-locked");
      $("loginScreen").hidden = false;

      onLogout();

      if (user) {
        await signOut(auth);
      }
    }
  });
}
