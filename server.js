const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const users = [];
const accidents = [];
const volunteers = [
  { id: 1, name: "Aman", lat: 28.9845, lng: 77.7064, online: true, points: 120 },
  { id: 2, name: "Riya", lat: 28.9880, lng: 77.7011, online: true, points: 90 },
  { id: 3, name: "Kabir", lat: 28.9802, lng: 77.7100, online: false, points: 40 }
];

const hospitals = [
  { id: 1, name: "City Care Hospital", lat: 28.9892, lng: 77.7085 },
  { id: 2, name: "Metro Trauma Center", lat: 28.9821, lng: 77.6998 }
];

function distanceKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = (bLat - aLat) * Math.PI / 180;
  const dLng = (bLng - aLng) * Math.PI / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(aLat * Math.PI / 180) *
      Math.cos(bLat * Math.PI / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const y = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  return R * y;
}

function findNearbyVolunteers(lat, lng, radiusKm = 5) {
  return volunteers.filter(v => v.online && distanceKm(lat, lng, v.lat, v.lng) <= radiusKm);
}

function findNearbyHospitals(lat, lng, radiusKm = 8) {
  return hospitals.filter(h => distanceKm(lat, lng, h.lat, h.lng) <= radiusKm);
}

function accidentScore({ acceleration, gyro, cameraRisk = 0, speedDrop = 0 }) {
  let score = 0;
  if (acceleration > 25) score += 35;
  if (gyro > 15) score += 25;
  if (speedDrop > 20) score += 20;
  score += cameraRisk;
  return Math.min(score, 100);
}

app.get("/", (req, res) => {
  res.json({ ok: true, app: "LIFELINE API" });
});

app.post("/api/auth/register", (req, res) => {
  const { name, email, role } = req.body;
  const user = {
    id: users.length + 1,
    name,
    email,
    role: role || "user"
  };
  users.push(user);
  res.status(201).json({ message: "Registered", user, token: "demo-jwt-token" });
});

app.post("/api/auth/login", (req, res) => {
  const { email } = req.body;
  const user = users.find(u => u.email === email);
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json({ message: "Login success", user, token: "demo-jwt-token" });
});

app.post("/api/accidents/auto-detect", (req, res) => {
  const { lat, lng, acceleration, gyro, cameraRisk, speedDrop } = req.body;
  const risk = accidentScore({ acceleration, gyro, cameraRisk, speedDrop });
  const severity = risk > 75 ? "high" : risk > 45 ? "medium" : "low";

  const accident = {
    id: accidents.length + 1,
    type: "auto",
    lat,
    lng,
    acceleration,
    gyro,
    cameraRisk,
    speedDrop,
    risk,
    severity,
    status: "pending_confirmation",
    createdAt: new Date().toISOString()
  };

  accidents.push(accident);
  io.emit("accident:detected", accident);
  res.status(201).json(accident);
});

app.post("/api/accidents/report", (req, res) => {
  const { lat, lng, description, photoUrl } = req.body;
  const nearbyVolunteers = findNearbyVolunteers(lat, lng);
  const nearbyHospitals = findNearbyHospitals(lat, lng);

  const accident = {
    id: accidents.length + 1,
    type: "manual",
    lat,
    lng,
    description,
    photoUrl: photoUrl || null,
    status: "active",
    severity: "medium",
    volunteerCount: nearbyVolunteers.length,
    hospitalCount: nearbyHospitals.length,
    createdAt: new Date().toISOString()
  };

  accidents.push(accident);

  io.emit("alert:volunteers", { accident, nearbyVolunteers });
  io.emit("alert:hospitals", { accident, nearbyHospitals });

  res.status(201).json({
    message: "Accident reported",
    accident,
    nearbyVolunteers,
    nearbyHospitals
  });
});

app.get("/api/accidents/nearby", (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  const radius = parseFloat(req.query.radius || 10);

  const nearby = accidents.filter(a => distanceKm(lat, lng, a.lat, a.lng) <= radius);
  res.json(nearby);
});

app.get("/api/volunteers/nearby", (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  res.json(findNearbyVolunteers(lat, lng));
});

app.post("/api/volunteers/accept/:accidentId", (req, res) => {
  const accidentId = Number(req.params.accidentId);
  const { volunteerId } = req.body;

  const accident = accidents.find(a => a.id === accidentId);
  const volunteer = volunteers.find(v => v.id === volunteerId);

  if (!accident || !volunteer) {
    return res.status(404).json({ message: "Accident or volunteer not found" });
  }

  accident.status = "accepted";
  accident.acceptedBy = volunteer.name;

  io.emit("volunteer:accepted", { accidentId, volunteer });
  res.json({ message: "Volunteer accepted help request", accident, volunteer });
});

app.post("/api/volunteers/complete/:accidentId", (req, res) => {
  const accidentId = Number(req.params.accidentId);
  const { volunteerId } = req.body;

  const accident = accidents.find(a => a.id === accidentId);
  const volunteer = volunteers.find(v => v.id === volunteerId);

  if (!accident || !volunteer) {
    return res.status(404).json({ message: "Accident or volunteer not found" });
  }

  accident.status = "resolved";
  volunteer.points += 50;

  io.emit("reward:credited", {
    volunteerId,
    newPoints: volunteer.points,
    reward: 50
  });

  res.json({
    message: "Help completed and reward credited",
    accident,
    volunteer
  });
});

app.get("/api/rewards/wallet/:volunteerId", (req, res) => {
  const volunteer = volunteers.find(v => v.id === Number(req.params.volunteerId));
  if (!volunteer) return res.status(404).json({ message: "Volunteer not found" });

  res.json({
    volunteerId: volunteer.id,
    name: volunteer.name,
    points: volunteer.points,
    estimatedCashValue: volunteer.points * 0.5
  });
});

io.on("connection", socket => {
  console.log("Client connected:", socket.id);
  socket.on("disconnect", () => console.log("Client disconnected:", socket.id));
});

server.listen(5000, () => {
  console.log("LIFELINE API running on http://localhost:5000");
});