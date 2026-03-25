import {
  saveAccidentReport,
  listenToAccidents,
  fetchVolunteers
} from "./firebase-service.js";

const state = {
  user: {
    id: "demoVolunteer1",
    name: "Sanskar",
    role: "volunteer",
    helpCount: 3,
    walletPoints: 120,
    emergencyContactName: "Family Contact",
    emergencyContactPhone: "+91 9000000000"
  },
  liveTracking: false,
  trackingWatcherId: null,
  userLocation: { lat: 28.9845, lng: 77.7064 },
  selectedReportLocation: null,
  locationPickMode: false,
  risk: 0,
  countdown: 0,
  confirmationTimer: null,
  currentAccident: null,
  cameraRisk: 12,
  volunteers: [],
  hospitals: [],
  firebaseAccidents: [],
  shownAccidentIds: new Set(),
  responderRouteTimer: null,
  activeResponder: null,
  adminStats: {
    totalAlerts: 0,
    suspiciousReports: 0,
    acceptedRescues: 0
  },
  ambulances: [
    { id: 1, name: "Ambulance A1", lat: 28.9865, lng: 77.705, available: true },
    { id: 2, name: "Ambulance A2", lat: 28.978, lng: 77.698, available: true }
  ],
  policeUnits: [
    { id: 1, name: "Police Unit P1", lat: 28.989, lng: 77.702, available: true }
  ],
  fireUnits: [
    { id: 1, name: "Fire Unit F1", lat: 28.982, lng: 77.712, available: true }
  ]
};

let map;
let userMarker;
let accidentMarker = null;
let selectedLocationMarker = null;
let volunteerMarkers = [];
let hospitalMarkers = [];
let firebaseAccidentMarkers = [];
let ambulanceMarkers = [];
let responderMarker = null;

const els = {
  aiStatus: document.getElementById("aiStatus"),
  gpsStatus: document.getElementById("gpsStatus"),
  trackingStatus: document.getElementById("trackingStatus"),
  accVal: document.getElementById("accVal"),
  gyroVal: document.getElementById("gyroVal"),
  camVal: document.getElementById("camVal"),
  speedVal: document.getElementById("speedVal"),
  riskScore: document.getElementById("riskScore"),
  countdown: document.getElementById("countdown"),
  confirmMsg: document.getElementById("confirmMsg"),
  emergencyState: document.getElementById("emergencyState"),
  volunteerList: document.getElementById("volunteerList"),
  hospitalList: document.getElementById("hospitalList"),
  alertsBox: document.getElementById("alertsBox"),
  nearbyEmergencyBox: document.getElementById("nearbyEmergencyBox"),
  walletPoints: document.getElementById("walletPoints"),
  helpCount: document.getElementById("helpCount"),
  reportDesc: document.getElementById("reportDesc"),
  selectedLocation: document.getElementById("selectedLocation"),
  severityLevel: document.getElementById("severityLevel"),
  enableLocationPickBtn: document.getElementById("enableLocationPickBtn"),
  cameraPreview: document.getElementById("cameraPreview"),
  photoInput: document.getElementById("photoInput"),
  photoPreview: document.getElementById("photoPreview"),
  reportType: document.getElementById("reportType"),
  victimConscious: document.getElementById("victimConscious"),
  injuredCount: document.getElementById("injuredCount"),
  vehicleType: document.getElementById("vehicleType"),
  riskFlags: document.getElementById("riskFlags"),
  firstAidBox: document.getElementById("firstAidBox"),
  adminStatsBox: document.getElementById("adminStatsBox")
};

function addAlert(message) {
  if (!els.alertsBox) return;
  const div = document.createElement("div");
  div.className = "alert-item";
  div.innerHTML = `<strong>${new Date().toLocaleTimeString()}</strong><br>${message}`;
  els.alertsBox.prepend(div);
}

