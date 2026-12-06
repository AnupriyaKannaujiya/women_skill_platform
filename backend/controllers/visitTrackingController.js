const crypto = require("crypto");
const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const LocationPing = require("../models/LocationPing");
const SosAlert = require("../models/SosAlert");
const handleError = require("../utils/handleError");
const { sendMail } = require("../utils/mailer");
const { clientUrl, firstName, formatWhen } = require("../utils/notify");

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
// Points closer together than this are ignored (the phone may send bursts).
const MIN_GAP_MS = 20 * 1000;
// Hard cap per visit so a stuck phone cannot flood the database.
const MAX_POINTS_PER_VISIT = 2000;
// No point for this long during a visit = "location lost" warning.
const STALE_MS = 15 * MIN;
// Still checked in this long after the planned end = "overdue" warning.
const OVERDUE_MS = 30 * MIN;
// Family can still open the link this long after she checks out ("left safely").
const AFTER_CHECKOUT_MS = 2 * HOUR;
// The link stops working this long after the planned end if she never checks out.
const AFTER_END_MS = 6 * HOUR;

const fail = (res, status, message) => res.status(status).json({ success: false, message });

// A valid { lat, lng, accuracy } from a request body, or null.
const readPoint = (value) => {
  if (!value || typeof value !== "object") return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const accuracy = Number(value.accuracy);
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? Math.min(Math.round(accuracy), 100000) : undefined,
  };
};

const plannedEnd = (booking) =>
  booking.endDate ? booking.endDate.getTime() : booking.bookingDate.getTime() + 2 * HOUR;

const isLive = (booking) => Boolean(booking.checkInAt && !booking.checkOutAt);

// Warnings shown to the team and to family.
const visitFlags = (booking, now = Date.now()) => {
  const live = isLive(booking);
  const lastAt = booking.lastLocation?.at ? new Date(booking.lastLocation.at).getTime() : 0;
  return {
    state: !booking.checkInAt ? "upcoming" : live ? "live" : "ended",
    overdue: live && now > plannedEnd(booking) + OVERDUE_MS,
    stale: live && (!lastAt || now - lastAt > STALE_MS),
  };
};

const tripUrl = (token) => `${clientUrl()}/trip/${token}`;

// Saves one point of the trail and keeps the booking's latest location.
// The caller saves the booking. Returns false when the point was skipped.
const recordPoint = async (booking, point, now = new Date()) => {
  if (!point) return false;
  const lastAt = booking.lastLocation?.at ? new Date(booking.lastLocation.at).getTime() : 0;
  if (lastAt && now.getTime() - lastAt < MIN_GAP_MS) return false;
  const count = await LocationPing.countDocuments({ booking: booking._id });
  if (count >= MAX_POINTS_PER_VISIT) return false;
  await LocationPing.create({ booking: booking._id, provider: booking.provider, ...point, at: now });
  booking.lastLocation = { ...point, at: now };
  return true;
};

// Gives the booking a share token (once) and keeps its expiry current.
const ensureTripShare = (booking) => {
  if (!booking.tripShare?.token) {
    booking.tripShare = { token: crypto.randomBytes(24).toString("base64url") };
  }
  booking.tripShare.expiresAt = booking.checkOutAt
    ? new Date(booking.checkOutAt.getTime() + AFTER_CHECKOUT_MS)
    : new Date(plannedEnd(booking) + AFTER_END_MS);
  return tripUrl(booking.tripShare.token);
};

// Emails the trip link to her emergency contacts that have an email address.
const emailTripToContacts = (provider, booking, url) => {
  const contacts = (provider.emergencyContacts || []).filter((item) => item.email);
  for (const contact of contacts) {
    sendMail({
      to: contact.email,
      subject: `${firstName(provider.name)} started a Women Skill visit`,
      text:
        `Hi ${contact.name || "there"},\n\n` +
        `${provider.name} has arrived at a ${booking.service} booking (${formatWhen(booking.bookingDate)}).\n` +
        `You can follow her live location until she checks out:\n${url}\n\n` +
        `If the page shows a warning or you cannot reach her, call her first, then 112.\n\nWomen Skill`,
    }).catch((error) => console.error("Trip link email failed:", error.message));
  }
  return contacts.length;
};

const loadOwnVisit = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Booking.findOne({ _id: req.params.id, provider: req.user._id });
};

// POST /api/bookings/:id/location  (provider, during a visit)
const postLocation = async (req, res) => {
  try {
    const booking = await loadOwnVisit(req);
    if (!booking) return fail(res, 404, "Booking not found");
    if (booking.status !== "accepted" || !isLive(booking)) {
      return fail(res, 400, "Location is only shared between check-in and check-out");
    }
    const point = readPoint(req.body);
    if (!point) return fail(res, 400, "Send a valid location");
    const saved = await recordPoint(booking, point);
    if (saved) await booking.save();
    res.status(200).json({ success: true, saved, lastLocation: booking.lastLocation });
  } catch (error) {
    handleError(res, error);
  }
};

