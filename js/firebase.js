import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";

import {
  getDatabase,
  ref,
  get,
  onValue,
  set,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-database.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyBXahqTf1i2-jjVd3h3W73iD6Ac22xGtr0",
  authDomain: "zapbeast-kakaotalk.firebaseapp.com",
  databaseURL: "https://zapbeast-kakaotalk-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "zapbeast-kakaotalk",
  storageBucket: "zapbeast-kakaotalk.firebasestorage.app",
  messagingSenderId: "44780449476",
  appId: "1:44780449476:web:f71349fe05912521a5e391"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);

export {
  app,
  db,
  auth,
  ref,
  get,
  onValue,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  set,
  serverTimestamp
};

console.log("[Firebase] SDK 초기화 완료");
