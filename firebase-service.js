import {
  collection,
  addDoc,
  onSnapshot,
  serverTimestamp,
  getDocs
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

import { db } from "./firebase-config.js";

const accidentsRef = collection(db, "accidents");
const volunteersRef = collection(db, "volunteers");
const hospitalsRef = collection(db, "hospitals");

export async function saveAccidentReport(accidentData) {
  const docRef = await addDoc(accidentsRef, {
    ...accidentData,
    createdAt: serverTimestamp(),
    status: "active"
  });
  return docRef.id;
}

export function listenToAccidents(callback) {
  return onSnapshot(accidentsRef, (snapshot) => {
    const accidents = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data()
    }));
    callback(accidents);
  });
}

export async function fetchVolunteers() {
  const snapshot = await getDocs(volunteersRef);
  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data()
  }));
}

export async function fetchHospitals() {
  const snapshot = await getDocs(hospitalsRef);
  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data()
  }));
}