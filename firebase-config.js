import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCXBPMim3bNb-zlaV4LfxK8rEuTlPsykjA",
  authDomain: "lifeline-6f13d.firebaseapp.com",
  databaseURL: "https://lifeline-6f13d-default-rtdb.firebaseio.com",
  projectId: "lifeline-6f13d",
  storageBucket: "lifeline-6f13d.firebasestorage.app",
  messagingSenderId: "761217626534",
  appId: "1:761217626534:web:1ffadac603be77fb8cdf67"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export default app;