// GET /api/bookings/provider/active-visit  (provider)
const getActiveVisit = async (req, res) => {
  try {
    const booking = await Booking.findOne({
      provider: req.user._id,
      status: "accepted",
      checkInAt: { $ne: null },
      checkOutAt: null,
    })
      .sort({ checkInAt: -1 })
      .select("service bookingDate endDate checkInAt lastLocation tripShare customer")
      .populate("customer", "name");
    if (!booking) return res.status(200).json({ success: true, visit: null });
    res.status(200).json({
      success: true,
      visit: {
        _id: booking._id,
        service: booking.service,
        customerName: booking.customer?.name,
        bookingDate: booking.bookingDate,
        endDate: booking.endDate,
        checkInAt: booking.checkInAt,
        lastLocation: booking.lastLocation,
        tripUrl: booking.tripShare?.token ? tripUrl(booking.tripShare.token) : null,
        ...visitFlags(booking),
      },
    });
  } catch (error) {
    handleError(res, error);
  }
};

// POST /api/bookings/:id/share-trip  (provider) — returns the link, optionally emails her contacts.
const shareTrip = async (req, res) => {
  try {
    const booking = await loadOwnVisit(req);
    if (!booking) return fail(res, 404, "Booking not found");
    if (booking.status !== "accepted" || booking.checkOutAt) {
      return fail(res, 400, "A trip link can only be shared for an upcoming or ongoing visit");
    }
    const url = ensureTripShare(booking);
    await booking.save();
    let emailed = 0;
    if (req.body?.emailContacts) {
      const provider = await mongoose.model("User").findById(req.user._id).select("name emergencyContacts");
      emailed = emailTripToContacts(provider, booking, url);
    }
    res.status(200).json({
      success: true,
      url,
      emailed,
      message: emailed ? `Link emailed to ${emailed} contact${emailed === 1 ? "" : "s"}.` : "Trip link ready.",
    });
  } catch (error) {
    handleError(res, error);
  }
};

// GET /api/bookings/:id/trail  (the provider herself, or an admin)
const getTrail = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, "Booking not found");
    const filter = { _id: req.params.id };
    if (req.user.role !== "admin") filter.provider = req.user._id;
    const booking = await Booking.findOne(filter)
      .select("service address serviceMode bookingDate endDate checkInAt checkOutAt lastLocation provider customer status")
      .populate("provider", "name phone")
      .populate("customer", "name phone");
    if (!booking) return fail(res, 404, "Booking not found");
    const points = await LocationPing.find({ booking: booking._id })
      .sort({ at: 1 })
      .select("lat lng accuracy at -_id")
      .lean();
    res.status(200).json({ success: true, booking, points, ...visitFlags(booking) });
  } catch (error) {
    handleError(res, error);
  }
};

// GET /api/trip/:token  (public — the link she sends to family)
const getPublicTrip = async (req, res) => {
  try {
    const token = String(req.params.token || "");
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return fail(res, 404, "This trip link is not valid or has expired");
    const booking = await Booking.findOne({ "tripShare.token": token })
      .select("service address serviceMode bookingDate endDate checkInAt checkOutAt lastLocation tripShare provider status")
      .populate("provider", "name");
    if (!booking || booking.tripShare.expiresAt < new Date()) {
      return fail(res, 404, "This trip link is not valid or has expired");
    }
    const flags = visitFlags(booking);
    const live = flags.state === "live";
    // Family sees the trail only while she is on the visit.
    const points = live
      ? await LocationPing.find({ booking: booking._id }).sort({ at: -1 }).limit(200).select("lat lng accuracy at -_id").lean()
      : [];
    const sos = await SosAlert.findOne({
      provider: booking.provider._id,
      status: "active",
      createdAt: { $gte: booking.checkInAt || booking.bookingDate },
    }).select("createdAt location");

    res.status(200).json({
      success: true,
      trip: {
        providerName: firstName(booking.provider?.name),
        service: booking.service,
        place: booking.serviceMode === "at_provider" ? "At her own place" : booking.address,
        bookingDate: booking.bookingDate,
        endDate: booking.endDate,
        checkInAt: booking.checkInAt,
        checkOutAt: booking.checkOutAt,
        cancelled: booking.status === "cancelled",
        lastLocation: live ? booking.lastLocation : null,
        points: points.reverse(),
        sos: sos ? { at: sos.createdAt, location: sos.location } : null,
        ...flags,
      },
    });
  } catch (error) {
    handleError(res, error);
  }
};

// GET /api/admin/live-visits  (admin) — everyone on a visit right now.
const getLiveVisits = async (req, res) => {
  try {
    const since = new Date(Date.now() - 24 * HOUR);
    const bookings = await Booking.find({
      status: "accepted",
      checkInAt: { $gte: since },
      checkOutAt: null,
    })
      .sort({ checkInAt: -1 })
      .select("service address serviceMode bookingDate endDate checkInAt lastLocation provider customer")
      .populate("provider", "name phone")
      .populate("customer", "name phone")
      .lean();
    const sos = await SosAlert.find({
      status: "active",
      provider: { $in: bookings.map((item) => item.provider?._id).filter(Boolean) },
    })
      .select("provider")
      .lean();
    const sosBy = new Set(sos.map((item) => String(item.provider)));
    const visits = bookings.map((item) => ({
      ...item,
      ...visitFlags(item),
      sos: sosBy.has(String(item.provider?._id)),
    }));
    res.status(200).json({ success: true, visits });
  } catch (error) {
    handleError(res, error);
  }
};

module.exports = {
  readPoint,
  recordPoint,
  ensureTripShare,
  emailTripToContacts,
  postLocation,
  getActiveVisit,
  shareTrip,
  getTrail,
  getPublicTrip,
  getLiveVisits,
};
