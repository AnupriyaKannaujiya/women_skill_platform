const mongoose = require("mongoose");

// One point of a provider's location while she is on a home visit
// (between "I've arrived" and "I've left safely"). Never recorded outside a visit.
const locationPingSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
  provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  accuracy: Number, // metres, as reported by her phone
  at: { type: Date, default: Date.now },
});

locationPingSchema.index({ booking: 1, at: 1 });
// Location history is kept for 30 days, then deleted automatically.
locationPingSchema.index({ at: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model("LocationPing", locationPingSchema);