function updateAdminStats() {
  if (!els.adminStatsBox) return;
  els.adminStatsBox.innerHTML = `
    <div class="list-item">
      <strong>Live Admin Stats</strong><br>
      Total Alerts: ${state.adminStats.totalAlerts}<br>
      Suspicious Reports: ${state.adminStats.suspiciousReports}<br>
      Accepted Rescues: ${state.adminStats.acceptedRescues}
    </div>
  `;
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function updateDistances() {
  state.volunteers.forEach((v) => {
    if (v.lat == null || v.lng == null) return;
    v.distance = haversine(state.userLocation.lat, state.userLocation.lng, Number(v.lat), Number(v.lng)).toFixed(1);
  });

  state.hospitals.forEach((h) => {
    if (h.lat == null || h.lng == null) return;
    h.distance = haversine(state.userLocation.lat, state.userLocation.lng, Number(h.lat), Number(h.lng)).toFixed(1);
  });
}

function renderVolunteers() {
  updateDistances();
  if (!els.volunteerList) return;

  if (!state.volunteers.length) {
    els.volunteerList.innerHTML = `<div class="list-item">No volunteers found.</div>`;
    return;
  }

  els.volunteerList.innerHTML = state.volunteers.map((v) => `
    <div class="list-item">
      <strong>${v.name || "Volunteer"}</strong><br>
      Distance: ${v.distance || "--"} km<br>
      ETA: ${v.eta || "3 min"}<br>
      Status: ${v.available ? "Available" : "Busy"}
    </div>
  `).join("");
}

function renderHospitals() {
  if (!els.hospitalList) return;

  if (!state.hospitals.length) {
    els.hospitalList.innerHTML = `<div class="list-item">No hospitals found.</div>`;
    return;
  }

  const sorted = [...state.hospitals].sort((a, b) => Number(a.distance || 999) - Number(b.distance || 999));
  const top = sorted[0];

  els.hospitalList.innerHTML = sorted.map((h, index) => `
    <div class="list-item">
      <strong>${h.name || "Hospital"}</strong>${top && h.id === top.id ? " ⭐ Priority" : ""}<br>
      Distance: ${h.distance || "--"} km<br>
      Emergency Unit: Active<br>
      Rank: ${index + 1}
    </div>
  `).join("");
}

function updateWallet() {
  if (els.walletPoints) els.walletPoints.textContent = `${state.user.walletPoints} pts`;
  if (els.helpCount) els.helpCount.textContent = state.user.helpCount;
}

function setEmergencyState(isAlert) {
  if (!els.emergencyState) return;
  els.emergencyState.textContent = isAlert ? "ALERT" : "NORMAL";
  els.emergencyState.className = `big-state ${isAlert ? "alert" : "normal"}`;
}

function updateMetrics(acceleration, gyro, cameraRisk, speedDrop, risk) {
  if (els.accVal) els.accVal.textContent = acceleration.toFixed(1);
  if (els.gyroVal) els.gyroVal.textContent = gyro.toFixed(1);
  if (els.camVal) els.camVal.textContent = cameraRisk.toFixed(1);
  if (els.speedVal) els.speedVal.textContent = speedDrop.toFixed(1);
  if (els.riskScore) els.riskScore.textContent = risk.toFixed(0);
}

function calculateRisk(acceleration, gyro, cameraRisk, speedDrop) {
  let score = 0;
  if (acceleration > 25) score += 35;
  else if (acceleration > 15) score += 20;
  if (gyro > 15) score += 25;
  else if (gyro > 8) score += 10;
  if (speedDrop > 20) score += 20;
  else if (speedDrop > 10) score += 10;
  score += cameraRisk;
  return Math.min(score, 100);
}

function predictSeverity({ acceleration = 0, gyro = 0, speedDrop = 0, reportCount = 1, riskFlags = "" }) {
  let score = 0;
  if (acceleration > 25) score += 35;
  else if (acceleration > 15) score += 20;
  if (gyro > 15) score += 25;
  else if (gyro > 8) score += 10;
  if (speedDrop > 20) score += 25;
  else if (speedDrop > 10) score += 10;
  if (reportCount >= 2) score += 10;
  if (riskFlags.toLowerCase().includes("fire")) score += 15;
  if (riskFlags.toLowerCase().includes("bleeding")) score += 10;
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

function calculateFraudScore({ reportCount = 0, sameLocationCount = 0, hasSensorData = false, hasPhoto = false }) {
  let score = 0;
  if (reportCount > 3) score += 30;
  if (sameLocationCount > 2) score += 25;
  if (!hasSensorData) score += 15;
  if (!hasPhoto) score += 10;
  return Math.min(score, 100);
}

function getFraudLevel(score) {
  if (score >= 60) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function getSeverityMessage(level) {
  if (level === "high") return "High severity accident reported. Immediate emergency response required.";
  if (level === "medium") return "Medium severity accident reported. Nearby volunteers and hospitals notified.";
  return "Low severity incident reported. Nearby helpers alerted for verification.";
}

function getSeverityColor(level) {
  if (level === "high") return "red";
  if (level === "medium") return "orange";
  return "green";
}

function createAccidentMarker(lat, lng, severity, desc) {
  if (!map) return;
  if (accidentMarker) map.removeLayer(accidentMarker);

  accidentMarker = L.circleMarker([lat, lng], {
    radius: 10,
    color: getSeverityColor(severity),
    fillColor: getSeverityColor(severity),
    fillOpacity: 0.8
  }).addTo(map);

  accidentMarker.bindPopup(`
    <b>Accident Report</b><br>
    Severity: ${String(severity).toUpperCase()}<br>
    ${desc || "No description"}
  `).openPopup();
}

function renderFirebaseAccidents() {
  if (!map) return;
  firebaseAccidentMarkers.forEach((marker) => map.removeLayer(marker));
  firebaseAccidentMarkers = [];

  state.firebaseAccidents.forEach((acc) => {
    if (acc.lat == null || acc.lng == null) return;
    const marker = L.circleMarker([Number(acc.lat), Number(acc.lng)], {
      radius: 9,
      color: getSeverityColor(acc.severity || "medium"),
      fillColor: getSeverityColor(acc.severity || "medium"),
      fillOpacity: 0.7
    }).addTo(map);

    marker.bindPopup(`
      <b>Live Firebase Accident</b><br>
      Severity: ${String(acc.severity || "medium").toUpperCase()}<br>
      ${acc.description || "No description"}
    `);

    firebaseAccidentMarkers.push(marker);
  });
}

function drawMarkers() {
  if (!map) return;

  volunteerMarkers.forEach((m) => map.removeLayer(m));
  hospitalMarkers.forEach((m) => map.removeLayer(m));
  ambulanceMarkers.forEach((m) => map.removeLayer(m));

  volunteerMarkers = [];
  hospitalMarkers = [];
  ambulanceMarkers = [];

  state.volunteers.forEach((v) => {
    if (v.lat == null || v.lng == null) return;
    const marker = L.marker([Number(v.lat), Number(v.lng)]).addTo(map).bindPopup(`Volunteer: ${v.name || "Volunteer"}`);
    volunteerMarkers.push(marker);
  });

  state.hospitals.forEach((h) => {
    if (h.lat == null || h.lng == null) return;
    const marker = L.circleMarker([Number(h.lat), Number(h.lng)], {
      radius: 9,
      color: "#3b82f6"
    }).addTo(map).bindPopup(`Hospital: ${h.name || "Hospital"}`);
    hospitalMarkers.push(marker);
  });

  state.ambulances.forEach((a) => {
    if (a.lat == null || a.lng == null) return;
    const marker = L.circleMarker([Number(a.lat), Number(a.lng)], {
      radius: 8,
      color: "#8b5cf6",
      fillColor: "#8b5cf6",
      fillOpacity: 0.8
    }).addTo(map).bindPopup(`Ambulance: ${a.name}`);
    ambulanceMarkers.push(marker);
  });
}

function initMap() {
  map = L.map("map").setView([state.userLocation.lat, state.userLocation.lng], 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);

  userMarker = L.marker([state.userLocation.lat, state.userLocation.lng]).addTo(map).bindPopup("Your Location").openPopup();
  drawMarkers();

  map.on("click", (e) => {
    if (!state.locationPickMode) return;
    const { lat, lng } = e.latlng;
    state.selectedReportLocation = { lat, lng };

    if (els.selectedLocation) {
      els.selectedLocation.value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    }

    if (selectedLocationMarker) map.removeLayer(selectedLocationMarker);
    selectedLocationMarker = L.marker([lat, lng]).addTo(map).bindPopup("Selected accident location").openPopup();

    state.locationPickMode = false;
    if (els.enableLocationPickBtn) {
      els.enableLocationPickBtn.textContent = "📍 Select Location From Map";
      els.enableLocationPickBtn.classList.remove("pick-mode");
    }

    addAlert(`Location selected: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  });
}

async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    addAlert("Browser notifications are not supported.");
    return;
  }
  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
      addAlert(`Notification permission: ${Notification.permission}`);
    } catch {
      addAlert("Notification permission request failed.");
    }
  }
}

function isAccidentNearUser(accident, radiusKm = 5) {
  if (!accident || accident.lat == null || accident.lng == null) return false;
  return haversine(state.userLocation.lat, state.userLocation.lng, Number(accident.lat), Number(accident.lng)) <= radiusKm;
}

function showNearbyAccidentNotification(accident) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const severity = String(accident.severity || "medium").toUpperCase();

  const notification = new Notification("LIFELINE Emergency Alert", {
    body: `Accident happened in your area. Severity: ${severity}. Open app and choose Help.`,
    icon: "https://cdn-icons-png.flaticon.com/512/483/483361.png"
  });

  notification.onclick = function () {
    window.focus();
  };
}

function startRouteToAccident(accident) {
  const originLat = state.userLocation.lat;
  const originLng = state.userLocation.lng;
  const destLat = Number(accident.lat);
  const destLng = Number(accident.lng);
  addAlert("Opening route to accident location.");
  window.open(`https://www.google.com/maps/dir/${originLat},${originLng}/${destLat},${destLng}`, "_blank");
}

function interpolatePosition(start, end, t) {
  return {
    lat: start.lat + (end.lat - start.lat) * t,
    lng: start.lng + (end.lng - start.lng) * t
  };
}

function simulateResponderTracking(accident) {
  clearInterval(state.responderRouteTimer);

  const responder = {
    name: state.user.name,
    start: { ...state.userLocation },
    end: { lat: Number(accident.lat), lng: Number(accident.lng) },
    progress: 0
  };
  state.activeResponder = responder;

  if (responderMarker) map.removeLayer(responderMarker);
  responderMarker = L.marker([responder.start.lat, responder.start.lng]).addTo(map).bindPopup("Responder On The Way");

  addAlert("Responder tracking started. ETA updating live.");

  state.responderRouteTimer = setInterval(() => {
    responder.progress += 0.1;

    if (responder.progress >= 1) {
      clearInterval(state.responderRouteTimer);
      responderMarker.setLatLng([responder.end.lat, responder.end.lng]);
      addAlert("Responder arrived at accident location.");
      state.user.walletPoints += 50;
      state.user.helpCount += 1;
      state.adminStats.acceptedRescues += 1;
      updateWallet();
      updateAdminStats();
      return;
    }

    const pos = interpolatePosition(responder.start, responder.end, responder.progress);
    responderMarker.setLatLng([pos.lat, pos.lng]);
  }, 1500);
}

function showFirstAidGuide(accident) {
  if (!els.firstAidBox) return;

  const risk = (accident.riskFlags || "").toLowerCase();
  let guide = [
    "Call emergency services.",
    "Keep the victim calm.",
    "Do not move the victim unnecessarily."
  ];

  if (risk.includes("bleeding")) {
    guide = ["Apply firm pressure to bleeding area.", "Use clean cloth if available.", "Keep victim lying down."];
  } else if (risk.includes("fire")) {
    guide = ["Move victim away from danger if safe.", "Do not use water on fuel fire.", "Call fire services immediately."];
  } else if ((accident.victimConscious || "").toLowerCase() === "no") {
    guide = ["Check breathing.", "Place in recovery position if breathing.", "Start CPR only if trained and needed."];
  }

  els.firstAidBox.innerHTML = `
    <div class="list-item">
      <strong>First Aid Guide</strong><br>
      ${guide.map((item) => `• ${item}`).join("<br>")}
    </div>
  `;
}

function sendEmergencyContactAlert(accident) {
  addAlert(`Emergency contact alerted: ${state.user.emergencyContactName} (${state.user.emergencyContactPhone})`);
  addAlert(`Shared location and severity ${String(accident.severity).toUpperCase()} with emergency contact.`);
}

function dispatchUnit(units, label, accident) {
  const available = units.filter((u) => u.available);
  if (!available.length) {
    addAlert(`No ${label} available right now.`);
    return;
  }

  let nearest = available[0];
  let minDistance = haversine(accident.lat, accident.lng, nearest.lat, nearest.lng);

  available.forEach((u) => {
    const d = haversine(accident.lat, accident.lng, u.lat, u.lng);
    if (d < minDistance) {
      minDistance = d;
      nearest = u;
    }
  });

  addAlert(`${nearest.name} dispatched as ${label}. Distance: ${minDistance.toFixed(1)} km`);
}

function renderNearbyEmergency(accident) {
  if (!els.nearbyEmergencyBox) return;

  const distance = haversine(
    state.userLocation.lat,
    state.userLocation.lng,
    Number(accident.lat),
    Number(accident.lng)
  ).toFixed(1);

  els.nearbyEmergencyBox.innerHTML = `
    <div class="list-item help-card">
      <strong>🚨 Accident in your area</strong><br>
      Type: ${accident.reportType || "Accident"}<br>
      Severity: ${String(accident.severity || "medium").toUpperCase()}<br>
      Distance: ${distance} km<br>
      ${accident.description || "Road accident reported nearby"}<br>
      Injured: ${accident.injuredCount || "Unknown"}<br>
      Conscious: ${accident.victimConscious || "Unknown"}
      <div class="help-actions">
        <button class="btn btn-danger" id="acceptHelpBtn">Accept</button>
        <button class="btn btn-outline" id="declineHelpBtn">Decline</button>
      </div>
      <div class="help-actions">
        <button class="btn btn-primary" id="routeBtn">Route</button>
        <button class="btn btn-dark" id="firstAidBtn">First Aid</button>
      </div>
      <div class="help-actions">
        <button class="btn btn-warning" id="ambulanceBtn">Ambulance</button>
        <button class="btn btn-outline" id="policeBtn">Police</button>
        <button class="btn btn-outline" id="fireBtn">Fire</button>
      </div>
    </div>
  `;

  document.getElementById("acceptHelpBtn")?.addEventListener("click", (e) => {
    e.target.textContent = "Accepted";
    e.target.disabled = true;

    addAlert(`${state.user.name} accepted the emergency request.`);
    addAlert("Opening navigation to accident site...");

    simulateResponderTracking(accident);
    sendEmergencyContactAlert(accident);
    showFirstAidGuide(accident);

    state.adminStats.totalAlerts += 1;
    state.adminStats.acceptedRescues += 1;
    updateAdminStats();

    startRouteToAccident(accident);
  });

  document.getElementById("declineHelpBtn")?.addEventListener("click", () => {
    addAlert(`${state.user.name} declined. Request passed to backup responders.`);
  });

  document.getElementById("routeBtn")?.addEventListener("click", () => {
    startRouteToAccident(accident);
  });

  document.getElementById("firstAidBtn")?.addEventListener("click", () => {
    showFirstAidGuide(accident);
  });

  document.getElementById("ambulanceBtn")?.addEventListener("click", () => {
    dispatchUnit(state.ambulances, "ambulance", accident);
  });

  document.getElementById("policeBtn")?.addEventListener("click", () => {
    dispatchUnit(state.policeUnits, "police", accident);
  });

  document.getElementById("fireBtn")?.addEventListener("click", () => {
    dispatchUnit(state.fireUnits, "fire service", accident);
  });
}

async function fetchNearbyHospitalsLive(lat, lng, radiusMeters = 7000) {
  const query = `
    [out:json];
    (
      node["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
      way["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
      relation["amenity"="hospital"](around:${radiusMeters},${lat},${lng});
    );
    out center;
  `;

  const response = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: query
  });

  if (!response.ok) throw new Error("Unable to fetch nearby hospitals");

  const data = await response.json();
  return (data.elements || []).map((item, index) => {
    const latValue = item.lat ?? item.center?.lat;
    const lngValue = item.lon ?? item.center?.lon;
    return {
      id: item.id || `hospital-${index}`,
      name: item.tags?.name || "Nearby Hospital",
      lat: latValue,
      lng: lngValue
    };
  }).filter((h) => h.lat != null && h.lng != null);
}

function saveOfflineReport(report) {
  const existing = JSON.parse(localStorage.getItem("offlineReports") || "[]");
  existing.push(report);
  localStorage.setItem("offlineReports", JSON.stringify(existing));
  addAlert("No internet. Report saved offline.");
}

async function syncOfflineReports() {
  const reports = JSON.parse(localStorage.getItem("offlineReports") || "[]");
  if (!reports.length) return;

  for (const report of reports) {
    try {
      await saveAccidentReport(report);
    } catch {
      addAlert("Offline sync failed.");
      return;
    }
  }

  localStorage.removeItem("offlineReports");
  addAlert("Offline reports synced successfully.");
}

function startVoiceSOS() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    addAlert("Voice recognition not supported in this browser.");
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => addAlert("Voice SOS listening...");
  recognition.onresult = (event) => {
    const text = event.results[0][0].transcript.toLowerCase();
    addAlert(`Voice detected: ${text}`);
    if (text.includes("help") || text.includes("emergency") || text.includes("accident")) {
      addAlert("Voice SOS triggered.");
      needHelpNow();
    }
  };
  recognition.onerror = () => addAlert("Voice recognition error.");
  recognition.start();
}

function handlePhotoPreview() {
  const file = els.photoInput?.files?.[0];
  if (!file || !els.photoPreview) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    els.photoPreview.innerHTML = `<img src="${e.target.result}" alt="preview" style="width:100%;border-radius:12px;" />`;
  };
  reader.readAsDataURL(file);
}

function buildVictimDetails() {
  return {
    reportType: els.reportType?.value || "Road Accident",
    victimConscious: els.victimConscious?.value || "Unknown",
    injuredCount: els.injuredCount?.value || "1",
    vehicleType: els.vehicleType?.value || "Unknown",
    riskFlags: els.riskFlags?.value || ""
  };
}

function startEmergencyConfirmation(source = "AI sensor") {
  clearInterval(state.confirmationTimer);
  state.countdown = 30;
  setEmergencyState(true);

  if (els.confirmMsg) els.confirmMsg.textContent = `Possible accident detected by ${source}. Please confirm if you are safe.`;
  if (els.countdown) els.countdown.textContent = `${state.countdown}s`;

  addAlert(`Possible accident detected via ${source}. Waiting for user confirmation.`);

  state.confirmationTimer = setInterval(() => {
    state.countdown -= 1;
    if (els.countdown) els.countdown.textContent = `${state.countdown}s`;

    if (state.countdown === 20) addAlert("Emergency prompt 1 sent: Are you safe?");
    if (state.countdown === 10) addAlert("Emergency prompt 2 sent: Do you need help?");
    if (state.countdown === 5) addAlert("Emergency prompt 3 sent: Final confirmation pending.");

    if (state.countdown <= 0) {
      clearInterval(state.confirmationTimer);
      autoTriggerEmergency();
    }
  }, 1000);
}

async function autoTriggerEmergency() {
  const details = buildVictimDetails();

  const predictedSeverity = predictSeverity({
    acceleration: 30,
    gyro: 16,
    speedDrop: 20,
    reportCount: 1,
    riskFlags: details.riskFlags
  });

  const fraudScore = calculateFraudScore({
    reportCount: 1,
    sameLocationCount: 0,
    hasSensorData: true,
    hasPhoto: !!els.photoInput?.files?.length
  });

  const fraudLevel = getFraudLevel(fraudScore);
  if (fraudLevel === "high") {
    addAlert("AI-detected incident blocked as suspicious.");
    state.adminStats.suspiciousReports += 1;
    updateAdminStats();
    return;
  }

  const accident = {
    userId: state.user.id,
    userName: state.user.name,
    lat: state.userLocation.lat,
    lng: state.userLocation.lng,
    severity: predictedSeverity,
    description: "AI-detected possible road accident",
    fraudScore,
    fraudLevel,
    type: "auto",
    ...details
  };

  state.currentAccident = accident;
  createAccidentMarker(accident.lat, accident.lng, accident.severity, accident.description);

  if (!navigator.onLine) {
    saveOfflineReport(accident);
    return;
  }

  try {
    const accidentId = await saveAccidentReport(accident);
    addAlert(`Firebase saved AI accident report: ${accidentId}`);
    dispatchUnit(state.ambulances, "ambulance", accident);
    sendEmergencyContactAlert(accident);
  } catch (err) {
    addAlert(`Firebase save failed: ${err.message}`);
  }
}

async function reportManualAccident() {
  const desc = els.reportDesc ? els.reportDesc.value.trim() : "";
  const reportLocation = state.selectedReportLocation || state.userLocation;
  const details = buildVictimDetails();

  const predictedSeverity = predictSeverity({
    acceleration: 28,
    gyro: 14,
    speedDrop: 18,
    reportCount: 1,
    riskFlags: details.riskFlags
  });

  const fraudScore = calculateFraudScore({
    reportCount: 1,
    sameLocationCount: 0,
    hasSensorData: true,
    hasPhoto: !!els.photoInput?.files?.length
  });

  const fraudLevel = getFraudLevel(fraudScore);

  if (fraudLevel === "high") {
    addAlert("Suspicious accident report blocked.");
    state.adminStats.suspiciousReports += 1;
    updateAdminStats();
    return;
  }

  const payload = {
    userId: state.user.id,
    userName: state.user.name,
    lat: reportLocation.lat,
    lng: reportLocation.lng,
    description: desc || "Manual accident report",
    severity: predictedSeverity,
    fraudScore,
    fraudLevel,
    type: "manual",
    ...details
  };

  state.currentAccident = payload;
  createAccidentMarker(payload.lat, payload.lng, payload.severity, payload.description);
  map.setView([payload.lat, payload.lng], 15);
  setEmergencyState(true);

  addAlert(`Severity: ${predictedSeverity.toUpperCase()}. ${getSeverityMessage(predictedSeverity)}`);
  addAlert(`Fraud Check: ${fraudLevel.toUpperCase()} risk.`);
  showFirstAidGuide(payload);

  if (!navigator.onLine) {
    saveOfflineReport(payload);
    return;
  }

  try {
    const accidentId = await saveAccidentReport(payload);
    addAlert(`Accident saved to Firebase with ID: ${accidentId}`);
    state.adminStats.totalAlerts += 1;
    updateAdminStats();
  } catch (err) {
    addAlert(`Could not save to Firebase: ${err.message}`);
  }

  if (els.reportDesc) els.reportDesc.value = "";
}

function markSafe() {
  clearInterval(state.confirmationTimer);
  if (els.confirmMsg) els.confirmMsg.textContent = "User confirmed safe. Emergency cancelled.";
  if (els.countdown) els.countdown.textContent = "--";
  setEmergencyState(false);
  addAlert("User marked safe.");
}

function needHelpNow() {
  clearInterval(state.confirmationTimer);
  if (els.confirmMsg) els.confirmMsg.textContent = "User requested immediate help.";
  if (els.countdown) els.countdown.textContent = "SOS";
  setEmergencyState(true);
  addAlert("Immediate emergency requested.");
  autoTriggerEmergency();
}

function simulateAccident() {
  const acceleration = 27 + Math.random() * 10;
  const gyro = 12 + Math.random() * 10;
  const speedDrop = 12 + Math.random() * 20;
  const cameraRisk = 10 + Math.random() * 20;

  const risk = calculateRisk(acceleration, gyro, cameraRisk, speedDrop);
  state.risk = risk;
  updateMetrics(acceleration, gyro, cameraRisk, speedDrop, risk);

  if (risk >= 45) startEmergencyConfirmation("AI simulation");
  else addAlert("Sensor spike detected but classified as non-critical.");
}

async function refreshLiveHospitals() {
  try {
    const liveHospitals = await fetchNearbyHospitalsLive(state.userLocation.lat, state.userLocation.lng, 7000);
    state.hospitals = liveHospitals;
    updateDistances();
    renderHospitals();
    drawMarkers();
    addAlert(`Loaded ${liveHospitals.length} real nearby hospitals.`);
  } catch (err) {
    state.hospitals = [];
    renderHospitals();
    drawMarkers();
    addAlert(`Failed to load nearby hospitals: ${err.message}`);
  }
}

function toggleTracking() {
  if (!navigator.geolocation) {
    addAlert("Geolocation not supported.");
    return;
  }

  state.liveTracking = !state.liveTracking;

  if (els.trackingStatus) {
    els.trackingStatus.textContent = state.liveTracking ? "Running" : "Stopped";
    els.trackingStatus.className = `badge ${state.liveTracking ? "green" : "red"}`;
  }

  if (!state.liveTracking) {
    if (state.trackingWatcherId !== null) {
      navigator.geolocation.clearWatch(state.trackingWatcherId);
      state.trackingWatcherId = null;
    }
    addAlert("Live tracking stopped.");
    return;
  }

  addAlert("Live tracking enabled.");

  state.trackingWatcherId = navigator.geolocation.watchPosition(
    async (pos) => {
      state.userLocation = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      };

      if (userMarker) userMarker.setLatLng([state.userLocation.lat, state.userLocation.lng]);
      map.setView([state.userLocation.lat, state.userLocation.lng], 14);

      if (els.gpsStatus) {
        els.gpsStatus.textContent = "Active";
        els.gpsStatus.className = "badge green";
      }

      updateDistances();
      renderVolunteers();
      renderHospitals();
      await refreshLiveHospitals();
    },
    () => {
      if (els.gpsStatus) {
        els.gpsStatus.textContent = "Fallback";
        els.gpsStatus.className = "badge yellow";
      }
      addAlert("Geolocation denied. Using demo location.");
    },
    { enableHighAccuracy: true }
  );
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    addAlert("Camera not supported.");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    if (els.cameraPreview) els.cameraPreview.srcObject = stream;
    addAlert("Camera started.");
  } catch {
    addAlert("Camera denied or unavailable.");
  }
}

