const express = require("express");
const rateLimit = require("express-rate-limit");
const { getPublicTrip } = require("../controllers/visitTrackingController");

const router = express.Router();

// Public, read-only page data for the link a provider sends to family.
// The page refreshes every 30 seconds, so allow a few viewers per IP.
const tripLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please wait a minute." },
});

router.get("/:token", tripLimiter, getPublicTrip);

module.exports = router;