function enableLocationPick() {
  state.locationPickMode = !state.locationPickMode;
  if (!els.enableLocationPickBtn) return;

  if (state.locationPickMode) {
    els.enableLocationPickBtn.textContent = "✅ Tap on map now";
    els.enableLocationPickBtn.classList.add("pick-mode");
    addAlert("Tap on map to choose accident location.");
  } else {
    els.enableLocationPickBtn.textContent = "📍 Select Location From Map";
    els.enableLocationPickBtn.classList.remove("pick-mode");
    addAlert("Location selection cancelled.");
  }
}

function attachSensorSimulation() {
  if (!("DeviceMotionEvent" in window)) return;

  window.addEventListener("devicemotion", (event) => {
    const x = Math.abs(event.accelerationIncludingGravity?.x || 0);
    const y = Math.abs(event.accelerationIncludingGravity?.y || 0);
    const z = Math.abs(event.accelerationIncludingGravity?.z || 0);

    const acceleration = x + y + z;
    const gyro = 5 + Math.random() * 10;
    const speedDrop = Math.random() * 8;
    const cameraRisk = state.cameraRisk;

    const risk = calculateRisk(acceleration, gyro, cameraRisk, speedDrop);
    state.risk = risk;
    updateMetrics(acceleration, gyro, cameraRisk, speedDrop, risk);

    if (risk > 70) startEmergencyConfirmation("real motion sensor");
  });
}

async function loadFirebaseData() {
  try {
    state.volunteers = await fetchVolunteers();
    updateDistances();
    renderVolunteers();
    drawMarkers();
    addAlert("Firebase volunteers loaded.");
  } catch (err) {
    addAlert(`Failed to load volunteers: ${err.message}`);
  }

  await refreshLiveHospitals();
}

function listenLiveAccidents() {
  listenToAccidents((accidents) => {
    state.firebaseAccidents = accidents;
    renderFirebaseAccidents();

    const nearbyAccidents = accidents.filter((acc) => {
      if (!acc || acc.lat == null || acc.lng == null) return false;
      if (acc.userId === state.user.id) return false;
      return isAccidentNearUser(acc, 5);
    });

    if (!nearbyAccidents.length) return;
    const latestAccident = nearbyAccidents[nearbyAccidents.length - 1];

    if (!state.shownAccidentIds.has(latestAccident.id)) {
      state.shownAccidentIds.add(latestAccident.id);
      addAlert("Accident happened in your area.");
      renderNearbyEmergency(latestAccident);
      showNearbyAccidentNotification(latestAccident);
      showFirstAidGuide(latestAccident);
    }
  });
}

function bindEvents() {
  document.getElementById("simulateImpactBtn")?.addEventListener("click", simulateAccident);
  document.getElementById("panicBtn")?.addEventListener("click", needHelpNow);
  document.getElementById("reportBtn")?.addEventListener("click", reportManualAccident);
  document.getElementById("safeBtn")?.addEventListener("click", markSafe);
  document.getElementById("needHelpBtn")?.addEventListener("click", needHelpNow);
  document.getElementById("toggleTrackingBtn")?.addEventListener("click", toggleTracking);
  document.getElementById("cameraBtn")?.addEventListener("click", startCamera);
  document.getElementById("enableLocationPickBtn")?.addEventListener("click", enableLocationPick);
  document.getElementById("voiceSosBtn")?.addEventListener("click", startVoiceSOS);
  document.getElementById("photoInput")?.addEventListener("change", handlePhotoPreview);
  document.getElementById("ambulanceRequestBtn")?.addEventListener("click", () => state.currentAccident && dispatchUnit(state.ambulances, "ambulance", state.currentAccident));
  document.getElementById("policeRequestBtn")?.addEventListener("click", () => state.currentAccident && dispatchUnit(state.policeUnits, "police", state.currentAccident));
  document.getElementById("fireRequestBtn")?.addEventListener("click", () => state.currentAccident && dispatchUnit(state.fireUnits, "fire service", state.currentAccident));
}

async function boot() {
  initMap();
  updateWallet();
  updateAdminStats();
  bindEvents();
  attachSensorSimulation();
  await requestNotificationPermission();
  await loadFirebaseData();
  listenLiveAccidents();
  await syncOfflineReports();

  window.addEventListener("online", () => {
    addAlert("Internet restored. Syncing offline reports...");
    syncOfflineReports();
  });

  if (els.nearbyEmergencyBox) {
    els.nearbyEmergencyBox.innerHTML = `<div class="list-item">No nearby emergency right now.</div>`;
  }

  if (els.firstAidBox) {
    els.firstAidBox.innerHTML = `<div class="list-item">First aid tips will appear here during emergency.</div>`;
  }

  addAlert("LIFELINE connected to Firebase.");
}

boot();